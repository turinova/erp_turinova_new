'use server'

import { revalidatePath } from 'next/cache'

import { getSessionUser, type SessionUser } from '@/lib/auth/session'
import { getTenantCompany } from '@/lib/company/queries'
import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { CutMachineKind } from '@/lib/opti/machine-profile'
import {
  listOptiEdgeMaterials,
  listOptiSheetMaterials
} from '@/lib/opti/queries'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import {
  checkPlanEmbed,
  enrichPlanForSave,
  formatGyartasDatum,
  type PlanMunkalapFejlec
} from '@/lib/quotes/cutting-plan-embed'
import { getQuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import {
  loadQuoteBruttoOsszesen,
  loadQuoteMaterialQtyForMunkalap,
  loadQuoteSzolgaltatasokForMunkalap
} from '@/lib/quotes/munkalap-mennyiseg'
import {
  listSentExportEntriesFromKiadas,
  type CuttingPlanKiadasRow
} from '@/lib/quotes/cutting-plan-kiadas'
import {
  loadCuttingPlanKiadasByNumber,
  loadCuttingPlanKiadasokLean,
  loadCuttingPlanMeta,
  loadCuttingPlanRow,
  loadLatestKiadasHash
} from '@/lib/quotes/cutting-plan-queries'
import {
  saveCuttingPlanCore,
  type SaveCuttingPlanCoreInput
} from '@/lib/quotes/cutting-plan-save'
import type {
  CuttingPlanRow,
  SaveCuttingPlanResult
} from '@/lib/quotes/cutting-plan-types'
import { createClient } from '@/lib/supabase/server'
import { getWorkshopSettings } from '@/lib/workshop-settings/queries'
import type { SupabaseClient } from '@supabase/supabase-js'

export type SaveCuttingPlanInput = SaveCuttingPlanCoreInput

/** Staff (nem partner, nem viewer) — mentés / kiadás. */
function assertStaffCuttingPlanWriter(
  user: SessionUser | null
): { ok: false; code: 'auth'; message: string } | null {
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  if (!user.role || user.role === 'viewer') {
    return {
      ok: false,
      code: 'auth',
      message: 'Nincs jog a szabásterv mentéséhez / kiadásához.'
    }
  }
  return null
}

export async function saveCuttingPlanAction(
  input: SaveCuttingPlanInput
): Promise<SaveCuttingPlanResult> {
  const user = await getSessionUser()
  const denied = assertStaffCuttingPlanWriter(user)
  if (denied || !user?.tenantId) {
    return denied ?? { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  if (!input.munkalap?.vevo) {
    return {
      ok: false,
      code: 'validation',
      message: 'Hiányzik a munkalap fejléc a mentéshez.'
    }
  }
  const tenantId = user.tenantId
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }

  const [quoteRes, machineRes, sheetMaterials, edgeMaterials, workshop, existing, anyagMennyiseg, bruttoOsszesen, szolgaltatasok] =
    await Promise.all([
      supabase
        .from('quotes')
        .select('id, status, tenant_id')
        .eq('id', input.quoteId)
        .eq('tenant_id', tenantId)
        .is('deleted_at', null)
        .maybeSingle(),
      supabase
        .from('production_machines')
        .select('id, name, cut_controller, cut_settings, tenant_id')
        .eq('id', input.machineId)
        .eq('tenant_id', tenantId)
        .is('deleted_at', null)
        .maybeSingle(),
      listOptiSheetMaterials(supabase, tenantId),
      listOptiEdgeMaterials(supabase, tenantId),
      getWorkshopSettings(supabase, tenantId),
      loadCuttingPlanRow(supabase, tenantId, input.quoteId, input.machineId),
      loadQuoteMaterialQtyForMunkalap(supabase, input.quoteId),
      loadQuoteBruttoOsszesen(supabase, input.quoteId),
      loadQuoteSzolgaltatasokForMunkalap(supabase, input.quoteId)
    ])

  if (quoteRes.error) {
    console.error('saveCuttingPlan quote', quoteRes.error.message)
    return { ok: false, code: 'db', message: quoteRes.error.message }
  }
  const quote = quoteRes.data
  if (!quote) {
    return { ok: false, code: 'validation', message: 'Nincs ilyen rendelés.' }
  }

  if (machineRes.error) {
    console.error('saveCuttingPlan machine', machineRes.error.message)
    return { ok: false, code: 'db', message: machineRes.error.message }
  }
  const machine = machineRes.data
  if (!machine) {
    return { ok: false, code: 'validation', message: 'Nincs ilyen gép.' }
  }

  if (existing.ok === false && existing.code === 'db') {
    return { ok: false, code: 'db', message: existing.message }
  }

  if (bruttoOsszesen == null) {
    return {
      ok: false,
      code: 'validation',
      message: 'Hiányzik az ajánlat bruttó végösszege.'
    }
  }

  const quoteEdit = await getQuoteForOptiEdit(
    supabase,
    tenantId,
    input.quoteId,
    sheetMaterials,
    edgeMaterials,
    { loadPanelsWhenLocked: true }
  )

  return saveCuttingPlanCore(
    {
      tenantId,
      userId: user.id,
      quoteStatus: String(quote.status),
      machine: {
        id: machine.id as string,
        name: String(machine.name),
        cut_controller:
          machine.cut_controller == null
            ? null
            : String(machine.cut_controller),
        cut_settings: machine.cut_settings
      },
      sheetMaterials,
      edgeMaterials,
      workshop,
      panels: quoteEdit?.panels ?? [],
      anyagMennyiseg,
      existing: existing.ok ? existing.row : null,
      insert: async (row) => {
        const { data, error } = await supabase
          .from('quote_cutting_plans')
          .insert(row)
          .select('id, verzio, kiadas, updated_at')
          .single()
        if (error) {
          console.error('saveCuttingPlan insert', error.message)
          return {
            ok: false,
            message: error.message,
            uniqueConflict: error.code === '23505'
          }
        }
        return {
          ok: true,
          id: String(data.id),
          verzio: Number(data.verzio),
          kiadas: Number(data.kiadas) || 0,
          updated_at: String(data.updated_at ?? '')
        }
      },
      update: async ({ id, expectedVerzio, patch }) => {
        const { data, error } = await supabase
          .from('quote_cutting_plans')
          .update(patch)
          .eq('id', id)
          .eq('verzio', expectedVerzio)
          .select('id, verzio, kiadas, updated_at')
        if (error) {
          console.error('saveCuttingPlan update', error.message)
          return { ok: false, message: error.message }
        }
        if (!data?.length) {
          return { ok: false, message: 'conflict', conflict: true }
        }
        const u = data[0]!
        return {
          ok: true,
          id: String(u.id),
          verzio: Number(u.verzio),
          kiadas: Number(u.kiadas) || 0,
          updated_at: String(u.updated_at ?? '')
        }
      }
    },
    {
      ...input,
      munkalap: {
        ...input.munkalap,
        bruttoOsszesen,
        ...(szolgaltatasok != null ? { szolgaltatasok } : {})
      }
    }
  )
}

export async function loadCuttingPlanAction(
  quoteId: string,
  machineId: string
): Promise<
  | {
      ok: true
      id: string
      verzio: number
      kiadas: number
      plan: SzabasSavedPlan
      alapPlan: SzabasSavedPlan
      csoportok: Record<string, Csoport[]>
      panelsFingerprint: string
      tartalomHash: string
      source: 'optimize' | 'manual'
      motorVerzio: string
      latestKiadas: { kiadas: number; tartalomHash: string } | null
      latestKiadasError: string | null
    }
  | { ok: false; code: 'not_found' | 'auth' | 'db'; message: string }
> {
  const user = await getSessionUser()
  // Olvasás: tenant tag OK (partner is nézhet); mentés/kiadás staff-only.
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }
  const loaded = await loadCuttingPlanRow(
    supabase,
    user.tenantId,
    quoteId,
    machineId
  )
  if (!loaded.ok) return loaded
  const r = loaded.row
  const latest = await loadLatestKiadasHash(
    supabase,
    user.tenantId,
    r.id,
    r.kiadas
  )
  return {
    ok: true,
    id: r.id,
    verzio: r.verzio,
    kiadas: latest.ok && latest.latest ? latest.latest.kiadas : r.kiadas,
    plan: r.plan,
    alapPlan: r.alap_plan,
    csoportok: r.csoportok,
    panelsFingerprint: r.panels_fingerprint,
    tartalomHash: r.tartalom_hash,
    source: r.source,
    motorVerzio: r.motor_verzio,
    latestKiadas: latest.ok ? latest.latest : null,
    latestKiadasError: latest.ok ? null : latest.message
  }
}

export async function listCuttingPlanKiadasokAction(
  quoteId: string,
  machineId: string
): Promise<
  | { ok: true; latestKiadas: number; rows: CuttingPlanKiadasRow[] }
  | { ok: false; code: 'auth' | 'db' | 'not_found'; message: string }
> {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }
  const meta = await loadCuttingPlanMeta(
    supabase,
    user.tenantId,
    quoteId,
    machineId
  )
  if (!meta.ok) return meta
  const hist = await loadCuttingPlanKiadasokLean(
    supabase,
    user.tenantId,
    meta.id
  )
  if (!hist.ok) return hist
  return {
    ok: true,
    latestKiadas: meta.kiadas,
    rows: hist.rows
  }
}

