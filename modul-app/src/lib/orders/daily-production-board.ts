import type { SupabaseClient } from '@supabase/supabase-js'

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

const OPEN_STATUSES = ['ordered', 'in_production'] as const

export type BoardMachine = {
  id: string
  name: string
  limitM: number
  machineType: 'manual' | 'auto'
}

export type BoardJob = {
  id: string
  title: string
  customerName: string
  cuttingM: number
  edgeM: number
  overdue: boolean
  productionMachineId: string | null
}

export type BoardColumn = {
  machineId: string | null
  machineName: string
  machineType: 'manual' | 'auto' | null
  limitM: number
  cuttingM: number
  edgeM: number
  pct: number
  jobs: BoardJob[]
}

export type DayBoardData = {
  view: 'day'
  dateYmd: string
  todayYmd: string
  /** Összes nyitott ígéret-késés a műhelyben (lista). */
  overdueCount: number
  /** A kiválasztott nap boardján látható késő munkák. */
  boardOverdueCount: number
  totalCuttingM: number
  totalLimitM: number
  totalPct: number
  columns: BoardColumn[]
}

export type WeekCell = {
  dateYmd: string
  cuttingM: number
  edgeM: number
  orderCount: number
  pct: number
  closed: boolean
}

export type WeekRow = {
  machineId: string
  machineName: string
  machineType: 'manual' | 'auto'
  limitM: number
  cells: WeekCell[]
}

export type WeekBoardData = {
  view: 'week'
  mondayYmd: string
  fridayYmd: string
  todayYmd: string
  days: { ymd: string; label: string; closed: boolean }[]
  overdueCount: number
  rows: WeekRow[]
}

export type ProductionBoardData = DayBoardData | WeekBoardData

function round1(n: number) {
  return Math.round(n * 10) / 10
}

function formatDayLabel(ymd: string): string {
  const labels = ['H', 'K', 'Sze', 'Cs', 'P']
  const [y, m, d] = ymd.split('-').map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay()
  // Mon=1 … Fri=5
  if (dow >= 1 && dow <= 5) return labels[dow - 1]!
  return ymd.slice(5)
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
    console.error('dailyProductionBoard meters', error.message)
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

async function loadMachines(
  supabase: SupabaseClient,
  tenantId: string
): Promise<BoardMachine[]> {
  const { data, error } = await supabase
    .from('production_machines')
    .select('id, name, usage_limit_per_day, machine_type')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)
    .order('priority', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    console.error('dailyProductionBoard machines', error.message)
    throw new Error('Nem sikerült betölteni a gyártógépeket.')
  }

  return (data ?? []).map((m) => ({
    id: m.id as string,
    name: String(m.name),
    limitM: Number(m.usage_limit_per_day) || 0,
    machineType: m.machine_type === 'manual' ? 'manual' : 'auto'
  }))
}

type QuoteRow = {
  id: string
  project_name: string | null
  production_date: string | null
  production_machine_id: string | null
  planned_ready_date: string | null
  status: string
  customers:
    | { name: string }
    | { name: string }[]
    | null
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
 * Napi gyártás board adat.
 * view=day → géposzlop + kártyák; view=week → gép×H–P kapacitás rács.
 */
export async function getProductionBoard(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    view: 'day' | 'week'
    /** Nap nézet dátuma, vagy a hét bármely napja (hétfőre normalizáljuk). */
    dateYmd?: string
  }
): Promise<ProductionBoardData> {
  const todayYmd = budapestTodayYmd()
  const dateYmd = (input.dateYmd?.trim() || todayYmd).slice(0, 10)

  if (input.view === 'week') {
    return getWeekBoard(supabase, tenantId, dateYmd, todayYmd)
  }
  return getDayBoard(supabase, tenantId, dateYmd, todayYmd)
}

