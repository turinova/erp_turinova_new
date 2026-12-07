import type {
  ForgalomMetricMode,
  ForgalomRangeKey,
  ForgalomView
} from '@/lib/nav/types'

export const MONTH_NAMES_HU = [
  'január',
  'február',
  'március',
  'április',
  'május',
  'június',
  'július',
  'augusztus',
  'szeptember',
  'október',
  'november',
  'december'
] as const

export const WEEKDAY_LABELS_HU = [
  'Hétfő',
  'Kedd',
  'Szerda',
  'Csütörtök',
  'Péntek',
  'Szombat',
  'Vasárnap'
] as const

export function todayBpYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
}

export function budapestNowParts(): { year: number; month: number } {
  const now = new Date()
  return {
    year: Number(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Budapest',
        year: 'numeric'
      }).format(now)
    ),
    month: Number(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Budapest',
        month: 'numeric'
      }).format(now)
    )
  }
}

function partsBp(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split('-').map(Number)
  return { y: y!, m: m!, d: d! }
}

export function daysAgoBp(n: number, fromYmd = todayBpYmd()): string {
  const { y, m, d } = partsBp(fromYmd)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() - n)
  return dt.toISOString().slice(0, 10)
}

export function addDaysYmd(ymd: string, delta: number): string {
  const { y, m, d } = partsBp(ymd)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + delta)
  return dt.toISOString().slice(0, 10)
}

export function daysBetweenInclusive(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00Z`).getTime()
  const b = new Date(`${to}T12:00:00Z`).getTime()
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1)
}

export function resolveForgalomRange(
  range: ForgalomRangeKey | string | undefined
): { range: ForgalomRangeKey; from: string; to: string } {
  const to = todayBpYmd()
  if (range === '30') {
    return { range: '30', from: daysAgoBp(29, to), to }
  }
  if (range === 'mtd') {
    const { y, m } = partsBp(to)
    const from = `${y}-${String(m).padStart(2, '0')}-01`
    return { range: 'mtd', from, to }
  }
  return { range: '7', from: daysAgoBp(6, to), to }
}

/** Előző azonos hosszúságú ablak (zárva a current from előtt). */
export function priorWindow(
  from: string,
  to: string
): { from: string; to: string } {
  const len = daysBetweenInclusive(from, to)
  const priorTo = addDaysYmd(from, -1)
  const priorFrom = addDaysYmd(priorTo, -(len - 1))
  return { from: priorFrom, to: priorTo }
}

export function monthBounds(
  year: number,
  month: number
): { from: string; to: string } {
  const from = `${year}-${String(month).padStart(2, '0')}-01`
  const last = new Date(Date.UTC(year, month, 0))
  let to = last.toISOString().slice(0, 10)
  const today = todayBpYmd()
  if (to > today) to = today
  return { from, to }
}

export function yearBounds(year: number): { from: string; to: string } {
  const from = `${year}-01-01`
  const end = `${year}-12-31`
  const today = todayBpYmd()
  return { from, to: end > today ? today : end }
}

export function parseForgalomView(raw: string | undefined): ForgalomView {
  if (raw === 'month' || raw === 'year') return raw
  return 'glance'
}

export function parseForgalomMetricMode(
  raw: string | undefined
): ForgalomMetricMode {
  if (raw === 'arbevetel') return 'arbevetel'
  return 'bejott'
}

export function parseMonthParams(
  rawYear: string | undefined,
  rawMonth: string | undefined
): { year: number; month: number } {
  const current = budapestNowParts()
  let year = Number(rawYear)
  let month = Number(rawMonth)
  if (!Number.isInteger(year) || year < 2024 || year > current.year + 1) {
    year = current.year
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    month = current.month
  }
  if (year > current.year || (year === current.year && month > current.month)) {
    return current
  }
  return { year, month }
}

export function shortDayLabel(ymd: string): string {
  const { y, m, d } = partsBp(ymd)
  const dt = new Date(Date.UTC(y, m - 1, d, 12))
  return new Intl.DateTimeFormat('hu-HU', {
    weekday: 'short',
    timeZone: 'UTC'
  }).format(dt)
}

/** JS getUTCDay: 0=Vasárnap → 0=Hétfő index. */
export function weekdayIndexMon0(ymd: string): number {
  const { y, m, d } = partsBp(ymd)
  const js = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
  return js === 0 ? 6 : js - 1
}

/** Bolt zárva: vasárnap (Hétfő=0 … Vasárnap=6). */
export const FORGALOM_CLOSED_WEEKDAY = 6

export function isForgalomClosedDay(ymd: string): boolean {
  return weekdayIndexMon0(ymd) === FORGALOM_CLOSED_WEEKDAY
}

export function compactFt(n: number): string {
  if (Math.abs(n) >= 1_000_000) {
    return `${(n / 1_000_000).toLocaleString('hu-HU', {
      maximumFractionDigits: 1
    })} M Ft`
  }
  return `${n.toLocaleString('hu-HU', { maximumFractionDigits: 0 })} Ft`
}

export function formatDeltaPct(current: number, prior: number): {
  pct: number | null
  label: string
} {
  if (prior <= 0 && current <= 0) return { pct: null, label: 'nincs összevetés' }
  if (prior <= 0) return { pct: null, label: 'új adat' }
  const pct = Math.round(((current - prior) / prior) * 100)
  const sign = pct > 0 ? '+' : ''
  return { pct, label: `${sign}${pct}% vs előző időszak` }
}

/** Bolt ÁFA — nálunk fix 27%; nyugta bruttó → nettó. */
export const FORGALOM_VAT_RATE = 0.27

export function receiptGrossToNet(receiptGross: number): number {
  if (!Number.isFinite(receiptGross) || receiptGross === 0) return 0
  return receiptGross / (1 + FORGALOM_VAT_RATE)
}

/**
 * Teljes árbevétel (nettó): kimenő számla nettó + nyugta nettó.
 * Nálunk nincs nyugta+számla átfedés ugyanarra az eladásra.
 */
export function totalArbevetelNet(
  invoiceNet: number,
  receiptGross: number
): number {
  return (Number(invoiceNet) || 0) + receiptGrossToNet(receiptGross)
}

/** Átlagos kosár: bruttó ÷ érvényes nyugta db. */
export function avgBasket(
  receiptGross: number,
  receiptCount: number
): number | null {
  if (receiptCount <= 0) return null
  return receiptGross / receiptCount
}

/** Medián kosár: tipikus nyugta (outlier-álló). */
export function medianBasket(amounts: number[]): number | null {
  const xs = amounts.filter((n) => Number.isFinite(n) && n >= 0)
  if (xs.length === 0) return null
  xs.sort((a, b) => a - b)
  const mid = Math.floor(xs.length / 2)
  if (xs.length % 2 === 1) return xs[mid]!
  return (xs[mid - 1]! + xs[mid]!) / 2
}

/** KP arány 0–100, vagy null ha nincs fizetés adat. */
export function cashPct(
  payCash: number,
  payCard: number
): number | null {
  const total = Math.max(0, payCash) + Math.max(0, payCard)
  if (total <= 0) return null
  return Math.round((Math.max(0, payCash) / total) * 100)
}

/** Százalékpont delta (arányokhoz — nem relatív %). */
export function formatDeltaPp(
  currentPct: number | null,
  priorPct: number | null
): {
  pp: number | null
  label: string
} {
  if (currentPct == null || priorPct == null) {
    return { pp: null, label: 'nincs összevetés' }
  }
  const pp = currentPct - priorPct
  const sign = pp > 0 ? '+' : ''
  return { pp, label: `${sign}${pp} pp vs előző időszak` }
}
