/**
 * Gépenkénti csúszás (automata).
 * Kézi mindig 0. Mintában: lejárt ígéretű munkák (nyitott = tévesztés).
 * Régi rendelés: ígéret = production_date + méretlépcső.
 * Hiszterézis: < 75% → +1, < 60% → +2; csökkenteni csak ≥ 80%-nál.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import { addDaysYmd, budapestTodayYmd, toBudapestYmdFromIso } from '@/lib/home/date'
import { isWorkdayYmd, loadWorkCalendar } from '@/lib/orders/late-cutoff'
import {
  effectivePromisedReadyYmd,
  readyOffsetWorkdays,
  signedWorkdayDiff
} from '@/lib/quotes/production-eta'

export const SLIP_LOOKBACK_WORKDAYS = 15
export const SLIP_MIN_SAMPLE = 8
export const SLIP_HIT_SOFT = 0.75
export const SLIP_HIT_HARD = 0.6
/** Csúszás csökkentése csak ezen a találaton (vagy felette). */
export const SLIP_HIT_DISARM = 0.8
/** Ennyi munkanapot játszunk vissza a hiszterézis állapotához. */
export const SLIP_REPLAY_WORKDAYS = 10
/** „Korán” = legalább ennyi munkanappal az ígéret előtt kész. */
export const EARLY_WORKDAYS = 2

export type MachineSlipInfo = {
  machineId: string
  machineName: string
  machineType: 'manual' | 'auto'
  slipWorkdays: number
  sampleN: number
  hits: number
  hitRate: number | null
  /** Kész munkák a mintában (eltérés-statisztikához) */
  readyN: number
  /** Ebből ≥ EARLY_WORKDAYS munkanappal korábban kész */
  earlyN: number
  /** Átlagos eltérés munkanapban (kész − ígéret); null ha nincs kész */
  meanDeviationWorkdays: number | null
}

/** Pure: n < 8 → 0; hit < 60% → 2; < 75% → 1; különben 0. */
export function slipFromHitRate(sampleN: number, hits: number): number {
  if (sampleN < SLIP_MIN_SAMPLE) return 0
  const rate = hits / sampleN
  if (rate < SLIP_HIT_HARD) return 2
  if (rate < SLIP_HIT_SOFT) return 1
  return 0
}

/**
 * Pure: napi minták (régi → új) → végső csúszás hiszterézissel.
 * Emelés azonnal; csökkentés csak ha a találat ≥ SLIP_HIT_DISARM (vagy kevés a minta).
 */
export function slipWithHysteresis(
  series: Array<{ sampleN: number; hits: number }>
): number {
  let state = 0
  for (const s of series) {
    const target = slipFromHitRate(s.sampleN, s.hits)
    if (target >= state) {
      state = target
      continue
    }
    if (s.sampleN < SLIP_MIN_SAMPLE) {
      state = 0
      continue
    }
    if (s.hits / s.sampleN >= SLIP_HIT_DISARM) state = target
  }
  return state
}

function previousWorkdaysBefore(
  today: string,
  n: number,
  calendar: Map<string, string>
): string {
  let d = today
  let left = n
  while (left > 0) {
    d = addDaysYmd(d, -1)
    if (isWorkdayYmd(d, calendar)) left -= 1
  }
  return d
}

type SampleRow = {
  machineId: string
  promised: string
  /** Kész nap (ready_at, különben finished_at); null = nyitott */
  doneYmd: string | null
}

function sampleAt(
  rows: SampleRow[],
  machineId: string,
  day: string,
  calendar: Map<string, string>
): { sampleN: number; hits: number; window: SampleRow[] } {
  const windowStart = previousWorkdaysBefore(day, SLIP_LOOKBACK_WORKDAYS, calendar)
  const window = rows.filter(
    (r) =>
      r.machineId === machineId &&
      r.promised >= windowStart &&
      r.promised < day
  )
  let hits = 0
  for (const r of window) {
    if (r.doneYmd && r.doneYmd <= r.promised) hits += 1
  }
  return { sampleN: window.length, hits, window }
}

