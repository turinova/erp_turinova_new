/**
 * L1c finite-capacity gyártási javaslat (gép + szabásnap + egy kész-nap).
 * Soha nem aznapi; short → manual (+ same-day spill auto); > max_job_fm → csak auto.
 * Csúszó automata nem tiltott, csak hátrébb sorolva azonos napon.
 * Kész: computeReadyEtaYmd (lépcső + csúszás + távoli nap tartalék). Stuck/él-sor NEM tolja.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import { addDaysYmd, budapestTodayYmd } from '@/lib/home/date'
import { isWorkdayYmd, loadWorkCalendar } from '@/lib/orders/late-cutoff'
import {
  computeReadyEtaYmd,
  readyOffsetWorkdays as readyOffsetWorkdaysFm
} from '@/lib/quotes/production-eta'
import {
  loadMachineSlips,
  slipHints,
  slipsRecord
} from '@/lib/quotes/production-machine-slip'

export {
  addWorkdaysYmd,
  readyOffsetWorkdays
} from '@/lib/quotes/production-eta'

export const SUGGEST_HORIZON_DAYS = 90

/** Ügyfél ETA kapu: ready_at ≤ ígért nap (≥ ennyi %). Csak L1b utáni rendelések. */
export const READY_ETA_CUSTOMER_HIT_TARGET = 0.8

export type ProductionMachineType = 'manual' | 'auto'

export type SuggestMachine = {
  id: string
  name: string
  usage_limit_per_day: number
  machine_type: ProductionMachineType
  priority: number
  max_job_fm: number | null
}

export type ProductionSuggestion = {
  machineId: string
  machineName: string
  productionDate: string
  /** Egy kész-nap (L1b+) */
  readyEta: string
  readyEtaFrom: string
  /** @deprecated L1b-ben = readyEtaFrom */
  readyEtaTo: string
  cuttingFm: number
  edgeFm: number
  hasEdge: boolean
  /** Méretlépcső offset (slip nélkül) */
  readyOffsetWorkdays: number
  /** Gépenkénti csúszás a javasolt gépen */
  machineSlipWorkdays: number
  /** machineId → slip (dialógus / kézi gépváltás) */
  machineSlips: Record<string, number>
  /** machineId → típus (dialógus kész-újraszámolás) */
  machineTypes: Record<string, ProductionMachineType>
  /** Javaslat napja (Budapest) — távoli szabásnap tartalékhoz */
  todayYmd: string
  /** hr_work_calendar bejegyzések a horizonton (dialógus ünnep-kezelés) */
  calendarEntries: Array<[string, string]>
  /** UI: gépek ahol slip > 0 */
  slipHints: Array<{ machineName: string; slipWorkdays: number }>
  /** 0–100+ after placing this job */
  dayUtilizationPct: number
  dayLoadFm: number
  dayLimitFm: number
  reason: string
}

function parseMachineType(raw: unknown): ProductionMachineType {
  return raw === 'manual' ? 'manual' : 'auto'
}

export function nextWorkdayAfter(
  ymd: string,
  calendar: Map<string, string>
): string {
  let d = addDaysYmd(ymd, 1)
  for (let i = 0; i < 60; i++) {
    if (isWorkdayYmd(d, calendar)) return d
    d = addDaysYmd(d, 1)
  }
  return d
}

