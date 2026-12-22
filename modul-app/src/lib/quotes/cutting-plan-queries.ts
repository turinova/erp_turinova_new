import type { SupabaseClient } from '@supabase/supabase-js'

import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import type { CuttingPlanKiadasRow } from '@/lib/quotes/cutting-plan-kiadas'
import type {
  CuttingPlanRow,
  GepreKuldveFileEntry,
  LoadCuttingPlanResult,
  QuoteGepreKuldveInfo,
  QuoteGepreTorlesPending
} from '@/lib/quotes/cutting-plan-types'

function parseGepreKuldveFiles(raw: unknown): GepreKuldveFileEntry[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null
  const out: GepreKuldveFileEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const name = typeof rec.name === 'string' ? rec.name.trim() : ''
    const role = rec.role === 'program' || rec.role === 'list' ? rec.role : null
    if (!name || !role) continue
    out.push({ name, role })
  }
  return out.length ? out : null
}

function mapRow(raw: Record<string, unknown>): CuttingPlanRow {
  const pendingFiles = Array.isArray(raw.gepre_torles_pending_files)
    ? (raw.gepre_torles_pending_files as unknown[])
        .map((f) => String(f).trim())
        .filter(Boolean)
    : null
  return {
    id: String(raw.id),
    tenant_id: String(raw.tenant_id),
    quote_id: String(raw.quote_id),
    machine_id: String(raw.machine_id),
    verzio: Number(raw.verzio) || 1,
    kiadas: Number(raw.kiadas) || 0,
    motor_verzio: String(raw.motor_verzio ?? ''),
    panels_fingerprint: String(raw.panels_fingerprint ?? ''),
    tartalom_hash: String(raw.tartalom_hash ?? ''),
    plan: raw.plan as SzabasSavedPlan,
    csoportok: (raw.csoportok ?? {}) as Record<string, Csoport[]>,
    alap_plan: raw.alap_plan as SzabasSavedPlan,
    source: raw.source === 'manual' ? 'manual' : 'optimize',
    saved_by: raw.saved_by ? String(raw.saved_by) : null,
    created_at: String(raw.created_at ?? ''),
    updated_at: String(raw.updated_at ?? ''),
    gepre_kuldve_at: raw.gepre_kuldve_at
      ? String(raw.gepre_kuldve_at)
      : null,
    gepre_kuldve_kiadas:
      raw.gepre_kuldve_kiadas != null
        ? Number(raw.gepre_kuldve_kiadas) || null
        : null,
    gepre_kuldve_machine_name: raw.gepre_kuldve_machine_name
      ? String(raw.gepre_kuldve_machine_name)
      : null,
    gepre_kuldve_machine_id: raw.gepre_kuldve_machine_id
      ? String(raw.gepre_kuldve_machine_id)
      : null,
    gepre_kuldve_files: parseGepreKuldveFiles(raw.gepre_kuldve_files),
    gepre_torles_pending_files:
      pendingFiles && pendingFiles.length ? pendingFiles : null,
    gepre_torles_pending_machine_name: raw.gepre_torles_pending_machine_name
      ? String(raw.gepre_torles_pending_machine_name)
      : null,
    gepre_torles_pending_at: raw.gepre_torles_pending_at
      ? String(raw.gepre_torles_pending_at)
      : null
  }
}

const PLAN_SELECT =
  'id, tenant_id, quote_id, machine_id, verzio, kiadas, motor_verzio, panels_fingerprint, tartalom_hash, plan, csoportok, alap_plan, source, saved_by, created_at, updated_at, gepre_kuldve_at, gepre_kuldve_kiadas, gepre_kuldve_machine_name, gepre_kuldve_machine_id, gepre_kuldve_files, gepre_torles_pending_files, gepre_torles_pending_machine_name, gepre_torles_pending_at'

