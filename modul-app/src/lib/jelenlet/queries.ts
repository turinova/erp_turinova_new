import type { SupabaseClient } from '@supabase/supabase-js'

import {
  budapestTodayYmd,
  computePaidMinutes,
  daysInMonth,
  effectiveLunch,
  isExpectedAttendanceDay,
  normalizeTime
} from '@/lib/jelenlet/hours'
import {
  normalizeEmployeeTypeSortOrder,
  sortEmployeesByTypeThenName
} from '@/lib/jelenlet/employee-type-groups'
import type {
  AbsenceType,
  WorkCalendarDayType
} from '@/lib/jelenlet/types'

export type HrEmployeeRow = {
  id: string
  name: string
  code: string
  employeeTypeId: string
  employeeTypeName: string
  /** hr_employee_types.sort_order — naptár csoportosítás. */
  employeeTypeSortOrder: number
  active: boolean
  shiftStart: string | null
  shiftEnd: string | null
  lunchStart: string | null
  lunchEnd: string | null
  worksOnSaturday: boolean
  overtimeEnabled: boolean
  overtimeGraceMinutes: number
  overtimeDailyCapMinutes: number
  pinCode: string | null
  rfidCardId: string | null
  notes: string | null
  /** Kilépett dolgozó — listában csak az „Archivált” szűrőn. */
  archivedAt: string | null
  /** Csak `getEmployee` tölti (űrlap + ív). */
  overtimeDetails?: EmployeeOvertimeDetails
}

export type OvertimeRoundingMode = 'floor' | 'nearest' | 'ceil'

export type EmployeeOvertimeDetails = {
  roundingMinutes: number
  roundingMode: OvertimeRoundingMode
  earlyEnabled: boolean
  earlyTriggerTime: string | null
  earlyPayUntilTime: string | null
  earlyMaxMinutes: number
  earlyGraceMinutes: number
}

function numOr(value: unknown, fallback: number): number {
  const n = Number(value)
  return value === null || value === undefined || !Number.isFinite(n) ? fallback : n
}

function roundingModeOf(value: unknown): OvertimeRoundingMode {
  return value === 'nearest' || value === 'ceil' ? value : 'floor'
}

export type EmployeeListItem = HrEmployeeRow & {
  emptyDays: number
  incompleteDays: number
}

function mapEmployee(row: Record<string, unknown>): HrEmployeeRow {
  const typeJoin = row.hr_employee_types as
    | { name?: string; sort_order?: number }
    | { name?: string; sort_order?: number }[]
    | null
  const typeOne = Array.isArray(typeJoin) ? typeJoin[0] : typeJoin
  const typeName = typeOne?.name
  const typeSort = typeOne?.sort_order

  return {
    id: row.id as string,
    name: row.name as string,
    code: (row.code as string) ?? '',
    employeeTypeId: (row.employee_type_id as string) ?? '',
    employeeTypeName: typeName ?? '—',
    employeeTypeSortOrder: row.employee_type_id
      ? normalizeEmployeeTypeSortOrder(typeSort)
      : 9999,
    active: Boolean(row.active),
    shiftStart: normalizeTime(row.shift_start as string | null),
    shiftEnd: normalizeTime(row.shift_end as string | null),
    lunchStart: normalizeTime(row.lunch_start as string | null),
    lunchEnd: normalizeTime(row.lunch_end as string | null),
    worksOnSaturday: Boolean(row.works_on_saturday),
    overtimeEnabled: Boolean(row.overtime_enabled),
    overtimeGraceMinutes: numOr(row.overtime_grace_minutes, 15),
    overtimeDailyCapMinutes: numOr(row.overtime_daily_cap_minutes, 180),
    pinCode: (row.pin_code as string | null) || null,
    rfidCardId: (row.rfid_card_id as string | null) || null,
    notes: (row.notes as string | null) ?? null,
    archivedAt: (row.archived_at as string | null) ?? null
  }
}

const EMPLOYEE_SELECT =
  'id, name, code, employee_type_id, active, shift_start, shift_end, lunch_start, lunch_end, works_on_saturday, overtime_enabled, overtime_grace_minutes, overtime_daily_cap_minutes, pin_code, rfid_card_id, notes, archived_at, hr_employee_types ( name, sort_order )'

