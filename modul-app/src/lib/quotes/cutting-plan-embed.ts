/**
 * Mentett plan önálló snapshot: anyagonkénti `adat` + munkalap fejléc.
 * Kiadás / újranyomtatás ebből dolgozik, nem az élő rendelésből.
 */

import type { DarabAdat } from '@/lib/opti/engine/savos-kimenet'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import { listCimkeEdgeErrors } from '@/lib/opti/gyartasi-sorok'
import { sanitizeCimkeMegjegyzes } from '@/lib/opti/szabas-cimke'
import {
  buildDarabAdat,
  type SzabasMaterialPlan,
  type SzabasSavedPlan
} from '@/lib/opti/szabas-plan'
import type { CimkeDarabAdat } from '@/lib/opti/cutting-plan-hash'

export type PlanMunkalapFejlec = {
  vevo: string
  munka?: string
  vevoTelefon?: string
  vevoEmail?: string
  rendeles: string
  vonalkod: string
  gep: string
  /** Megjelenő dátum, pl. 2027. 01. 05. */
  gyartas: string
  /** ISO yyyy-mm-dd — gépfájl név (átütemezés nem írja felül a mentett planban). */
  gyartasIso: string | null
  elzarok?: Array<{
    anyag: string
    elzaro: string
    jel: string
    hosszM: number
  }>
  cegNev?: string
  /** Komplett ajánlat bruttó végösszege. */
  bruttoOsszesen?: number
  /** Ajánlat összesítő szolgáltatásai, csak mennyiség. */
  szolgaltatasok?: import('@/lib/opti/engine/munkalap').MunkalapSzolgaltatas[]
}

export type EnrichPlanForSaveInput = {
  plan: SzabasSavedPlan
  panels: OptiPanelDraft[]
  sheetMaterials: OptiSheetMaterialOption[]
  edgeMaterials: OptiEdgeMaterialOption[]
  /** validateCuttingPlan által számolt címke — ha megvan, ebből is építhető. */
  cimkeByMaterialId?: Record<string, CimkeDarabAdat[]>
  /** Élanyag-címke hiba anyagonként — gépfájl csak ezen az anyagon tilos. */
  cimkeHibaByMaterialId?: Record<string, string>
  munkalap: PlanMunkalapFejlec
  /** Ajánlat anyagsor mennyiség — munkalap Tábla / m². */
  anyagMennyiseg?: Array<{
    sheetMaterialId: string
    boardsCharged: number
    chargedSqm: number
    wasteMulti: number
  }>
}

export type EmbedCheckFail = {
  ok: false
  code: 'empty' | 'no_header' | 'no_adat' | 'piece_gap'
  message: string
}

/** Részletes ellenőrzés — a vonalkód NEM kötelező a kiadáshoz (csak munkalap-nyomtatáshoz). */
export function checkPlanEmbed(
  plan: SzabasSavedPlan
): { ok: true } | EmbedCheckFail {
  if (!plan.materials.length) {
    return { ok: false, code: 'empty', message: 'Üres terv — nincs mit kiadni.' }
  }
  if (!plan.munkalap?.vevo?.trim()) {
    return {
      ok: false,
      code: 'no_header',
      message:
        'A tervből hiányzik a munkalap fejléc. Mentsd újra, mielőtt kiadnád.'
    }
  }
  for (const m of plan.materials) {
    if (!m.terv.length) continue
    const adat = m.adat
    if (!adat || Object.keys(adat).length === 0) {
      return {
        ok: false,
        code: 'no_adat',
        message:
          'A tervből hiányzik a címkeadat. Mentsd újra, mielőtt kiadnád.'
      }
    }
    for (const t of m.terv) {
      for (const s of t.savok) {
        for (const z of s.szeletek) {
          for (const d of z.darabok) {
            if (!adat[d.id]) {
              return {
                ok: false,
                code: 'piece_gap',
                message: `A tervből hiányzik a címkeadat (${d.id}). Mentsd újra, mielőtt kiadnád.`
              }
            }
          }
        }
      }
    }
  }
  return { ok: true }
}

/** Van-e minden anyagon nemüres adat + fejléc (kiadáshoz). */
export function planHasEmbeddedAdat(plan: SzabasSavedPlan): boolean {
  return checkPlanEmbed(plan).ok
}