/** Pure packer — unit-testable. */
export function pickProductionSlot(input: {
  cuttingFm: number
  machines: SuggestMachine[]
  /** date → machineId → already booked fm (excluding current quote) */
  loadByDay: Map<string, Map<string, number>>
  startDay: string
  calendar: Map<string, string>
  /** machineId → slip munkanap (automata csúszás) */
  slipByMachineId?: Record<string, number>
  horizonDays?: number
}): { machine: SuggestMachine; day: string; loadAfter: number } | null {
  const { cuttingFm, machines, loadByDay, startDay, calendar } = input
  const slips = input.slipByMachineId ?? {}
  const horizon = input.horizonDays ?? SUGGEST_HORIZON_DAYS
  if (!(cuttingFm > 0) || machines.length === 0) return null

  const manuals = machines
    .filter((m) => m.machine_type === 'manual')
    .sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name))
  // Csúszó automata hátrébb azonos napon — nem tiltjuk (a kész-nap már tartalmazza).
  const autos = machines
    .filter((m) => m.machine_type === 'auto')
    .sort(
      (a, b) =>
        (slips[a.id] ?? 0) - (slips[b.id] ?? 0) ||
        a.priority - b.priority ||
        a.name.localeCompare(b.name)
    )

  // Kézi gép csak kitöltött max_job_fm-mel kap munkát.
  const eligibleManuals = manuals.filter(
    (m) => m.max_job_fm != null && cuttingFm <= Number(m.max_job_fm)
  )

  const maxLimit = Math.max(0, ...machines.map((m) => m.usage_limit_per_day))
  const oversized = cuttingFm > maxLimit && maxLimit > 0

  let day = startDay
  for (let i = 0; i < horizon; i++) {
    if (!isWorkdayYmd(day, calendar)) {
      day = addDaysYmd(day, 1)
      continue
    }

    const dayLoad = loadByDay.get(day) ?? new Map<string, number>()

    if (oversized) {
      // Első nap, ahol a preferált auto terhelése < 50% — azon a napon szabad túllépni.
      for (const m of autos.length > 0 ? autos : machines) {
        const load = dayLoad.get(m.id) ?? 0
        if (load < m.usage_limit_per_day * 0.5) {
          return { machine: m, day, loadAfter: load + cuttingFm }
        }
      }
      day = addDaysYmd(day, 1)
      continue
    }

    const candidates: SuggestMachine[] =
      eligibleManuals.length > 0
        ? [...eligibleManuals, ...autos]
        : autos.length > 0
          ? autos
          : machines

    for (const m of candidates) {
      const load = dayLoad.get(m.id) ?? 0
      const remaining = m.usage_limit_per_day - load
      if (remaining >= cuttingFm) {
        return { machine: m, day, loadAfter: load + cuttingFm }
      }
    }

    day = addDaysYmd(day, 1)
  }

  return null
}

export async function loadQuoteCuttingAndEdgeFm(
  supabase: SupabaseClient,
  quoteId: string
): Promise<{ cuttingFm: number; edgeFm: number }> {
  const { data: lines } = await supabase
    .from('quote_material_lines')
    .select('cutting_length_m, edge_length_m')
    .eq('quote_id', quoteId)

  let cutting = 0
  let edge = 0
  for (const row of lines ?? []) {
    cutting += Number(row.cutting_length_m) || 0
    edge += Number(row.edge_length_m) || 0
  }
  if (cutting > 0 || edge > 0 || (lines && lines.length > 0)) {
    return {
      cuttingFm: Math.round(cutting * 1000) / 1000,
      edgeFm: Math.round(edge * 1000) / 1000
    }
  }

  // Legacy / hiányzó lines → pricing snapshot (él itt gyakran nincs; 0 = nincs él)
  const { data: pricing } = await supabase
    .from('quote_materials_pricing')
    .select('cutting_length_m')
    .eq('quote_id', quoteId)

  for (const row of pricing ?? []) {
    cutting += Number(row.cutting_length_m) || 0
  }
  return {
    cuttingFm: Math.round(cutting * 1000) / 1000,
    edgeFm: 0
  }
}

function reasonFor(
  machine: SuggestMachine,
  cuttingFm: number,
  spilledFromManual: boolean
): string {
  if (machine.machine_type === 'manual') {
    return `Rövid szabás (${cuttingFm.toFixed(1)} fm) → ${machine.name}`
  }
  if (spilledFromManual) {
    return `Rövid szabás, kézi gép tele → ${machine.name}`
  }
  return `Kapacitás szerint: ${machine.name}`
}