async function countOverdueInProduction(
  supabase: SupabaseClient,
  tenantId: string,
  todayYmd: string
): Promise<number> {
  const windowStart = addDaysYmd(todayYmd, -BACKLOG_MAX_AGE_DAYS)
  const { data, error } = await supabase
    .from('quotes')
    .select('id, production_date, planned_ready_date')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .is('archived_at', null)
    .not('order_number', 'is', null)
    .eq('status', 'in_production')
    .not('production_date', 'is', null)
    .gte('production_date', windowStart)

  if (error) {
    console.error('dailyProductionBoard overdue', error.message)
    return 0
  }

  const rows = (data ?? []) as {
    id: string
    production_date: string | null
    planned_ready_date: string | null
  }[]
  if (rows.length === 0) return 0

  const calendar = await loadWorkCalendar(
    supabase,
    tenantId,
    windowStart,
    addDaysYmd(todayYmd, 1)
  )
  const meters = await sumMetersByQuote(
    supabase,
    rows.map((r) => r.id)
  )

  return rows.filter((q) => {
    const m = meters.get(q.id) ?? { cutting: 0, edge: 0 }
    const promised = effectivePromisedReadyYmd({
      productionDate: q.production_date,
      plannedReadyDate: q.planned_ready_date,
      fm: m.cutting,
      hasEdge: m.edge > 0,
      calendar
    })
    return isPromiseOverdue(promised, todayYmd)
  }).length
}

async function getDayBoard(
  supabase: SupabaseClient,
  tenantId: string,
  dateYmd: string,
  todayYmd: string
): Promise<DayBoardData> {
  const [machines, quotesRes, overdueCount] = await Promise.all([
    loadMachines(supabase, tenantId),
    supabase
      .from('quotes')
      .select(
        'id, project_name, production_date, production_machine_id, planned_ready_date, status, customers ( name )'
      )
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .is('archived_at', null)
      .not('order_number', 'is', null)
      .in('status', [...OPEN_STATUSES])
      .eq('production_date', dateYmd),
    countOverdueInProduction(supabase, tenantId, todayYmd)
  ])

  if (quotesRes.error) {
    console.error('dailyProductionBoard day quotes', quotesRes.error.message)
    throw new Error('Nem sikerült betölteni a napi gyártást.')
  }

  const quotes = (quotesRes.data ?? []) as QuoteRow[]
  const meters = await sumMetersByQuote(
    supabase,
    quotes.map((q) => q.id)
  )

  const calendar = await loadWorkCalendar(
    supabase,
    tenantId,
    addDaysYmd(todayYmd, -BACKLOG_MAX_AGE_DAYS),
    addDaysYmd(todayYmd, 14)
  )

  const jobs: BoardJob[] = quotes.map((q) => {
    const m = meters.get(q.id) ?? { cutting: 0, edge: 0 }
    const promised = effectivePromisedReadyYmd({
      productionDate: q.production_date,
      plannedReadyDate: q.planned_ready_date,
      fm: m.cutting,
      hasEdge: m.edge > 0,
      calendar
    })
    return {
      id: q.id,
      title: titleOf(q),
      customerName: customerNameOf(q),
      cuttingM: round1(m.cutting),
      edgeM: round1(m.edge),
      overdue: isPromiseOverdue(promised, todayYmd),
      productionMachineId: q.production_machine_id
    }
  })

  jobs.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
    return b.cuttingM - a.cuttingM || a.title.localeCompare(b.title, 'hu')
  })

  const byMachine = new Map<string | null, BoardJob[]>()
  for (const job of jobs) {
    const key = job.productionMachineId
    const list = byMachine.get(key) ?? []
    list.push(job)
    byMachine.set(key, list)
  }

  const columns: BoardColumn[] = machines.map((m) => {
    const colJobs = byMachine.get(m.id) ?? []
    const cuttingM = round1(colJobs.reduce((s, j) => s + j.cuttingM, 0))
    const edgeM = round1(colJobs.reduce((s, j) => s + j.edgeM, 0))
    const pct =
      m.limitM > 0 ? Math.round((cuttingM / m.limitM) * 1000) / 10 : 0
    return {
      machineId: m.id,
      machineName: m.name,
      machineType: m.machineType,
      limitM: m.limitM,
      cuttingM,
      edgeM,
      pct,
      jobs: colJobs
    }
  })

  const unassigned = byMachine.get(null) ?? []
  if (unassigned.length > 0) {
    const cuttingM = round1(unassigned.reduce((s, j) => s + j.cuttingM, 0))
    const edgeM = round1(unassigned.reduce((s, j) => s + j.edgeM, 0))
    columns.push({
      machineId: null,
      machineName: 'Nincs gép',
      machineType: null,
      limitM: 0,
      cuttingM,
      edgeM,
      pct: 0,
      jobs: unassigned
    })
  }

  const totalCuttingM = round1(columns.reduce((s, c) => s + c.cuttingM, 0))
  const totalLimitM = round1(
    machines.reduce((s, m) => s + m.limitM, 0)
  )
  const totalPct =
    totalLimitM > 0
      ? Math.round((totalCuttingM / totalLimitM) * 1000) / 10
      : 0
  const boardOverdueCount = jobs.filter((j) => j.overdue).length

  return {
    view: 'day',
    dateYmd,
    todayYmd,
    overdueCount,
    boardOverdueCount,
    totalCuttingM,
    totalLimitM,
    totalPct,
    columns
  }
}