export type EmployeeListFilter = 'all' | 'active' | 'inactive' | 'archived'

export async function listEmployees(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    q?: string
    active?: EmployeeListFilter
    page?: number
    limit?: number
    year: number
    month: number
  }
): Promise<{ rows: EmployeeListItem[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, input.page ?? 1)
  const limit = Math.min(100, Math.max(1, input.limit ?? 25))
  const from = (page - 1) * limit

  let query = supabase
    .from('hr_employees')
    .select(EMPLOYEE_SELECT, { count: 'exact' })
    .eq('tenant_id', input.tenantId)
    .is('deleted_at', null)

  if (input.active === 'archived') {
    query = query
      .not('archived_at', 'is', null)
      .order('archived_at', { ascending: false })
  } else {
    query = query.is('archived_at', null).order('active', { ascending: false })
    if (input.active === 'active') query = query.eq('active', true)
    if (input.active === 'inactive') query = query.eq('active', false)
  }
  query = query.order('name', { ascending: true }).range(from, from + limit - 1)
  if (input.q?.trim()) {
    const q = input.q.trim()
    query = query.or(`name.ilike.%${q}%,code.ilike.%${q}%`)
  }

  const { data, error, count } = await query
  if (error) throw new Error(error.message)

  const employees = (data ?? []).map((r) => mapEmployee(r as Record<string, unknown>))
  const attention = await getMonthlyAttention(supabase, {
    tenantId: input.tenantId,
    employeeIds: employees.map((e) => e.id),
    year: input.year,
    month: input.month,
    employees
  })

  return {
    rows: employees.map((e) => ({
      ...e,
      emptyDays: attention[e.id]?.empty ?? 0,
      incompleteDays: attention[e.id]?.incomplete ?? 0
    })),
    total: count ?? 0,
    page,
    limit
  }
}

const OVERTIME_DETAILS_SELECT =
  'overtime_rounding_minutes, overtime_rounding_mode, early_overtime_enabled, early_overtime_trigger_time, early_overtime_pay_until_time, early_overtime_max_minutes, early_overtime_grace_minutes'

export async function getEmployee(
  supabase: SupabaseClient,
  tenantId: string,
  id: string
): Promise<HrEmployeeRow | null> {
  const { data, error } = await supabase
    .from('hr_employees')
    .select(`${EMPLOYEE_SELECT}, ${OVERTIME_DETAILS_SELECT}`)
    .eq('tenant_id', tenantId)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return null
  const row = data as Record<string, unknown>
  return {
    ...mapEmployee(row),
    overtimeDetails: {
      roundingMinutes: numOr(row.overtime_rounding_minutes, 15),
      roundingMode: roundingModeOf(row.overtime_rounding_mode),
      earlyEnabled: Boolean(row.early_overtime_enabled),
      earlyTriggerTime: normalizeTime(row.early_overtime_trigger_time as string | null),
      earlyPayUntilTime: normalizeTime(row.early_overtime_pay_until_time as string | null),
      earlyMaxMinutes: numOr(row.early_overtime_max_minutes, 30),
      earlyGraceMinutes: numOr(row.early_overtime_grace_minutes, 0)
    }
  }
}

function expectedWorkDays(
  year: number,
  month: number,
  worksOnSaturday: boolean,
  calendarRest: Set<string>,
  relocatedWork: Set<string>,
  todayYmd: string
): string[] {
  const days = daysInMonth(year, month)
  return days.filter((ymd) =>
    isExpectedAttendanceDay({
      ymd,
      worksOnSaturday,
      isCalendarRest: calendarRest.has(ymd),
      isRelocatedWork: relocatedWork.has(ymd),
      onlyPast: true,
      todayYmd
    })
  )
}