/** Egy kiadás teljes snapshotja (nyomtatás / küldés). */
export async function loadCuttingPlanKiadasSnapshotAction(
  quoteId: string,
  machineId: string,
  kiadas: number
): Promise<
  | { ok: true; row: CuttingPlanKiadasRow }
  | { ok: false; code: 'auth' | 'db' | 'not_found'; message: string }
> {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }
  const meta = await loadCuttingPlanMeta(
    supabase,
    user.tenantId,
    quoteId,
    machineId
  )
  if (!meta.ok) return meta
  return loadCuttingPlanKiadasByNumber(
    supabase,
    user.tenantId,
    meta.id,
    kiadas
  )
}

export type KiadSzabastervResult =
  | {
      ok: true
      kiadas: number
      uj: boolean
      row: CuttingPlanKiadasRow
      latestKiadas: number
      /** A kiadáskori plan verzio (barcode beírás után növekedhet). */
      verzio: number
      barcode: string
    }
  | {
      ok: false
      code: 'auth' | 'db' | 'validation' | 'conflict' | 'status'
      message: string
    }

/** Get-or-create quotes.barcode — soha nem overwrite. Mentéskor tilos. */
async function ensureQuoteBarcode(
  supabase: SupabaseClient,
  quoteId: string
): Promise<
  | { ok: true; barcode: string }
  | { ok: false; code: 'db' | 'validation'; message: string }
