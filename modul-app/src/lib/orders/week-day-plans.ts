import type { SupabaseClient } from '@supabase/supabase-js'

import {
  isJobOpen,
  type DayPlan,
  type GyartasJob,
  type GyartasJobStatus,
  type LatePoolItem,
  type MachineDay
} from '@/components/gyartas/gyartas-view'
import {
  BACKLOG_MAX_AGE_DAYS,
  addDaysYmd,
  budapestTodayYmd,
  fridayOfWeek,
  mondayOfWeek
} from '@/lib/home/date'
import { isWorkdayYmd, loadWorkCalendar } from '@/lib/orders/late-cutoff'
import {
  effectivePromisedReadyYmd,
  isPromiseOverdue
} from '@/lib/quotes/production-eta'

/** Board: beosztott nap látszódjon kész/átadott után is. Nem: draft, cancelled. */
const BOARD_STATUSES = [
  'ordered',
  'in_production',
  'ready',
  'finished'
] as const satisfies readonly GyartasJobStatus[]

const OPEN_STATUSES = ['ordered', 'in_production'] as const

export type WeekDayPlansResult = {
  week: DayPlan[]
  todayYmd: string
  mondayYmd: string
  fridayYmd: string
  /** Összes nyitott ígéret-késés (globális pool). */
  overdueCount: number
  /** A kiválasztott nap boardján lévő késők. */
  boardOverdueCount: number
  selectedDate: string
  /** Behúzandó késők — nem csak a hét napjain. */
  latePool: LatePoolItem[]
}

function round1(n: number) {
  return Math.round(n * 10) / 10
}

async function sumMetersByQuote(
  supabase: SupabaseClient,
  quoteIds: string[]
): Promise<Map<string, { cutting: number; edge: number }>> {
  const map = new Map<string, { cutting: number; edge: number }>()
  if (quoteIds.length === 0) return map

  const { data, error } = await supabase
    .from('quote_material_lines')
    .select('quote_id, cutting_length_m, edge_length_m')
    .in('quote_id', quoteIds)

  if (error) {
    console.error('weekDayPlans meters', error.message)
    return map
  }

  for (const row of data ?? []) {
    const id = row.quote_id as string
    const prev = map.get(id) ?? { cutting: 0, edge: 0 }
    prev.cutting += Number(row.cutting_length_m) || 0
    prev.edge += Number(row.edge_length_m) || 0
    map.set(id, prev)
  }
  return map
}

type MachineRow = { id: string; name: string; capacityM: number }

async function loadMachines(
  supabase: SupabaseClient,
  tenantId: string
): Promise<MachineRow[]> {
  const { data, error } = await supabase
    .from('production_machines')
    .select('id, name, usage_limit_per_day')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)
    .order('priority', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    console.error('weekDayPlans machines', error.message)
    throw new Error('Nem sikerült betölteni a gyártógépeket.')
  }

  return (data ?? []).map((m) => ({
    id: m.id as string,
    name: String(m.name),
    capacityM: Number(m.usage_limit_per_day) || 0
  }))
}

type QuoteRow = {
  id: string
  project_name: string | null
  production_date: string | null
  production_machine_id: string | null
  planned_ready_date: string | null
  status: string
  barcode?: string | null
  customers: { name: string } | { name: string }[] | null
}

function asBoardStatus(raw: string): GyartasJobStatus | null {
  if (
    raw === 'ordered' ||
    raw === 'in_production' ||
    raw === 'ready' ||
    raw === 'finished'
  ) {
    return raw
  }
  return null
}

function asOpenStatus(
  raw: string
): Extract<GyartasJobStatus, 'ordered' | 'in_production'> | null {
  if (raw === 'ordered' || raw === 'in_production') return raw
  return null
}

function customerNameOf(row: QuoteRow): string {
  const c = row.customers
  const one = Array.isArray(c) ? c[0] : c
  return one?.name?.trim() || '—'
}

function titleOf(row: QuoteRow): string {
  const project = row.project_name?.trim()
  if (project) return project
  return customerNameOf(row)
}

/**
 * Nyitott késők a teljes backlog ablakban (nem csak a H–P hét).
 */
async function loadLatePool(
  supabase: SupabaseClient,
  tenantId: string,
  todayYmd: string,
  machines: MachineRow[],
  calendar: Map<string, string>
): Promise<LatePoolItem[]> {
  const windowStart = addDaysYmd(todayYmd, -BACKLOG_MAX_AGE_DAYS)
  const { data, error } = await supabase
    .from('quotes')
    .select(
      'id, project_name, production_date, production_machine_id, planned_ready_date, status, customers ( name )'
    )
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .is('archived_at', null)
    .not('order_number', 'is', null)
    .in('status', [...OPEN_STATUSES])
    .or(
      `production_date.gte.${windowStart},production_date.is.null`
    )

  if (error) {
    console.error('weekDayPlans latePool', error.message)
    return []
  }

  const rows = (data ?? []) as QuoteRow[]
  if (rows.length === 0) return []

  const metersMap = await sumMetersByQuote(
    supabase,
    rows.map((r) => r.id)
  )
  const machineName = new Map(machines.map((m) => [m.id, m.name]))

  const pool: LatePoolItem[] = []
  for (const q of rows) {
    const status = asOpenStatus(q.status)
    if (!status) continue
    const m = metersMap.get(q.id) ?? { cutting: 0, edge: 0 }
    const promised = effectivePromisedReadyYmd({
      productionDate: q.production_date,
      plannedReadyDate: q.planned_ready_date,
      fm: m.cutting,
      hasEdge: m.edge > 0,
      calendar
    })
    if (!isPromiseOverdue(promised, todayYmd)) continue
    const machineId = q.production_machine_id
    pool.push({
      id: q.id,
      title: titleOf(q),
      customer: customerNameOf(q),
      cutM: round1(m.cutting),
      edgeM: round1(m.edge),
      status,
      productionDate: q.production_date?.slice(0, 10) ?? null,
      machineId,
      machineName: machineId ? (machineName.get(machineId) ?? null) : null,
      promisedYmd: promised
    })
  }

  pool.sort((a, b) => {
    const ap = a.promisedYmd ?? ''
    const bp = b.promisedYmd ?? ''
    if (ap !== bp) return ap.localeCompare(bp)
    return b.cutM - a.cutM || a.title.localeCompare(b.title, 'hu')
  })

  return pool
}