async function getMonthlyAttention(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    employeeIds: string[]
    year: number
    month: number
    employees: HrEmployeeRow[]
  }
): Promise<Record<string, { empty: number; incomplete: number }>> {
  const out: Record<string, { empty: number; incomplete: number }> = {}
  for (const id of input.employeeIds) {
    out[id] = { empty: 0, incomplete: 0 }
  }
  if (input.employeeIds.length === 0) return out

  const start = `${input.year}-${String(input.month).padStart(2, '0')}-01`
  const endDay = new Date(input.year, input.month, 0).getDate()
  const end = `${input.year}-${String(input.month).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`

  const [{ data: att }, { data: abs }, { data: cal }] = await Promise.all([
    supabase
      .from('hr_attendance_days')
      .select('employee_id, work_date, arrival_time, departure_time')
      .eq('tenant_id', input.tenantId)
      .in('employee_id', input.employeeIds)
      .gte('work_date', start)
      .lte('work_date', end),
    supabase
      .from('hr_absences')
      .select('employee_id, start_date, end_date')
      .eq('tenant_id', input.tenantId)
      .in('employee_id', input.employeeIds)
      .lte('start_date', end)
      .gte('end_date', start),
    supabase
      .from('hr_work_calendar')
      .select('work_date, day_type')
      .eq('tenant_id', input.tenantId)
      .gte('work_date', start)
      .lte('work_date', end)
  ])

  const rest = new Set<string>()
  const relocated = new Set<string>()
  for (const row of cal ?? []) {
    const t = row.day_type as WorkCalendarDayType
    if (t === 'relocated_work') relocated.add(row.work_date as string)
    else if (t === 'national' || t === 'company' || t === 'relocated_rest') {
      rest.add(row.work_date as string)
    }
  }

  const attByEmp = new Map<string, Map<string, { a: string | null; d: string | null }>>()
  for (const row of att ?? []) {
    const eid = row.employee_id as string
    if (!attByEmp.has(eid)) attByEmp.set(eid, new Map())
    attByEmp.get(eid)!.set(row.work_date as string, {
      a: normalizeTime(row.arrival_time as string | null),
      d: normalizeTime(row.departure_time as string | null)
    })
  }

  const absByEmp = new Map<string, Array<{ s: string; e: string }>>()
  for (const row of abs ?? []) {
    const eid = row.employee_id as string
    if (!absByEmp.has(eid)) absByEmp.set(eid, [])
    absByEmp.get(eid)!.push({
      s: row.start_date as string,
      e: row.end_date as string
    })
  }

  function onAbsence(eid: string, ymd: string): boolean {
    const ranges = absByEmp.get(eid) ?? []
    return ranges.some((r) => ymd >= r.s && ymd <= r.e)
  }

  const todayYmd = budapestTodayYmd()

  for (const emp of input.employees) {
    const expected = expectedWorkDays(
      input.year,
      input.month,
      emp.worksOnSaturday,
      rest,
      relocated,
      todayYmd
    )
    const map = attByEmp.get(emp.id) ?? new Map()
    const expectedSet = new Set(expected)
    let empty = 0
    let incomplete = 0
    for (const ymd of expected) {
      if (onAbsence(emp.id, ymd)) continue
      const day = map.get(ymd)
      if (!day || (!day.a && !day.d)) {
        empty += 1
        continue
      }
      if (!day.a || !day.d) incomplete += 1
    }
    // Opcionális napok (pl. szombat): üres nem számít, hiányos igen.
    for (const [ymd, day] of map) {
      if (expectedSet.has(ymd)) continue
      if (ymd >= todayYmd) continue
      if (onAbsence(emp.id, ymd)) continue
      if ((day.a || day.d) && (!day.a || !day.d)) incomplete += 1
    }
    out[emp.id] = { empty, incomplete }
  }

  return out
}

export type AbsenceRow = {
  id: string
  employeeId: string
  startDate: string
  endDate: string
  absenceType: AbsenceType
  note: string | null
}

export async function listAbsences(
  supabase: SupabaseClient,
  tenantId: string,
  employeeId: string
): Promise<AbsenceRow[]> {
  const { data, error } = await supabase
    .from('hr_absences')
    .select('id, employee_id, start_date, end_date, absence_type, note')
    .eq('tenant_id', tenantId)
    .eq('employee_id', employeeId)
    .order('start_date', { ascending: false })
    .limit(200)

  if (error) throw new Error(error.message)
  return (data ?? []).map((r) => ({
    id: r.id as string,
    employeeId: r.employee_id as string,
    startDate: r.start_date as string,
    endDate: r.end_date as string,
    absenceType: r.absence_type as AbsenceType,
    note: (r.note as string | null) ?? null
  }))
}

export type CalendarCellKind =
  | 'empty'
  | 'complete'
  | 'incomplete'
  | 'vacation'
  | 'sick'
  | 'other_absence'
  | 'rest'
  | 'relocated_work'