async function getWeekBoard(
  supabase: SupabaseClient,
  tenantId: string,
  anchorYmd: string,
  todayYmd: string
): Promise<WeekBoardData> {
  const mondayYmd = mondayOfWeek(anchorYmd)
  const fridayYmd = fridayOfWeek(mondayYmd)
  const dayYmds = [0, 1, 2, 3, 4].map((i) => addDaysYmd(mondayYmd, i))

  const [machines, quotesRes, overdueCount, calendar] = await Promise.all([
    loadMachines(supabase, tenantId),
    supabase
      .from('quotes')
      .select(
        'id, production_date, production_machine_id, planned_ready_date, status'
      )
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .is('archived_at', null)
      .not('order_number', 'is', null)
      .in('status', [...OPEN_STATUSES])
      .gte('production_date', mondayYmd)
      .lte('production_date', fridayYmd),
    countOverdueInProduction(supabase, tenantId, todayYmd),
    loadWorkCalendar(
      supabase,
      tenantId,
      mondayYmd,
      addDaysYmd(fridayYmd, 1)
    )
  ])

  if (quotesRes.error) {
    console.error('dailyProductionBoard week quotes', quotesRes.error.message)
    throw new Error('Nem sikerült betölteni a heti gyártást.')
  }

  const quotes = (quotesRes.data ?? []) as {
    id: string
    production_date: string | null
    production_machine_id: string | null
    planned_ready_date: string | null
    status: string
  }[]

  const meters = await sumMetersByQuote(
    supabase,
    quotes.map((q) => q.id)
  )

  const days = dayYmds.map((ymd) => ({
    ymd,
    label: formatDayLabel(ymd),
    closed: !isWorkdayYmd(ymd, calendar)
  }))

  type Agg = { cutting: number; edge: number; count: number }
  const cellMap = new Map<string, Agg>()

  for (const q of quotes) {
    const ymd = q.production_date?.slice(0, 10)
    const machineId = q.production_machine_id
    if (!ymd || !machineId) continue
    const key = `${machineId}|${ymd}`
    const m = meters.get(q.id) ?? { cutting: 0, edge: 0 }
    const prev = cellMap.get(key) ?? { cutting: 0, edge: 0, count: 0 }
    prev.cutting += m.cutting
    prev.edge += m.edge
    prev.count += 1
    cellMap.set(key, prev)
  }

  const rows: WeekRow[] = machines.map((machine) => ({
    machineId: machine.id,
    machineName: machine.name,
    machineType: machine.machineType,
    limitM: machine.limitM,
    cells: dayYmds.map((ymd) => {
      const closed = !isWorkdayYmd(ymd, calendar)
      const agg = cellMap.get(`${machine.id}|${ymd}`)
      const cuttingM = round1(agg?.cutting ?? 0)
      const edgeM = round1(agg?.edge ?? 0)
      const orderCount = agg?.count ?? 0
      const pct =
        !closed && machine.limitM > 0
          ? Math.round((cuttingM / machine.limitM) * 1000) / 10
          : 0
      return {
        dateYmd: ymd,
        cuttingM,
        edgeM,
        orderCount,
        pct,
        closed
      }
    })
  }))

  return {
    view: 'week',
    mondayYmd,
    fridayYmd,
    todayYmd,
    days,
    overdueCount,
    rows
  }
}
