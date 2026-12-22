/**
 * Munkalap Tábla / m² — ugyanaz a mennyiség, mint az ajánlat összesítő Mennyiség oszlopa.
 * m² = charged_sqm / waste_multi; db = boards_charged.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import type {
  Munkalap,
  MunkalapSzolgaltatas
} from '@/lib/opti/engine/munkalap'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'

export type AnyagAjanlatMennyiseg = {
  sheetMaterialId: string
  boardsCharged: number
  chargedSqm: number
  wasteMulti: number
}

export function ajanlatDisplayM2(
  chargedSqm: number,
  wasteMulti: number
): number {
  const waste = wasteMulti > 0 ? wasteMulti : 1
  return (Number(chargedSqm) || 0) / waste
}

export function m2Felirat(n: number): string {
  return n.toFixed(2).replace('.', ',')
}

/** Soronként 2 tizedesre kerekített m²-ek összege. */
export function m2OsszegFelirat(ertekek: number[]): string {
  const sum = ertekek.reduce((s, n) => s + Number(n.toFixed(2)), 0)
  return m2Felirat(sum)
}

/** Komplett ajánlat bruttó végösszege: final_total_gross, különben total_gross. */
export async function loadQuoteBruttoOsszesen(
  supabase: SupabaseClient,
  quoteId: string
): Promise<number | null> {
  const { data, error } = await supabase
    .from('quotes')
    .select('final_total_gross, total_gross')
    .eq('id', quoteId)
    .maybeSingle()

  if (error || !data) {
    console.error('loadQuoteBruttoOsszesen', error?.message)
    return null
  }
  const raw = data.final_total_gross ?? data.total_gross
  const n = Number(raw)
  return Number.isFinite(n) ? Math.round(n) : null
}

/**
 * Eddig befizetett előleg: élő quote_payments összege, void nélkül.
 * Nincs sor → 0. Lekérdezési hiba → dob, mert a 0 azt hazudná, hogy nem fizettek.
 */
export async function loadQuoteElolegOsszesen(
  supabase: SupabaseClient,
  quoteId: string,
  tenantId: string
): Promise<number> {
  const { data, error } = await supabase
    .from('quote_payments')
    .select('amount')
    .eq('quote_id', quoteId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)

  if (error) {
    console.error('loadQuoteElolegOsszesen', error.message)
    throw new Error('Nem sikerült betölteni a befizetéseket.')
  }

  const sum = (data ?? []).reduce((s, row) => s + (Number(row.amount) || 0), 0)
  return Math.round(sum)
}

/** Nyomtatáskor az élő befizetésösszeg; hiányzó érték 0. */
export function applyElolegToMunkalap(
  lap: Munkalap,
  elolegOsszesen: number | null | undefined
): Munkalap {
  const n =
    elolegOsszesen == null || !Number.isFinite(elolegOsszesen)
      ? 0
      : Math.round(elolegOsszesen)
  return { ...lap, elolegOsszesen: n }
}

const SZOLGALTATAS_SORREND = [
  'duplungolas',
  'szogvagas',
  'panthelyfuras'
] as const

export type AjanlatSzolgaltatasForras = {
  cutting_length_m: number
  cutting_net: number
  cutting_gross: number
  edge_length_m: number
  edge_net: number
  edge_gross: number
  services?: Array<{
    service_type: string
    quantity: number
    unit: string
  }> | null
}

/**
 * Szabás és megmunkálás az ajánlat összesítőjéből.
 * Az Élzárás a munkalap élzáró összesítő Kell összege, nyomtatáskor.
 */
export function ajanlatSzolgaltatasok(
  lines: AjanlatSzolgaltatasForras[]
): MunkalapSzolgaltatas[] {
  const totalCuttingGross = lines.reduce((s, l) => s + (Number(l.cutting_gross) || 0), 0)
  const totalCuttingNet = lines.reduce((s, l) => s + (Number(l.cutting_net) || 0), 0)
  const totalCuttingLength = lines.reduce(
    (s, l) => s + (Number(l.cutting_length_m) || 0),
    0
  )

  const agg = new Map<
    (typeof SZOLGALTATAS_SORREND)[number],
    { quantity: number; unit: string }
  >()
  for (const line of lines) {
    for (const svc of line.services ?? []) {
      const key = SZOLGALTATAS_SORREND.find((t) => t === svc.service_type)
      if (!key) continue
      const existing = agg.get(key)
      if (existing) existing.quantity += Number(svc.quantity) || 0
      else {
        agg.set(key, {
          quantity: Number(svc.quantity) || 0,
          unit: svc.unit || (key === 'duplungolas' ? 'm²' : 'db')
        })
      }
    }
  }

  const rows: MunkalapSzolgaltatas[] = []
  if (totalCuttingGross > 0 || totalCuttingNet > 0) {
    rows.push({ tipus: 'szabas', mennyiseg: totalCuttingLength, egyseg: 'm' })
  }
  for (const key of SZOLGALTATAS_SORREND) {
    const svc = agg.get(key)
    if (!svc) continue
    rows.push({
      tipus: key,
      mennyiseg: svc.quantity,
      egyseg: svc.unit === 'm²' ? 'm²' : 'db'
    })
  }
  return rows
}