export type CalendarCell = {
  employeeId: string
  workDate: string
  kind: CalendarCellKind
  arrival: string | null
  departure: string | null
  lunchStart: string | null
  lunchEnd: string | null
  paidMinutes: number
  calendarName: string | null
  /** hr_attendance_days.source — csak work celláknál */
  source: 'manual' | 'import' | 'terminal' | null
  manuallyEdited: boolean
  arrivalSource: AttendanceTimeSource | null
  departureSource: AttendanceTimeSource | null
}

export type AttendanceTimeSource = 'rfid' | 'pin' | 'manual' | 'import'

export function toTimeSource(raw: unknown): AttendanceTimeSource | null {
  return raw === 'rfid' || raw === 'pin' || raw === 'manual' || raw === 'import'
    ? raw
    : null
}

export type CalendarMonthData = {
  year: number
  month: number
  dates: string[]
  employees: HrEmployeeRow[]
  cells: Record<string, CalendarCell> // `${employeeId}|${date}`
}

export async function getCalendarMonth(
  supabase: SupabaseClient,
  input: { tenantId: string; year: number; month: number }
): Promise<CalendarMonthData> {
  const dates = daysInMonth(input.year, input.month)
  const start = dates[0]!
  const end = dates[dates.length - 1]!

  const [{ data: empRows, error: empErr }, { data: att }, { data: abs }, { data: cal }] =
    await Promise.all([
      supabase
        .from('hr_employees')
        .select(EMPLOYEE_SELECT)
        .eq('tenant_id', input.tenantId)
        .eq('active', true)
        .is('deleted_at', null)
        .order('name', { ascending: true }),
      supabase
        .from('hr_attendance_days')
        .select(
          'employee_id, work_date, arrival_time, departure_time, lunch_start, lunch_end, source, manually_edited, arrival_source, departure_source'
        )
        .eq('tenant_id', input.tenantId)
        .gte('work_date', start)
        .lte('work_date', end),
      supabase
        .from('hr_absences')
        .select('employee_id, start_date, end_date, absence_type')
        .eq('tenant_id', input.tenantId)
        .lte('start_date', end)
        .gte('end_date', start),
      supabase
        .from('hr_work_calendar')
        .select('work_date, day_type, name')
        .eq('tenant_id', input.tenantId)
        .gte('work_date', start)
        .lte('work_date', end)
    ])

  if (empErr) throw new Error(empErr.message)

  const employees = sortEmployeesByTypeThenName(
    (empRows ?? []).map((r) => mapEmployee(r as Record<string, unknown>))
  )

  const calByDate = new Map<
    string,
    { type: WorkCalendarDayType; name: string }
  >()
  for (const row of cal ?? []) {
    calByDate.set(row.work_date as string, {
      type: row.day_type as WorkCalendarDayType,
      name: (row.name as string) || ''
    })
  }

  const attMap = new Map<
    string,
    {
      arrival: string | null
      departure: string | null
      lunchStart: string | null
      lunchEnd: string | null
      source: 'manual' | 'import' | 'terminal' | null
      manuallyEdited: boolean
      arrivalSource: AttendanceTimeSource | null
      departureSource: AttendanceTimeSource | null
    }
  >()
  for (const row of att ?? []) {
    const key = `${row.employee_id}|${row.work_date}`
    const rawSource = row.source as string | null
    const source =
      rawSource === 'manual' ||
      rawSource === 'import' ||
      rawSource === 'terminal'
        ? rawSource
        : null
    attMap.set(key, {
      arrival: normalizeTime(row.arrival_time as string | null),
      departure: normalizeTime(row.departure_time as string | null),
      lunchStart: normalizeTime(row.lunch_start as string | null),
      lunchEnd: normalizeTime(row.lunch_end as string | null),
      source,
      manuallyEdited: Boolean(row.manually_edited),
      arrivalSource: toTimeSource(row.arrival_source),
      departureSource: toTimeSource(row.departure_source)
    })
  }

  type AbsHit = { type: AbsenceType }
  const absHits = new Map<string, AbsHit>()
  for (const row of abs ?? []) {
    const eid = row.employee_id as string
    const s = row.start_date as string
    const e = row.end_date as string
    const t = row.absence_type as AbsenceType
    for (const ymd of dates) {
      if (ymd >= s && ymd <= e) {
        absHits.set(`${eid}|${ymd}`, { type: t })
      }
    }
  }

  const cells: Record<string, CalendarCell> = {}
  for (const emp of employees) {
    for (const ymd of dates) {
      const key = `${emp.id}|${ymd}`
      const calDay = calByDate.get(ymd)
      const absHit = absHits.get(key)
      const dayAtt = attMap.get(key)

      if (calDay && calDay.type !== 'relocated_work') {
        if (
          calDay.type === 'national' ||
          calDay.type === 'company' ||
          calDay.type === 'relocated_rest'
        ) {
          cells[key] = {
            employeeId: emp.id,
            workDate: ymd,
            kind: 'rest',
            arrival: null,
            departure: null,
            lunchStart: null,
            lunchEnd: null,
            paidMinutes: 0,
            calendarName: calDay.name || null,
            source: null,
            manuallyEdited: false,
            arrivalSource: null,
            departureSource: null
          }
          continue
        }
      }

      if (absHit) {
        const kind: CalendarCellKind =
          absHit.type === 'vacation'
            ? 'vacation'
            : absHit.type === 'sick'
              ? 'sick'
              : 'other_absence'
        const hasTime = Boolean(dayAtt?.arrival || dayAtt?.departure)
        const lunch = hasTime && dayAtt ? effectiveLunch(dayAtt, emp) : null
        const paid =
          hasTime && dayAtt
            ? computePaidMinutes({
                arrival: dayAtt.arrival,
                departure: dayAtt.departure,
                lunchStart: lunch?.lunchStart ?? null,
                lunchEnd: lunch?.lunchEnd ?? null,
                shiftStart: emp.shiftStart,
                shiftEnd: emp.shiftEnd
              })
            : 0
        cells[key] = {
          employeeId: emp.id,
          workDate: ymd,
          kind,
          arrival: dayAtt?.arrival ?? null,
          departure: dayAtt?.departure ?? null,
          lunchStart: dayAtt?.lunchStart ?? null,
          lunchEnd: dayAtt?.lunchEnd ?? null,
          paidMinutes: paid,
          calendarName: null,
          source: dayAtt?.source ?? null,
          manuallyEdited: dayAtt?.manuallyEdited ?? false,
          arrivalSource: dayAtt?.arrivalSource ?? null,
          departureSource: dayAtt?.departureSource ?? null
        }
        continue
      }

      if (!dayAtt || (!dayAtt.arrival && !dayAtt.departure)) {
        cells[key] = {
          employeeId: emp.id,
          workDate: ymd,
          kind: 'empty',
          arrival: null,
          departure: null,
          lunchStart: null,
          lunchEnd: null,
          paidMinutes: 0,
          calendarName: calDay?.type === 'relocated_work' ? calDay.name : null,
          source: null,
          manuallyEdited: false,
          arrivalSource: null,
          departureSource: null
        }
        continue
      }

      const complete = Boolean(dayAtt.arrival && dayAtt.departure)
      const lunch = effectiveLunch(dayAtt, emp)
      const paid = computePaidMinutes({
        arrival: dayAtt.arrival,
        departure: dayAtt.departure,
        lunchStart: lunch.lunchStart,
        lunchEnd: lunch.lunchEnd,
        shiftStart: emp.shiftStart,
        shiftEnd: emp.shiftEnd
      })

      cells[key] = {
        employeeId: emp.id,
        workDate: ymd,
        kind: complete ? 'complete' : 'incomplete',
        arrival: dayAtt.arrival,
        departure: dayAtt.departure,
        lunchStart: dayAtt.lunchStart,
        lunchEnd: dayAtt.lunchEnd,
        paidMinutes: paid,
        calendarName: calDay?.type === 'relocated_work' ? calDay.name || 'Áthelyezett munkanap' : null,
        source: dayAtt.source,
        manuallyEdited: dayAtt.manuallyEdited,
        arrivalSource: dayAtt.arrival ? dayAtt.arrivalSource : null,
        departureSource: dayAtt.departure ? dayAtt.departureSource : null
      }
    }
  }

  return { year: input.year, month: input.month, dates, employees, cells }
}