export async function loadCuttingPlanRow(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string,
  machineId: string
): Promise<LoadCuttingPlanResult> {
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .select(PLAN_SELECT)
    .eq('tenant_id', tenantId)
    .eq('quote_id', quoteId)
    .eq('machine_id', machineId)
    .maybeSingle()

  if (error) {
    console.error('loadCuttingPlanRow', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  if (!data) {
    return { ok: false, code: 'not_found', message: 'Nincs mentett szabásterv.' }
  }
  return { ok: true, row: mapRow(data as Record<string, unknown>) }
}

const KIADAS_LIST_SELECT =
  'id, plan_id, kiadas, tartalom_hash, motor_verzio, panels_fingerprint, kiadta, kiadva'
const KIADAS_FULL_SELECT =
  'id, plan_id, kiadas, tartalom_hash, plan, csoportok, motor_verzio, panels_fingerprint, kiadta, kiadva'

const EMPTY_KIADAS_PLAN = { materials: [] } as unknown as SzabasSavedPlan

function mapKiadasRow(
  raw: Record<string, unknown>,
  withSnapshot: boolean
): CuttingPlanKiadasRow {
  return {
    id: String(raw.id),
    plan_id: String(raw.plan_id),
    kiadas: Number(raw.kiadas),
    tartalom_hash: String(raw.tartalom_hash ?? ''),
    plan: withSnapshot
      ? (raw.plan as SzabasSavedPlan)
      : EMPTY_KIADAS_PLAN,
    csoportok: withSnapshot
      ? ((raw.csoportok ?? {}) as Record<string, Csoport[]>)
      : {},
    motor_verzio: String(raw.motor_verzio ?? ''),
    panels_fingerprint: String(raw.panels_fingerprint ?? ''),
    kiadta: raw.kiadta ? String(raw.kiadta) : null,
    kiadva: String(raw.kiadva ?? ''),
    snapshotLoaded: withSnapshot
  }
}

export async function loadCuttingPlanMeta(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string,
  machineId: string
): Promise<
  | { ok: true; id: string; kiadas: number; verzio: number }
  | { ok: false; code: 'not_found' | 'db'; message: string }
> {
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .select('id, kiadas, verzio')
    .eq('tenant_id', tenantId)
    .eq('quote_id', quoteId)
    .eq('machine_id', machineId)
    .maybeSingle()
  if (error) {
    console.error('loadCuttingPlanMeta', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  if (!data) {
    return { ok: false, code: 'not_found', message: 'Nincs mentett szabásterv.' }
  }
  return {
    ok: true,
    id: String(data.id),
    kiadas: Number(data.kiadas) || 0,
    verzio: Number(data.verzio) || 1
  }
}

export async function loadCuttingPlanKiadasok(
  supabase: SupabaseClient,
  tenantId: string,
  planId: string
): Promise<
  | { ok: true; rows: CuttingPlanKiadasRow[] }
  | { ok: false; code: 'db'; message: string }
> {
  const { data, error } = await supabase
    .from('quote_cutting_plan_kiadasok')
    .select(KIADAS_FULL_SELECT)
    .eq('tenant_id', tenantId)
    .eq('plan_id', planId)
    .order('kiadas', { ascending: false })

  if (error) {
    console.error('loadCuttingPlanKiadasok', error.message)
    return { ok: false, code: 'db', message: error.message }
  }

  const rows = (data ?? []).map((raw) =>
    mapKiadasRow(raw as Record<string, unknown>, true)
  )
  return { ok: true, rows }
}

/**
 * Az adott terv legnagyobb kiadása. A tervsor `kiadas` mezője csak azt dönti el,
 * hogy van-e egyáltalán kiadás; a hash a kiadástábla utolsó sorából jön.
 */
export async function loadLatestKiadasHash(
  supabase: SupabaseClient,
  tenantId: string,
  planId: string,
  planKiadas: number
): Promise<
  | { ok: true; latest: { kiadas: number; tartalomHash: string } | null }
  | { ok: false; code: 'db'; message: string }
> {
  if (planKiadas < 1) return { ok: true, latest: null }
  const { data, error } = await supabase
    .from('quote_cutting_plan_kiadasok')
    .select('kiadas, tartalom_hash')
    .eq('tenant_id', tenantId)
    .eq('plan_id', planId)
    .order('kiadas', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error('loadLatestKiadasHash', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  if (!data) return { ok: true, latest: null }
  return {
    ok: true,
    latest: {
      kiadas: Number(data.kiadas) || 0,
      tartalomHash: String(data.tartalom_hash ?? '')
    }
  }
}

/** Lista UI: nincs plan/csoportok JSON. */
export async function loadCuttingPlanKiadasokLean(
  supabase: SupabaseClient,
  tenantId: string,
  planId: string
): Promise<
  | { ok: true; rows: CuttingPlanKiadasRow[] }
  | { ok: false; code: 'db'; message: string }
> {
  const { data, error } = await supabase
    .from('quote_cutting_plan_kiadasok')
    .select(KIADAS_LIST_SELECT)
    .eq('tenant_id', tenantId)
    .eq('plan_id', planId)
    .order('kiadas', { ascending: false })

  if (error) {
    console.error('loadCuttingPlanKiadasokLean', error.message)
    return { ok: false, code: 'db', message: error.message }
  }

  const rows = (data ?? []).map((raw) =>
    mapKiadasRow(raw as Record<string, unknown>, false)
  )
  return { ok: true, rows }
}

export async function loadCuttingPlanKiadasByNumber(
  supabase: SupabaseClient,
  tenantId: string,
  planId: string,
  kiadas: number
): Promise<
  | { ok: true; row: CuttingPlanKiadasRow }
  | { ok: false; code: 'not_found' | 'db'; message: string }
> {
  const n = Math.floor(Number(kiadas) || 0)
  if (n < 1) {
    return { ok: false, code: 'not_found', message: 'Érvénytelen kiadásszám.' }
  }
  const { data, error } = await supabase
    .from('quote_cutting_plan_kiadasok')
    .select(KIADAS_FULL_SELECT)
    .eq('tenant_id', tenantId)
    .eq('plan_id', planId)
    .eq('kiadas', n)
    .maybeSingle()
  if (error) {
    console.error('loadCuttingPlanKiadasByNumber', error.message)
    return { ok: false, code: 'db', message: error.message }
  }
  if (!data) {
    return {
      ok: false,
      code: 'not_found',
      message: 'A kiadás snapshotja nem olvasható.'
    }
  }
  return { ok: true, row: mapKiadasRow(data as Record<string, unknown>, true) }
}

/**
 * Ajánlat adatlap: a legutóbbi sikeres gépre kiküldés (bármely gép).
 * Ha nincs / oszlop még nincs a DB-ben → null.
 */
export async function loadQuoteGepreKuldve(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string
): Promise<QuoteGepreKuldveInfo | null> {
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .select(
      'machine_id, kiadas, gepre_kuldve_at, gepre_kuldve_kiadas, gepre_kuldve_machine_name'
    )
    .eq('tenant_id', tenantId)
    .eq('quote_id', quoteId)
    .not('gepre_kuldve_at', 'is', null)
    .order('gepre_kuldve_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) {
    // Oszlop még nincs (migráció előtt) — ne törje az adatlapot
    console.warn('loadQuoteGepreKuldve', error.message)
    return null
  }
  if (!data?.gepre_kuldve_at) return null
  const sentKiadas = Number(data.gepre_kuldve_kiadas) || 0
  if (sentKiadas < 1) return null
  return {
    at: String(data.gepre_kuldve_at),
    machineId: String(data.machine_id),
    machineName:
      (data.gepre_kuldve_machine_name as string | null)?.trim() || 'Gép',
    sentKiadas,
    planKiadas: Number(data.kiadas) || 0
  }
}

/**
 * Tartós figyelmeztetés: régi gép fájljai, amiket nem sikerült törölni.
 * A legkorábbi pending sor (bármely gép a rendelésen).
 */
export async function loadQuoteGepreTorlesPending(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string
): Promise<QuoteGepreTorlesPending | null> {
  const { data, error } = await supabase
    .from('quote_cutting_plans')
    .select(
      'machine_id, gepre_torles_pending_files, gepre_torles_pending_machine_name, gepre_torles_pending_at'
    )
    .eq('tenant_id', tenantId)
    .eq('quote_id', quoteId)
    .not('gepre_torles_pending_at', 'is', null)
    .order('gepre_torles_pending_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (error) {
    console.warn('loadQuoteGepreTorlesPending', error.message)
    return null
  }
  if (!data?.gepre_torles_pending_at) return null
  const files = Array.isArray(data.gepre_torles_pending_files)
    ? (data.gepre_torles_pending_files as unknown[])
        .map((f) => String(f).trim())
        .filter(Boolean)
    : []
  if (!files.length) return null
  return {
    planMachineId: String(data.machine_id),
    machineName:
      (data.gepre_torles_pending_machine_name as string | null)?.trim() ||
      'Gép',
    files,
    at: String(data.gepre_torles_pending_at)
  }
}