export async function computeProductionSuggestion(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string
): Promise<ProductionSuggestion | null> {
  const today = budapestTodayYmd()
  const horizonEnd = addDaysYmd(today, SUGGEST_HORIZON_DAYS + 14)
  const calendar = await loadWorkCalendar(supabase, tenantId, today, horizonEnd)
  const startDay = nextWorkdayAfter(today, calendar)

  const { data: machineRows, error: machineError } = await supabase
    .from('production_machines')
    .select(
      'id, name, usage_limit_per_day, machine_type, priority, max_job_fm'
    )
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)

  if (machineError || !machineRows?.length) return null

  const machines: SuggestMachine[] = machineRows.map((row) => ({
    id: row.id as string,
    name: String(row.name),
    usage_limit_per_day: Number(row.usage_limit_per_day) || 0,
    machine_type: parseMachineType(row.machine_type),
    priority: Number(row.priority) || 100,
    max_job_fm:
      row.max_job_fm == null || row.max_job_fm === ''
        ? null
        : Number(row.max_job_fm)
  })).filter((m) => m.usage_limit_per_day > 0)

  if (machines.length === 0) return null

  const { cuttingFm, edgeFm } = await loadQuoteCuttingAndEdgeFm(
    supabase,
    quoteId
  )
  if (!(cuttingFm > 0)) return null
  const hasEdge = edgeFm > 0

  const machineIds = machines.map((m) => m.id)
  // Csak jövőbeli foglalás — lejárt in_production (él/admin) NEM megy a fűrész kapacitásba.
  const { data: booked } = await supabase
    .from('quotes')
    .select('id, production_machine_id, production_date')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .in('status', ['ordered', 'in_production'])
    .in('production_machine_id', machineIds)
    .not('production_date', 'is', null)
    .gte('production_date', startDay)
    .lte('production_date', horizonEnd)

  // Fm per booked quote (batch)
  const bookedIds = (booked ?? [])
    .map((r) => r.id as string)
    .filter((id) => id !== quoteId)
  const fmByQuote = new Map<string, number>()
  if (bookedIds.length > 0) {
    const { data: lineRows } = await supabase
      .from('quote_material_lines')
      .select('quote_id, cutting_length_m')
      .in('quote_id', bookedIds)
    for (const row of lineRows ?? []) {
      const qid = row.quote_id as string
      fmByQuote.set(
        qid,
        (fmByQuote.get(qid) ?? 0) + (Number(row.cutting_length_m) || 0)
      )
    }
    const missing = bookedIds.filter((id) => !fmByQuote.has(id))
    if (missing.length > 0) {
      const { data: priceRows } = await supabase
        .from('quote_materials_pricing')
        .select('quote_id, cutting_length_m')
        .in('quote_id', missing)
      for (const row of priceRows ?? []) {
        const qid = row.quote_id as string
        fmByQuote.set(
          qid,
          (fmByQuote.get(qid) ?? 0) + (Number(row.cutting_length_m) || 0)
        )
      }
    }
  }

  const loadByDay = new Map<string, Map<string, number>>()
  for (const row of booked ?? []) {
    const qid = row.id as string
    if (qid === quoteId) continue
    const mid = row.production_machine_id as string | null
    const day = String(row.production_date ?? '').slice(0, 10)
    if (!mid || !day) continue
    const fm = fmByQuote.get(qid) ?? 0
    if (!(fm > 0)) continue
    if (!loadByDay.has(day)) loadByDay.set(day, new Map())
    const m = loadByDay.get(day)!
    m.set(mid, (m.get(mid) ?? 0) + fm)
  }

  const slipMap = await loadMachineSlips(
    supabase,
    tenantId,
    machines.map((m) => ({
      id: m.id,
      name: m.name,
      machine_type: m.machine_type
    }))
  )
  const slipByMachineId = slipsRecord(slipMap)

  const slot = pickProductionSlot({
    cuttingFm,
    machines,
    loadByDay,
    startDay,
    calendar,
    slipByMachineId
  })
  if (!slot) return null

  const readyOffset = readyOffsetWorkdaysFm(cuttingFm, hasEdge)
  const machineSlip =
    slot.machine.machine_type === 'auto'
      ? (slipByMachineId[slot.machine.id] ?? 0)
      : 0
  const readyEta = computeReadyEtaYmd({
    productionDate: slot.day,
    fm: cuttingFm,
    hasEdge,
    machineType: slot.machine.machine_type,
    slipWorkdays: machineSlip,
    todayYmd: today,
    calendar
  })

  const spilledFromManual =
    slot.machine.machine_type === 'auto' &&
    cuttingFm <=
      Math.max(
        0,
        ...machines
          .filter((m) => m.machine_type === 'manual')
          .map((m) => Number(m.max_job_fm ?? 0))
      )

  const util =
    slot.machine.usage_limit_per_day > 0
      ? Math.round((slot.loadAfter / slot.machine.usage_limit_per_day) * 100)
      : 0

  return {
    machineId: slot.machine.id,
    machineName: slot.machine.name,
    productionDate: slot.day,
    readyEta,
    readyEtaFrom: readyEta,
    readyEtaTo: readyEta,
    cuttingFm,
    edgeFm,
    hasEdge,
    readyOffsetWorkdays: readyOffset,
    machineSlipWorkdays: machineSlip,
    machineSlips: slipByMachineId,
    machineTypes: Object.fromEntries(
      machines.map((m) => [m.id, m.machine_type])
    ),
    todayYmd: today,
    calendarEntries: [...calendar.entries()],
    slipHints: slipHints(slipMap),
    dayUtilizationPct: util,
    dayLoadFm: Math.round(slot.loadAfter * 10) / 10,
    dayLimitFm: slot.machine.usage_limit_per_day,
    reason: reasonFor(slot.machine, cuttingFm, spilledFromManual)
  }
}