> {
  const { data, error } = await supabase.rpc('rendeles_vonalkod', {
    p_quote_id: quoteId
  })
  if (error) {
    console.error('rendeles_vonalkod', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  const barcode = typeof data === 'string' ? data.trim() : ''
  if (!barcode) {
    return {
      ok: false,
      code: 'validation',
      message: 'Nem sikerült vonalkódot kiosztani.'
    }
  }
  return { ok: true, barcode }
}

/**
 * Vonalkód (+ hiányzó embed) a plan jsonb-be. Verzió +1.
 * Conflict, ha közben más mentett.
 */
async function writeBarcodeIntoPlanForKiadas(
  supabase: SupabaseClient,
  tenantId: string,
  planRow: CuttingPlanRow,
  barcode: string
): Promise<
  | { ok: true; plan: SzabasSavedPlan; verzio: number }
  | { ok: false; code: 'db' | 'validation' | 'conflict'; message: string }
> {
  const currentKod = (planRow.plan.munkalap?.vonalkod || '').trim()
  const embed = checkPlanEmbed(planRow.plan)
  if (embed.ok && currentKod === barcode) {
    return { ok: true, plan: planRow.plan, verzio: planRow.verzio }
  }

  const [sheetMaterials, edgeMaterials, company, anyagMennyiseg, bruttoOsszesen, szolgaltatasok] = await Promise.all([
    listOptiSheetMaterials(supabase, tenantId),
    listOptiEdgeMaterials(supabase, tenantId),
    getTenantCompany(supabase, tenantId).catch(() => null),
    loadQuoteMaterialQtyForMunkalap(supabase, planRow.quote_id),
    loadQuoteBruttoOsszesen(supabase, planRow.quote_id),
    loadQuoteSzolgaltatasokForMunkalap(supabase, planRow.quote_id)
  ])
  if (bruttoOsszesen == null) {
    return {
      ok: false,
      code: 'validation',
      message: 'Hiányzik az ajánlat bruttó végösszege.'
    }
  }
  const quoteEdit = await getQuoteForOptiEdit(
    supabase,
    tenantId,
    planRow.quote_id,
    sheetMaterials,
    edgeMaterials,
    { loadPanelsWhenLocked: true }
  )
  if (!quoteEdit) {
    return {
      ok: false,
      code: 'validation',
      message: 'A rendelés nem olvasható a címkeadat pótlásához.'
    }
  }

  const existing = planRow.plan.munkalap
  const vevo =
    existing?.vevo?.trim() || quoteEdit.customer?.name?.trim() || ''
  if (!vevo) {
    return {
      ok: false,
      code: 'validation',
      message:
        'A tervből hiányzik a munkalap fejléc. Mentsd újra, mielőtt kiadnád.'
    }
  }

  const gyartasIso =
    existing?.gyartasIso ?? quoteEdit.production_date ?? null
  const munkalap: PlanMunkalapFejlec = {
    vevo,
    munka: existing?.munka ?? (quoteEdit.project_name?.trim() || undefined),
    vevoTelefon:
      existing?.vevoTelefon?.trim() ||
      quoteEdit.customer?.mobile?.trim() ||
      undefined,
    vevoEmail:
      existing?.vevoEmail?.trim() ||
      quoteEdit.customer?.email?.trim() ||
      undefined,
    rendeles:
      existing?.rendeles?.trim() ||
      quoteEdit.order_number?.trim() ||
      quoteEdit.quote_number,
    vonalkod: barcode,
    gep: existing?.gep?.trim() || planRow.plan.machineName || '—',
    gyartas: existing?.gyartas || formatGyartasDatum(gyartasIso),
    gyartasIso,
    elzarok: existing?.elzarok,
    cegNev: existing?.cegNev ?? company?.name ?? undefined,
    bruttoOsszesen,
    ...(szolgaltatasok != null
      ? { szolgaltatasok }
      : existing?.szolgaltatasok != null
        ? { szolgaltatasok: existing.szolgaltatasok }
        : {})
  }

  let enriched: SzabasSavedPlan
  try {
    enriched = enrichPlanForSave({
      plan: planRow.plan,
      panels: quoteEdit.panels,
      sheetMaterials,
      edgeMaterials,
      munkalap,
      anyagMennyiseg
    })
  } catch (e) {
    return {
      ok: false,
      code: 'validation',
      message:
        e instanceof Error
          ? e.message
          : 'A címkeadatok nem álltak össze kiadáshoz.'
    }
  }

  const after = checkPlanEmbed(enriched)
  if (!after.ok) {
    return { ok: false, code: 'validation', message: after.message }
  }

  const nextVerzio = planRow.verzio + 1
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .update({
      plan: enriched,
      verzio: nextVerzio,
      updated_at: new Date().toISOString()
    })
    .eq('id', planRow.id)
    .eq('tenant_id', tenantId)
    .eq('verzio', planRow.verzio)
    .select('id, verzio')
  if (error) {
    console.error('writeBarcodeIntoPlanForKiadas', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  if (!data?.length) {
    return {
      ok: false,
      code: 'conflict',
      message: 'Közben módosították a tervet. Töltsd be újra.'
    }
  }
  return { ok: true, plan: enriched, verzio: nextVerzio }
}

/** Gép-ID-k, amelyekhez van mentett szabásterv (gyártásba adás dialógus). */
export async function listQuoteCuttingPlanMachineIdsAction(
  quoteId: string
): Promise<
  | {
      ok: true
      machineIds: string[]
      maxKiadas: number
      /** Legnagyobb kiadású gép — szabástérkép default, ha nincs production_machine. */
      preferredMachineId: string | null
    }
  | { ok: false; code: 'auth' | 'db'; message: string }
> {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .select('machine_id, kiadas')
    .eq('tenant_id', user.tenantId)
    .eq('quote_id', quoteId)
  if (error) {
    console.error('listQuoteCuttingPlanMachineIds', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  const rows = data ?? []
  const machineIds = [...new Set(rows.map((r) => String(r.machine_id)))]
  const maxKiadas = Math.max(0, ...rows.map((r) => Number(r.kiadas) || 0))
  let preferredMachineId: string | null = null
  if (rows.length) {
    const best = [...rows].sort((a, b) => {
      const dk = (Number(b.kiadas) || 0) - (Number(a.kiadas) || 0)
      if (dk !== 0) return dk
      return String(a.machine_id).localeCompare(String(b.machine_id))
    })[0]
    preferredMachineId = best ? String(best.machine_id) : null
  }
  return { ok: true, machineIds, maxKiadas, preferredMachineId }
}

/** Kiadás: ensure barcode → plan (verzio+1) → kiad_szabasterv(új verzio). */
export async function kiadSzabastervAction(input: {
  quoteId: string
  machineId: string
  expectedVerzio: number
}): Promise<KiadSzabastervResult> {
  const user = await getSessionUser()
  const denied = assertStaffCuttingPlanWriter(user)
  if (denied || !user?.tenantId) {
    return denied ?? { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }

  const loaded = await loadCuttingPlanRow(
    supabase,
    user.tenantId,
    input.quoteId,
    input.machineId
  )
  if (!loaded.ok) {
    return { ok: false, code: 'validation', message: loaded.message }
  }
  let planRow = loaded.row
  if (planRow.verzio !== input.expectedVerzio) {
    return {
      ok: false,
      code: 'conflict',
      message: 'Közben módosították a tervet. Töltsd be újra.'
    }
  }

  const ensured = await ensureQuoteBarcode(supabase, input.quoteId)
  if (!ensured.ok) {
    return {
      ok: false,
      code: ensured.code,
      message: ensured.message
    }
  }

  const written = await writeBarcodeIntoPlanForKiadas(
    supabase,
    user.tenantId,
    planRow,
    ensured.barcode
  )
  if (!written.ok) {
    return {
      ok: false,
      code: written.code,
      message: written.message
    }
  }
  planRow = { ...planRow, plan: written.plan, verzio: written.verzio }

  const { data, error } = await supabase.rpc('kiad_szabasterv', {
    p_plan_id: planRow.id,
    p_verzio: written.verzio
  })
  if (error) {
    const msg = error.message || 'A kiadás sikertelen.'
    if (/módosították/i.test(msg)) {
      return { ok: false, code: 'conflict', message: msg }
    }
    if (/állapotban/i.test(msg)) {
      return { ok: false, code: 'status', message: msg }
    }
    console.error('kiad_szabasterv', msg)
    return { ok: false, code: 'db', message: msg }
  }

  const rpcRow = Array.isArray(data) ? data[0] : data
  const kiadas = Number(
    (rpcRow as { kiadas?: number } | null)?.kiadas ?? 0
  )
  const uj = Boolean((rpcRow as { uj?: boolean } | null)?.uj)

  const snap = await loadCuttingPlanKiadasByNumber(
    supabase,
    user.tenantId,
    planRow.id,
    kiadas
  )
  if (!snap.ok) {
    return {
      ok: false,
      code: snap.code === 'not_found' ? 'db' : snap.code,
      message:
        snap.code === 'not_found'
          ? 'A kiadás létrejött, de az előzménysor nem olvasható.'
          : snap.message
    }
  }
  const row = snap.row

  const refreshed = await loadCuttingPlanRow(
    supabase,
    user.tenantId,
    input.quoteId,
    input.machineId
  )
  const latestKiadas = refreshed.ok ? refreshed.row.kiadas : kiadas

  return {
    ok: true,
    kiadas,
    uj,
    row,
    latestKiadas,
    verzio: written.verzio,
    barcode: ensured.barcode
  }
}

/**
 * Sikeres gépre írás után — Megrendelés infó „✓ Kiküldve” jelzéshez.
 * ZIP tartalék / hiba esetén NE hívd.
 */
export async function markGepreKuldveAction(input: {
  quoteId: string
  machineId: string
  kiadas: number
  /** Pontos kiküldött fájlnevek (basename + role). */
  files?: { name: string; role: 'program' | 'list' }[]
}): Promise<
  | { ok: true }
  | { ok: false; code: 'auth' | 'db' | 'validation'; message: string }
> {
  const user = await getSessionUser()
  const denied = assertStaffCuttingPlanWriter(user)
  if (denied || !user?.tenantId) {
    return denied ?? { ok: false, code: 'auth', message: 'Nincs bejelentkezve.' }
  }
  const kiadas = Math.floor(Number(input.kiadas) || 0)
  if (kiadas < 1) {
    return { ok: false, code: 'validation', message: 'Érvénytelen kiadásszám.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, code: 'db', message: 'Adatbázis nem elérhető.' }
  }

  const { data: machine, error: machErr } = await supabase
    .from('production_machines')
    .select('id, name')
    .eq('id', input.machineId)
    .eq('tenant_id', user.tenantId)
    .is('deleted_at', null)
    .maybeSingle()
  if (machErr) {
    console.error('markGepreKuldve machine', machErr.message)
    return { ok: false, code: 'db', message: machErr.message }
  }
  if (!machine) {
    return { ok: false, code: 'validation', message: 'Nincs ilyen gép.' }
  }

  const name =
    (machine.name as string | null)?.trim() || 'Gép'
  const files =
    input.files
      ?.map((f) => ({
        name: String(f.name || '').trim(),
        role: f.role
      }))
      .filter(
        (f) =>
          f.name &&
          (f.role === 'program' || f.role === 'list')
      ) ?? []
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .update({
      gepre_kuldve_at: now,
      gepre_kuldve_kiadas: kiadas,
      gepre_kuldve_machine_name: name,
      gepre_kuldve_machine_id: input.machineId,
      gepre_kuldve_files: files.length ? files : null,
      updated_at: now
    })
    .eq('tenant_id', user.tenantId)
    .eq('quote_id', input.quoteId)
    .eq('machine_id', input.machineId)
    .select('id')

  if (error) {
    console.error('markGepreKuldve', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  if (!data?.length) {
    return {
      ok: false,
      code: 'validation',
      message: 'Nincs mentett szabásterv ehhez a géphez.'
    }
  }
  return { ok: true }
}

/**
 * Régi gép utolsó kiküldött fájljai (törléshez).
 * Preferálja a tárolt gepre_kuldve_files-t; ha üres, a kiadás snapshotból számol.
 */
export async function loadGepreKuldveSentFilesAction(input: {
  quoteId: string
  machineId: string
}): Promise<
  | {
      ok: true
      machineName: string
      files: { name: string; role: 'program' | 'list' }[]
      kiadas: number
    }
  | { ok: false; message: string }
> {
  const user = await getSessionUser()
  if (!user?.tenantId) {
    return { ok: false, message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, message: 'Adatbázis nem elérhető.' }
  }

  const planRes = await loadCuttingPlanRow(
    supabase,
    user.tenantId,
    input.quoteId,
    input.machineId
  )
  if (!planRes.ok) {
    return { ok: false, message: planRes.message }
  }
  const row = planRes.row
  const sentKiadas = row.gepre_kuldve_kiadas
  if (!row.gepre_kuldve_at || !sentKiadas || sentKiadas < 1) {
    return { ok: false, message: 'Nincs korábbi kiküldés ezen a gépen.' }
  }
  const machineName =
    row.gepre_kuldve_machine_name?.trim() || 'Gép'

  if (row.gepre_kuldve_files?.length) {
    return {
      ok: true,
      machineName,
      files: row.gepre_kuldve_files,
      kiadas: sentKiadas
    }
  }

  const kiadasRes = await loadCuttingPlanKiadasByNumber(
    supabase,
    user.tenantId,
    row.id,
    sentKiadas
  )
  if (!kiadasRes.ok) {
    return {
      ok: false,
      message:
        kiadasRes.code === 'not_found'
          ? 'A kiküldött kiadás snapshotja hiányzik.'
          : kiadasRes.message
    }
  }
  const snap = kiadasRes.row

  try {
    const files = listSentExportEntriesFromKiadas(snap)
    if (!files.length) {
      return { ok: false, message: 'A kiküldött kiadásból nincs fájlnév.' }
    }
    return { ok: true, machineName, files, kiadas: sentKiadas }
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error ? e.message : 'Fájlnevek számítása sikertelen.'
    }
  }
}

/** Tartós figyelmeztetés a régi gép fájljairól. */
export async function setGepreTorlesPendingAction(input: {
  quoteId: string
  /** A régi gép plan sora (ahol a fájlok voltak). */
  machineId: string
  machineName: string
  files: string[]
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await getSessionUser()
  const denied = assertStaffCuttingPlanWriter(user)
  if (denied || !user?.tenantId) {
    return denied ?? { ok: false, message: 'Nincs bejelentkezve.' }
  }
  const files = input.files.map((f) => f.trim()).filter(Boolean)
  if (!files.length) {
    return { ok: false, message: 'Nincs fájlnév a figyelmeztetéshez.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, message: 'Adatbázis nem elérhető.' }
  }
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .update({
      gepre_torles_pending_files: files,
      gepre_torles_pending_machine_name:
        input.machineName.trim() || 'Gép',
      gepre_torles_pending_at: now,
      updated_at: now
    })
    .eq('tenant_id', user.tenantId)
    .eq('quote_id', input.quoteId)
    .eq('machine_id', input.machineId)
    .select('id')

  if (error) {
    console.error('setGepreTorlesPending', error.message)
    return { ok: false, message: error.message }
  }
  if (!data?.length) {
    return { ok: false, message: 'Nincs mentett szabásterv ehhez a géphez.' }
  }
  revalidatePath(`/ajanlatok/${input.quoteId}`)
  revalidatePath(`/ajanlatok/${input.quoteId}/szabas-terkep`)
  return { ok: true }
}

/** User nyugtázta: „Töröltem”. */
export async function clearGepreTorlesPendingAction(input: {
  quoteId: string
  machineId: string
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await getSessionUser()
  const denied = assertStaffCuttingPlanWriter(user)
  if (denied || !user?.tenantId) {
    return denied ?? { ok: false, message: 'Nincs bejelentkezve.' }
  }
  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, message: 'Adatbázis nem elérhető.' }
  }
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .update({
      gepre_torles_pending_files: null,
      gepre_torles_pending_machine_name: null,
      gepre_torles_pending_at: null,
      updated_at: now
    })
    .eq('tenant_id', user.tenantId)
    .eq('quote_id', input.quoteId)
    .eq('machine_id', input.machineId)
    .select('id')

  if (error) {
    console.error('clearGepreTorlesPending', error.message)
    return { ok: false, message: error.message }
  }
  if (!data?.length) {
    return { ok: false, message: 'Nincs mentett szabásterv ehhez a géphez.' }
  }
  revalidatePath(`/ajanlatok/${input.quoteId}`)
  revalidatePath(`/ajanlatok/${input.quoteId}/szabas-terkep`)
  return { ok: true }
}

export type { CutMachineKind }
