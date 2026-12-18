import type { CSSProperties } from 'react'

/** Boardon megjelenő gyártási státuszok (nem draft/cancelled). */
export type GyartasJobStatus =
  | 'ordered'
  | 'in_production'
  | 'ready'
  | 'finished'

/** Adapter alak — a week-loader erre hozza a DB sort. */
export type GyartasJob = {
  id: string
  title: string
  customer: string
  cutM: number
  edgeM: number
  status: GyartasJobStatus
  /** Csak nyitott (ordered / in_production) munkán. */
  overdue: boolean
  /**
   * in_production + nincs barcode → Turinova, még nincs kiadva.
   * Gyártási listán: „Nincs kiadva”.
   */
  missingIssue?: boolean
}

export function isJobOpen(status: GyartasJobStatus) {
  return status === 'ordered' || status === 'in_production'
}

export function isJobDone(status: GyartasJobStatus) {
  return status === 'ready' || status === 'finished'
}

export function jobStatusLabel(status: GyartasJobStatus): string | null {
  if (status === 'ready') return 'Kész'
  if (status === 'finished') return 'Átadva'
  return null
}

export function countOverdue(jobs: GyartasJob[]) {
  return jobs.reduce((n, j) => n + (j.overdue ? 1 : 0), 0)
}

export type MachineDay = {
  machineId: string
  name: string
  capacityM: number
  jobs: GyartasJob[]
}

export type DayPlan = {
  date: string
  machines: MachineDay[]
  closed: boolean
}

/** Globális késő backlog — nem csak a kiválasztott nap beosztása. */
export type LatePoolItem = {
  id: string
  title: string
  customer: string
  cutM: number
  edgeM: number
  status: Extract<GyartasJobStatus, 'ordered' | 'in_production'>
  productionDate: string | null
  machineId: string | null
  machineName: string | null
  promisedYmd: string | null
}

/**
 * Gépszínek — stabil index→szín (home heti chart mintájára).
 * Nav leaf-rainbow tilos; itt a kapacitás-szelet azonosítja a gépet.
 */
const PALETTE = [
  { solid: '#0B7A54', ink: '#FFFFFF', tint: '#DDF2E8', deep: '#075A3D' },
  { solid: '#2F5FD0', ink: '#FFFFFF', tint: '#E1E9FB', deep: '#24479B' },
  { solid: '#D97706', ink: '#FFFFFF', tint: '#FFFBEB', deep: '#92400E' },
  { solid: '#8A3FA0', ink: '#FFFFFF', tint: '#F3E4F7', deep: '#662B78' },
  { solid: '#12808C', ink: '#FFFFFF', tint: '#D9F0F2', deep: '#0B5C65' }
] as const

export function machineColor(index: number) {
  return PALETTE[index % PALETTE.length]!
}

export function machineVars(index: number): CSSProperties {
  const c = machineColor(index)
  return {
    '--m-solid': c.solid,
    '--m-ink': c.ink,
    '--m-tint': c.tint,
    '--m-deep': c.deep
  } as CSSProperties
}

const nf = (digits: number) =>
  new Intl.NumberFormat('hu-HU', { maximumFractionDigits: digits })

export const meters = (n: number) => nf(1).format(n)
export const metersRound = (n: number) => nf(0).format(n)

export const sumCut = (jobs: GyartasJob[]) =>
  jobs.reduce((a, j) => a + j.cutM, 0)
export const sumEdge = (jobs: GyartasJob[]) =>
  jobs.reduce((a, j) => a + j.edgeM, 0)
export const pct = (used: number, cap: number) =>
  cap > 0 ? Math.round((used / cap) * 100) : 0

export function dayTotals(day: DayPlan) {
  const used = day.machines.reduce((a, m) => a + sumCut(m.jobs), 0)
  const cap = day.machines.reduce((a, m) => a + m.capacityM, 0)
  const count = day.machines.reduce((a, m) => a + m.jobs.length, 0)
  const free = day.machines.reduce(
    (a, m) => a + Math.max(0, m.capacityM - sumCut(m.jobs)),
    0
  )
  return { used, cap, count, free, pct: pct(used, cap) }
}

/** „133,9 m szabad”, „Betelt” vagy „12 m-rel túl sok” */
export function freeLabel(used: number, cap: number, round = false) {
  const f = round ? metersRound : meters
  const free = cap - used
  if (free < -0.05) return `${f(-free)} m-rel túl sok`
  if (free < 0.05) return 'Betelt'
  return `${f(free)} m szabad`
}

const toDate = (iso: string) => new Date(`${iso}T12:00:00`)
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const weekdayDay = (iso: string) => {
  const d = toDate(iso)
  return `${cap1(new Intl.DateTimeFormat('hu-HU', { weekday: 'long' }).format(d))} ${d.getDate()}.`
}

const SHORT = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'] as const

export const weekdayShort = (iso: string) =>
  `${SHORT[toDate(iso).getDay()]} ${toDate(iso).getDate()}.`

export const dayTitle = (iso: string) => {
  const d = toDate(iso)
  const wd = new Intl.DateTimeFormat('hu-HU', { weekday: 'long' }).format(d)
  return `${cap1(wd)}, ${new Intl.DateTimeFormat('hu-HU', { month: 'long', day: 'numeric' }).format(d)}`
}

export const weekTitle = (from: string, to: string) => {
  const a = toDate(from)
  const b = toDate(to)
  const m = (d: Date) =>
    new Intl.DateTimeFormat('hu-HU', { month: 'long' }).format(d)
  return a.getMonth() === b.getMonth()
    ? `${cap1(m(a))} ${a.getDate()}–${b.getDate()}.`
    : `${cap1(m(a))} ${a.getDate()}. – ${m(b)} ${b.getDate()}.`
}

export const href = (view: 'day' | 'week', date: string) =>
  `/gyartas?view=${view}&date=${date}`