/**
 * H–P napok, minden napban azonos gépsorrend.
 * selectedDate: ha hétvégére esik, a hétfőre esik vissza a napnézethez.
 */
export async function getWeekDayPlans(
  supabase: SupabaseClient,
  tenantId: string,
  input: { dateYmd?: string }
): Promise<WeekDayPlansResult> {
  const todayYmd = budapestTodayYmd()
  const rawDate = (input.dateYmd?.trim() || todayYmd).slice(0, 10)
  const mondayYmd = mondayOfWeek(rawDate)
  const fridayYmd = fridayOfWeek(mondayYmd)
  const dayYmds = [0, 1, 2, 3, 4].map((i) => addDaysYmd(mondayYmd, i))

  // Nap nézet: ha a választott nap nincs H–P-ben, a hétfő
  const selectedDate = dayYmds.includes(rawDate) ? rawDate : mondayYmd

  const [machines, calendar] = await Promise.all([
    loadMachines(supabase, tenantId),
    loadWorkCalendar(
      supabase,
      tenantId,
      addDaysYmd(todayYmd, -BACKLOG_MAX_AGE_DAYS),
      addDaysYmd(fridayYmd, 1)
    )
  ])

  const [quotesRes, latePool] = await Promise.all([
    supabase
      .from('quotes')
      .select(
        'id, project_name, production_date, production_machine_id, planned_ready_date, status, barcode, customers ( name )'
      )
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .not('order_number', 'is', null)
      .in('status', [...BOARD_STATUSES])
      .gte('production_date', mondayYmd)
      .lte('production_date', fridayYmd),
    loadLatePool(supabase, tenantId, todayYmd, machines, calendar)
  ])

  if (quotesRes.error) {
    console.error('weekDayPlans quotes', quotesRes.error.message)
    throw new Error('Nem sikerült betölteni a heti gyártást.')
  }

  const quotes = (quotesRes.data ?? []) as QuoteRow[]
  const metersMap = await sumMetersByQuote(
    supabase,
    quotes.map((q) => q.id)
  )

  const jobsByDayMachine = new Map<string, GyartasJob[]>()

  for (const q of quotes) {
    const ymd = q.production_date?.slice(0, 10)
    const machineId = q.production_machine_id
    const status = asBoardStatus(q.status)
    if (!ymd || !machineId || !status) continue
    const m = metersMap.get(q.id) ?? { cutting: 0, edge: 0 }
    const open = isJobOpen(status)
    let overdue = false
    if (open) {
      const promised = effectivePromisedReadyYmd({
        productionDate: q.production_date,
        plannedReadyDate: q.planned_ready_date,
        fm: m.cutting,
        hasEdge: m.edge > 0,
        calendar
      })
      overdue = isPromiseOverdue(promised, todayYmd)
    }
    const job: GyartasJob = {
      id: q.id,
      title: titleOf(q),
      customer: customerNameOf(q),
      cutM: round1(m.cutting),
      edgeM: round1(m.edge),
      status,
      overdue,
      missingIssue:
        status === 'in_production' && !(q.barcode || '').trim()
    }
    const key = `${ymd}|${machineId}`
    const list = jobsByDayMachine.get(key) ?? []
    list.push(job)
    jobsByDayMachine.set(key, list)
  }

  for (const list of jobsByDayMachine.values()) {
    list.sort((a, b) => {
      const aOpen = isJobOpen(a.status)
      const bOpen = isJobOpen(b.status)
      if (aOpen !== bOpen) return aOpen ? -1 : 1
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
      return b.cutM - a.cutM || a.title.localeCompare(b.title, 'hu')
    })
  }

  const week: DayPlan[] = dayYmds.map((date) => {
    const closed = !isWorkdayYmd(date, calendar)
    const dayMachines: MachineDay[] = machines.map((machine) => ({
      machineId: machine.id,
      name: machine.name,
      capacityM: machine.capacityM,
      jobs: jobsByDayMachine.get(`${date}|${machine.id}`) ?? []
    }))
    return { date, machines: dayMachines, closed }
  })

  const selectedDay = week.find((d) => d.date === selectedDate) ?? week[0]!
  const boardOverdueCount = selectedDay.machines.reduce(
    (n, m) =>
      n + m.jobs.filter((j) => j.overdue && isJobOpen(j.status)).length,
    0
  )

  return {
    week,
    todayYmd,
    mondayYmd,
    fridayYmd,
    overdueCount: latePool.length,
    boardOverdueCount,
    selectedDate,
    latePool
  }
}