/**
 * Ajánlat szolgáltatásmennyiségei a munkalaphoz.
 * Hiba esetén null: a nyomtatás a blokkot lista nélkül viszi, nem áll le.
 */
export async function loadQuoteSzolgaltatasokForMunkalap(
  supabase: SupabaseClient,
  quoteId: string
): Promise<MunkalapSzolgaltatas[] | null> {
  const { data, error } = await supabase
    .from('quote_material_lines')
    .select(
      'cutting_length_m, cutting_net, cutting_gross, edge_length_m, edge_net, edge_gross, quote_service_lines ( service_type, quantity, unit )'
    )
    .eq('quote_id', quoteId)

  if (error) {
    console.error('loadQuoteSzolgaltatasokForMunkalap', error.message)
    return null
  }

  return ajanlatSzolgaltatasok(
    ((data ?? []) as Array<{
      cutting_length_m: number | string | null
      cutting_net: number | string | null
      cutting_gross: number | string | null
      edge_length_m: number | string | null
      edge_net: number | string | null
      edge_gross: number | string | null
      quote_service_lines: Array<{
        service_type: string
        quantity: number | string | null
        unit: string | null
      }> | null
    }>).map((line) => ({
      cutting_length_m: Number(line.cutting_length_m) || 0,
      cutting_net: Number(line.cutting_net) || 0,
      cutting_gross: Number(line.cutting_gross) || 0,
      edge_length_m: Number(line.edge_length_m) || 0,
      edge_net: Number(line.edge_net) || 0,
      edge_gross: Number(line.edge_gross) || 0,
      services: (line.quote_service_lines ?? []).map((s) => ({
        service_type: s.service_type,
        quantity: Number(s.quantity) || 0,
        unit: s.unit || ''
      }))
    }))
  )
}

/** Régi snapshot: ha a lista hiányzik, a jelenlegi ajánlatból pótol. */
export function applySzolgaltatasToMunkalap(
  lap: Munkalap,
  szolgaltatasok: MunkalapSzolgaltatas[] | null | undefined
): Munkalap {
  if (lap.szolgaltatasok != null || szolgaltatasok == null) return lap
  return { ...lap, szolgaltatasok }
}

export function ftFelirat(n: number): string {
  return `${new Intl.NumberFormat('hu-HU', {
    maximumFractionDigits: 0
  })
    .format(Math.round(n))
    .replace(/[\u00a0\u202f]/g, ' ')} Ft`
}

export async function loadQuoteMaterialQtyForMunkalap(
  supabase: SupabaseClient,
  quoteId: string
): Promise<AnyagAjanlatMennyiseg[]> {
  const { data, error } = await supabase
    .from('quote_material_lines')
    .select('sheet_material_id, boards_charged, charged_sqm, waste_multi')
    .eq('quote_id', quoteId)

  if (error) {
    console.error('loadQuoteMaterialQtyForMunkalap', error.message)
    return []
  }

  return ((data ?? []) as Array<{
    sheet_material_id: string | null
    boards_charged: number | null
    charged_sqm: number | string | null
    waste_multi: number | string | null
  }>)
    .filter((row) => Boolean(row.sheet_material_id))
    .map((row) => ({
      sheetMaterialId: String(row.sheet_material_id),
      boardsCharged: Number(row.boards_charged) || 0,
      chargedSqm: Number(row.charged_sqm) || 0,
      wasteMulti: Number(row.waste_multi) || 1
    }))
}

export function applyMennyisegToPlan(
  plan: SzabasSavedPlan,
  lines: AnyagAjanlatMennyiseg[]
): SzabasSavedPlan {
  const byId = new Map(lines.map((l) => [l.sheetMaterialId, l]))
  return {
    ...plan,
    materials: plan.materials.map((mat) => {
      if (!mat.terv.length) return mat
      const line = byId.get(mat.material_id)
      if (!line) {
        throw new Error(
          `Hiányzik az ajánlat mennyisége: ${mat.material_name}`
        )
      }
      return {
        ...mat,
        boardsCharged: line.boardsCharged,
        chargedSqm: line.chargedSqm,
        wasteMulti: line.wasteMulti
      }
    })
  }
}

/** Régi snapshot: ha a planból hiányzik, a jelenlegi ajánlatsorból pótol. */
export function applyMennyisegToMunkalap(
  lap: Munkalap,
  lines: AnyagAjanlatMennyiseg[]
): Munkalap {
  const byId = new Map(lines.map((l) => [l.sheetMaterialId, l]))
  return {
    ...lap,
    anyagok: lap.anyagok.map((a) => {
      if (
        a.boardsCharged != null &&
        a.chargedSqm != null &&
        a.wasteMulti != null
      ) {
        return a
      }
      const line = a.anyagId ? byId.get(a.anyagId) : undefined
      if (!line) {
        throw new Error(`Hiányzik az ajánlat mennyisége: ${a.nev}`)
      }
      return {
        ...a,
        boardsCharged: line.boardsCharged,
        chargedSqm: line.chargedSqm,
        wasteMulti: line.wasteMulti
      }
    })
  }
}