type SlipCacheEntry = {
  today: string
  byMachine: Map<string, MachineSlipInfo>
}

const slipCacheByTenant = new Map<string, SlipCacheEntry>()

export function clearMachineSlipCacheForTests() {
  slipCacheByTenant.clear()
}

function emptyInfo(
  m: { id: string; name: string; machine_type: 'manual' | 'auto' }
): MachineSlipInfo {
  return {
    machineId: m.id,
    machineName: m.name,
    machineType: m.machine_type,
    slipWorkdays: 0,
    sampleN: 0,
    hits: 0,
    hitRate: null,
    readyN: 0,
    earlyN: 0,
    meanDeviationWorkdays: null
  }
}

/**
 * Gépenkénti csúszás — tenant+nap cache (délelőtt/délután ugyanaz).
 * Mindig az összes aktív gépet számolja (részleges lista ne rontsa a cache-t).
 * Kézi: mindig 0. Törölt / cancelled ki.
 */
export async function loadMachineSlips(
  supabase: SupabaseClient,
  tenantId: string,
  _machinesHint?: Array<{
    id: string
    name: string
    machine_type: 'manual' | 'auto'
  }>
): Promise<Map<string, MachineSlipInfo>> {
  const today = budapestTodayYmd()
  const cached = slipCacheByTenant.get(tenantId)
  if (cached && cached.today === today) {
    return cached.byMachine
  }

  const { data: machineRows, error: machineErr } = await supabase
    .from('production_machines')
    .select('id, name, machine_type')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)

  if (machineErr) {
    console.error('loadMachineSlips machines', machineErr.message)
  }

  const machines = (machineRows ?? []).map((row) => ({
    id: row.id as string,
    name: String(row.name),
    machine_type: (row.machine_type === 'manual' ? 'manual' : 'auto') as
      | 'manual'
      | 'auto'
  }))

  const result = new Map<string, MachineSlipInfo>()
  for (const m of machines) {
    if (m.machine_type === 'manual') result.set(m.id, emptyInfo(m))
  }

  const autoMachines = machines.filter((m) => m.machine_type === 'auto')
  if (autoMachines.length === 0) {
    slipCacheByTenant.set(tenantId, { today, byMachine: result })
    return result
  }

  const spanWorkdays = SLIP_LOOKBACK_WORKDAYS + SLIP_REPLAY_WORKDAYS
  const calendar = await loadWorkCalendar(
    supabase,
    tenantId,
    addDaysYmd(today, -(spanWorkdays * 2 + 21)),
    addDaysYmd(today, 1)
  )
  const replayDays: string[] = []
  {
    let d = today
    replayDays.unshift(d)
    while (replayDays.length < SLIP_REPLAY_WORKDAYS) {
      d = addDaysYmd(d, -1)
      if (isWorkdayYmd(d, calendar)) replayDays.unshift(d)
    }
  }
  const earliestWindowStart = previousWorkdaysBefore(
    replayDays[0]!,
    SLIP_LOOKBACK_WORKDAYS,
    calendar
  )
  // Gyártási nap ablak: ígéret = prod + akár +6 → bővebb lekérdezés
  const prodWindowStart = addDaysYmd(earliestWindowStart, -14)

  const autoIds = autoMachines.map((m) => m.id)
  const { data: quoteRows, error } = await supabase
    .from('quotes')
    .select(
      'id, status, production_machine_id, production_date, planned_ready_date, ready_at, finished_at'
    )
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .neq('status', 'cancelled')
    .in('production_machine_id', autoIds)
    .not('production_date', 'is', null)
    .gte('production_date', prodWindowStart)
    .lt('production_date', today)

  if (error) {
    console.error('loadMachineSlips quotes', error.message)
    for (const m of autoMachines) result.set(m.id, emptyInfo(m))
    slipCacheByTenant.set(tenantId, { today, byMachine: result })
    return result
  }

  const quotes = quoteRows ?? []
  const quoteIds = quotes.map((q) => q.id as string)
  const meters = new Map<string, { cutting: number; edge: number }>()
  if (quoteIds.length > 0) {
    const { data: lines } = await supabase
      .from('quote_material_lines')
      .select('quote_id, cutting_length_m, edge_length_m')
      .in('quote_id', quoteIds)
    for (const row of lines ?? []) {
      const id = row.quote_id as string
      const prev = meters.get(id) ?? { cutting: 0, edge: 0 }
      prev.cutting += Number(row.cutting_length_m) || 0
      prev.edge += Number(row.edge_length_m) || 0
      meters.set(id, prev)
    }
    const missing = quoteIds.filter((id) => !meters.has(id))
    if (missing.length > 0) {
      const { data: pricing } = await supabase
        .from('quote_materials_pricing')
        .select('quote_id, cutting_length_m')
        .in('quote_id', missing)
      for (const row of pricing ?? []) {
        const id = row.quote_id as string
        const prev = meters.get(id) ?? { cutting: 0, edge: 0 }
        prev.cutting += Number(row.cutting_length_m) || 0
        meters.set(id, prev)
      }
    }
  }

  const rows: SampleRow[] = []
  for (const q of quotes) {
    const m = meters.get(q.id as string) ?? { cutting: 0, edge: 0 }
    const promised = effectivePromisedReadyYmd({
      productionDate: q.production_date as string | null,
      plannedReadyDate: q.planned_ready_date as string | null,
      fm: m.cutting,
      hasEdge: m.edge > 0,
      calendar
    })
    if (!promised) continue
    const status = q.status as string
    let doneYmd: string | null = null
    if (status === 'ready' || status === 'finished') {
      const doneIso =
        (q.ready_at as string | null) ?? (q.finished_at as string | null)
      doneYmd = doneIso ? toBudapestYmdFromIso(doneIso) : null
    }
    rows.push({
      machineId: q.production_machine_id as string,
      promised,
      doneYmd
    })
  }

  for (const m of autoMachines) {
    const series = replayDays.map((day) => sampleAt(rows, m.id, day, calendar))
    const current = series[series.length - 1]!
    let readyN = 0
    let earlyN = 0
    let devSum = 0
    for (const r of current.window) {
      if (!r.doneYmd) continue
      const dev = signedWorkdayDiff(r.promised, r.doneYmd, calendar)
      readyN += 1
      devSum += dev
      if (dev <= -EARLY_WORKDAYS) earlyN += 1
    }
    result.set(m.id, {
      machineId: m.id,
      machineName: m.name,
      machineType: 'auto',
      slipWorkdays: slipWithHysteresis(series),
      sampleN: current.sampleN,
      hits: current.hits,
      hitRate: current.sampleN > 0 ? current.hits / current.sampleN : null,
      readyN,
      earlyN,
      meanDeviationWorkdays:
        readyN > 0 ? Math.round((devSum / readyN) * 10) / 10 : null
    })
  }

  slipCacheByTenant.set(tenantId, { today, byMachine: result })
  return result
}

export function slipsRecord(
  slips: Map<string, MachineSlipInfo>
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, info] of slips) out[id] = info.slipWorkdays
  return out
}

/** Gépek ahol slip > 0 */
export function slipHints(
  slips: Map<string, MachineSlipInfo>
): Array<{ machineName: string; slipWorkdays: number }> {
  return [...slips.values()]
    .filter((s) => s.slipWorkdays > 0)
    .sort((a, b) => b.slipWorkdays - a.slipWorkdays || a.machineName.localeCompare(b.machineName, 'hu'))
    .map((s) => ({
      machineName: s.machineName,
      slipWorkdays: s.slipWorkdays
    }))
}

// re-export for tests / callers that need offset with slip
export { readyOffsetWorkdays }
