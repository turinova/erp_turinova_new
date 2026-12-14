/**
 * Kész-ígéret: szabásnap + méretlépcsős offset (él × fm) + automata korrekciók.
 * Stuck / él-sor NEM tolja. Szegmenstábla = L3.
 */

import { addDaysYmd } from '@/lib/home/date'
import { isWorkdayYmd } from '@/lib/orders/late-cutoff'

/** Backteszt M0+: ~83,4% találat. */
export function readyOffsetWorkdays(fm: number, hasEdge: boolean): number {
  const size = Number.isFinite(fm) ? fm : 0
  if (!hasEdge) return size >= 80 ? 2 : 1
  if (size >= 200) return 4
  if (size >= 80) return 3
  return 2
}

export function addWorkdaysYmd(
  ymd: string,
  n: number,
  calendar: Map<string, string> = new Map()
): string {
  if (n <= 0) return ymd
  let d = ymd
  let left = n
  while (left > 0) {
    d = addDaysYmd(d, 1)
    if (isWorkdayYmd(d, calendar)) left -= 1
  }
  return d
}

/** Munkanapok (from, to] — to ≤ from → 0. */
export function workdaysBetween(
  fromYmd: string,
  toYmd: string,
  calendar: Map<string, string> = new Map()
): number {
  if (toYmd <= fromYmd) return 0
  let d = fromYmd
  let n = 0
  while (d < toYmd) {
    d = addDaysYmd(d, 1)
    if (isWorkdayYmd(d, calendar)) n += 1
  }
  return n
}

/** Előjeles munkanap-eltérés: kész − ígéret (negatív = korábban kész). */
export function signedWorkdayDiff(
  promisedYmd: string,
  actualYmd: string,
  calendar: Map<string, string> = new Map()
): number {
  if (actualYmd >= promisedYmd) {
    return workdaysBetween(promisedYmd, actualYmd, calendar)
  }
  return -workdaysBetween(actualYmd, promisedYmd, calendar)
}

/**
 * Automata, ha a szabásnap ≥ ennyi munkanappal a gyártásba adás után van:
 * +1 nap tartalék (backteszt: 2+ WD előre ~75% vs 0–1 WD ~85% találat).
 */
export const AUTO_FAR_LEAD_WORKDAYS = 2

/**
 * Ígért kész-nap (L1c): méretlépcső + automata csúszás + távoli szabásnap tartalék.
 * Egyetlen forrás: javaslat, dialógus és mentés is ezt hívja.
 */
export function computeReadyEtaYmd(input: {
  productionDate: string
  fm: number
  hasEdge: boolean
  machineType: 'manual' | 'auto'
  slipWorkdays: number
  todayYmd: string
  calendar?: Map<string, string>
}): string {
  const calendar = input.calendar ?? new Map()
  let extra = 0
  if (input.machineType === 'auto') {
    extra += Math.max(0, input.slipWorkdays)
    const lead = workdaysBetween(input.todayYmd, input.productionDate, calendar)
    if (lead >= AUTO_FAR_LEAD_WORKDAYS) extra += 1
  }
  return addWorkdaysYmd(
    input.productionDate,
    readyOffsetWorkdays(input.fm, input.hasEdge) + extra,
    calendar
  )
}

/** Ígért kész-nap a szabásnapból (L1b offset). */
export function computePlannedReadyYmd(input: {
  productionDate: string
  fm: number
  hasEdge: boolean
  calendar?: Map<string, string>
}): string {
  const offset = readyOffsetWorkdays(input.fm, input.hasEdge)
  return addWorkdaysYmd(
    input.productionDate,
    offset,
    input.calendar ?? new Map()
  )
}

/**
 * Effektív ígéret: tárolt planned_ready_date, különben offset a gyártási napból.
 * Nincs gyártási nap → null.
 */
export function effectivePromisedReadyYmd(input: {
  productionDate: string | null | undefined
  plannedReadyDate: string | null | undefined
  fm: number
  hasEdge: boolean
  calendar?: Map<string, string>
}): string | null {
  const planned = input.plannedReadyDate?.slice(0, 10) ?? null
  if (planned) return planned
  const prod = input.productionDate?.slice(0, 10) ?? null
  if (!prod) return null
  return computePlannedReadyYmd({
    productionDate: prod,
    fm: input.fm,
    hasEdge: input.hasEdge,
    calendar: input.calendar
  })
}

/** Késésben: ígéret napja szigorúan a mai előtt. */
export function isPromiseOverdue(
  promisedYmd: string | null,
  todayYmd: string
): boolean {
  return Boolean(promisedYmd && promisedYmd < todayYmd)
}