function cimkeToAdat(
  rows: CimkeDarabAdat[],
  mat: SzabasMaterialPlan,
  sheet: OptiSheetMaterialOption | undefined
): Record<string, DarabAdat> {
  const out: Record<string, DarabAdat> = {}
  for (const c of rows) {
    out[c.id] = {
      hossz: c.hossz,
      szel: c.szel,
      el1: c.el1,
      el1Nev: c.el1Nev || undefined,
      el2: c.el2,
      el2Nev: c.el2Nev || undefined,
      megjegyzes: sanitizeCimkeMegjegyzes(c.megjegyzes) || undefined,
      szaliranyos: sheet?.grain_direction ?? !mat.beallitas.forgathato
    }
  }
  return out
}

/** Csak a gyártás napja a már embedelt planen — prepare date-patch. */
export function patchPlanGyartasDatum(
  plan: SzabasSavedPlan,
  gyartasIso: string,
  gyartasLabel?: string | null
): SzabasSavedPlan | null {
  const fej = plan.munkalap
  if (!fej?.vevo?.trim()) return null
  const iso = gyartasIso.trim()
  if (!iso) return null
  return {
    ...plan,
    munkalap: {
      ...fej,
      gyartasIso: iso,
      gyartas: (gyartasLabel || '').trim() || formatGyartasDatum(iso)
    }
  }
}

/** Gyártási dátum a munkalap fejléchez (ISO → hu). */
export function formatGyartasDatum(iso: string | null | undefined): string {
  if (!iso) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim())
  if (!m) return iso
  return `${m[1]}. ${m[2]}. ${m[3]}.`
}

/** Mentés előtt: adat + fejléc a planba. */
export function enrichPlanForSave(
  input: EnrichPlanForSaveInput
): SzabasSavedPlan {
  const materials: SzabasMaterialPlan[] = input.plan.materials.map((mat) => {
    const sheet = input.sheetMaterials.find((s) => s.id === mat.material_id)
    // Alap: gyártási / placement adat
    let adat: Record<string, DarabAdat> = {}
    try {
      adat = {
        ...buildDarabAdat(
          mat,
          input.panels,
          sheet,
          input.edgeMaterials,
          input.plan.profile,
          input.plan.csikokKihagy
        ).adat
      }
    } catch {
      adat = {}
    }
    // Validate címke felülírja / kiegészíti (élnevek)
    const fromCimke = input.cimkeByMaterialId?.[mat.material_id]
    if (fromCimke?.length) {
      adat = { ...adat, ...cimkeToAdat(fromCimke, mat, sheet) }
    }
    // Terv darabok: ha még hiányzik, másolat a legközelebbi cimkéből / hiba
    for (const t of mat.terv) {
      for (const s of t.savok) {
        for (const z of s.szeletek) {
          for (const d of z.darabok) {
            if (adat[d.id]) continue
            // Fallback méret a tervből (él nélkül) — jobb, mint üres kiadás
            adat[d.id] = {
              hossz: Math.max(d.szel, d.mag),
              szel: Math.min(d.szel, d.mag),
              szaliranyos: sheet?.grain_direction ?? !mat.beallitas.forgathato
            }
          }
        }
      }
    }
    const liveErrs = listCimkeEdgeErrors(
      input.panels.filter((p) => p.sheetMaterialId === mat.material_id),
      input.edgeMaterials
    )
    const cimkeHiba =
      input.cimkeHibaByMaterialId?.[mat.material_id] ??
      liveErrs[0]?.message ??
      undefined
    const line = input.anyagMennyiseg?.find(
      (l) => l.sheetMaterialId === mat.material_id
    )
    if (input.anyagMennyiseg && mat.terv.length && !line) {
      throw new Error(`Hiányzik az ajánlat mennyisége: ${mat.material_name}`)
    }
    return {
      ...mat,
      adat,
      cimkeHiba,
      vastagsagMm: sheet?.thickness_mm ?? mat.vastagsagMm ?? 18,
      ...(line
        ? {
            boardsCharged: line.boardsCharged,
            chargedSqm: line.chargedSqm,
            wasteMulti: line.wasteMulti
          }
        : {})
    }
  })
  return {
    ...input.plan,
    materials,
    munkalap: { ...input.munkalap }
  }
}
