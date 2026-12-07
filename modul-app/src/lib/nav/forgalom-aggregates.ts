import {
  FORGALOM_CLOSED_WEEKDAY,
  WEEKDAY_LABELS_HU,
  avgBasket,
  compactFt,
  formatDeltaPct,
  totalArbevetelNet,
  weekdayIndexMon0
} from '@/lib/nav/forgalom-range'
import { budapestHour, budapestYmd } from '@/lib/nav/opg-time'
import type {
  ForgalomDayRow,
  ForgalomHeatRow,
  ForgalomSeasonMonth,
  ForgalomSummary,
  ForgalomWeekdayRow
} from '@/lib/nav/types'

export type BoltDriverVerdict =
  | 'both_up'
  | 'count_up'
  | 'basket_up'
  | 'both_down'
  | 'stable'
  | 'no_compare'

export type BoltDrivers = {
  currentGross: number
  priorGross: number
  currentCount: number
  priorCount: number
  currentBasket: number | null
  priorBasket: number | null
  countDelta: ReturnType<typeof formatDeltaPct>
  basketDelta: ReturnType<typeof formatDeltaPct>
  verdict: BoltDriverVerdict
  verdictLabel: string
}

const STABLE_BAND = 2

function driverVerdict(
  countPct: number | null,
  basketPct: number | null
): { verdict: BoltDriverVerdict; verdictLabel: string } {
  if (countPct == null && basketPct == null) {
    return {
      verdict: 'no_compare',
      verdictLabel: 'Még nincs elég előző időszaki adat az összevetéshez.'
    }
  }
  const c = countPct ?? 0
  const b = basketPct ?? 0
  const cUp = c > STABLE_BAND
  const cDown = c < -STABLE_BAND
  const bUp = b > STABLE_BAND
  const bDown = b < -STABLE_BAND
  const cFlat = !cUp && !cDown
  const bFlat = !bUp && !bDown

  if (cUp && bUp) {
    return {
      verdict: 'both_up',
      verdictLabel:
        'Több vásárlás és nagyobb kosár együtt emelte a forgalmat.'
    }
  }
  if (cDown && bDown) {
    return {
      verdict: 'both_down',
      verdictLabel:
        'Kevesebb vásárlás és kisebb kosár együtt csökkentette a forgalmat.'
    }
  }
  if (cUp && (bDown || bFlat)) {
    return {
      verdict: 'count_up',
      verdictLabel:
        'Több vásárlás hozta a forgalmat; a kosár nem nőtt.'
    }
  }
  if (cDown && bUp) {
    return {
      verdict: 'basket_up',
      verdictLabel:
        'Kevesebb vásárlás, de nagyobb kosár — a kosár tartotta / emelte a forgalmat.'
    }
  }
  if (cFlat && bUp) {
    return {
      verdict: 'basket_up',
      verdictLabel:
        'A vásárlások száma stabil; a nagyobb kosár emelte a forgalmat.'
    }
  }
  if (cFlat && bDown) {
    return {
      verdict: 'both_down',
      verdictLabel:
        'A vásárlások száma stabil; a kisebb kosár csökkentette a forgalmat.'
    }
  }
  if (cDown && bFlat) {
    return {
      verdict: 'count_up',
      verdictLabel:
        'Kevesebb vásárlás csökkentette a forgalmat; a kosár stabil.'
    }
  }
  return {
    verdict: 'stable',
    verdictLabel:
      'A forgalom szerkezete stabil: db és kosár alig változott.'
  }
}

/** Havi bolt: db × medián kosár diagnózis az előző időszakhoz képest. */
export function buildBoltDrivers(
  current: Pick<
    ForgalomSummary,
    'receiptGross' | 'receiptCount' | 'medianBasket'
  >,
  prior: Pick<
    ForgalomSummary,
    'receiptGross' | 'receiptCount' | 'medianBasket'
  > | null
): BoltDrivers {
  const currentBasket =
    current.medianBasket ??
    avgBasket(current.receiptGross, current.receiptCount)
  const priorBasket =
    prior == null
      ? null
      : (prior.medianBasket ??
        avgBasket(prior.receiptGross, prior.receiptCount))
  const countDelta = prior
    ? formatDeltaPct(current.receiptCount, prior.receiptCount)
    : { pct: null, label: 'nincs összevetés' }
  const basketDelta =
    currentBasket != null && priorBasket != null
      ? formatDeltaPct(currentBasket, priorBasket)
      : { pct: null, label: 'nincs összevetés' }
  const { verdict, verdictLabel } = driverVerdict(
    countDelta.pct,
    basketDelta.pct
  )
  return {
    currentGross: current.receiptGross,
    priorGross: prior?.receiptGross ?? 0,
    currentCount: current.receiptCount,
    priorCount: prior?.receiptCount ?? 0,
    currentBasket,
    priorBasket,
    countDelta,
    basketDelta,
    verdict,
    verdictLabel
  }
}

const MONTH_SHORT = [
  'jan.',
  'febr.',
  'márc.',
  'ápr.',
  'máj.',
  'jún.',
  'júl.',
  'aug.',
  'szept.',
  'okt.',
  'nov.',
  'dec.'
]

export function buildWeekdayProfile(
  days: ForgalomDayRow[]
): ForgalomWeekdayRow[] {
  const buckets = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    label: WEEKDAY_LABELS_HU[weekday]!,
    boltSum: 0,
    invoiceSum: 0,
    arbevetelSum: 0,
    boltDays: 0,
    invoiceDays: 0,
    arbevetelDays: 0,
    calendarDays: 0
  }))

  for (const d of days) {
    const i = weekdayIndexMon0(d.day)
    const b = buckets[i]!
    b.calendarDays += 1
    const revenue = d.dayRevenueGross
    if (revenue > 0 || d.receiptCount > 0) {
      b.boltSum += revenue
      b.boltDays += 1
    }
    if (d.invoiceNet !== 0 || d.invoiceCount > 0) {
      b.invoiceSum += d.invoiceNet
      b.invoiceDays += 1
    }
    const arb = totalArbevetelNet(d.invoiceNet, d.receiptGross)
    if (arb !== 0 || d.receiptCount > 0 || d.invoiceCount > 0) {
      b.arbevetelSum += arb
      b.arbevetelDays += 1
    }
  }

  // Vasárnap (zárva) sosem jelenik meg a Hét napja sávban.
  return buckets
    .filter((b) => b.weekday !== FORGALOM_CLOSED_WEEKDAY)
    .map((b) => {
      const closed = b.boltDays === 0 && b.invoiceDays === 0
      return {
        weekday: b.weekday,
        label: b.label,
        /** Átlagos napi bejött (KP + kártya). */
        avgBolt: b.boltDays > 0 ? b.boltSum / b.boltDays : 0,
        avgInvoice: b.invoiceDays > 0 ? b.invoiceSum / b.invoiceDays : 0,
        avgArbevetel:
          b.arbevetelDays > 0 ? b.arbevetelSum / b.arbevetelDays : 0,
        daysWithBolt: b.boltDays,
        closed
      }
    })
}

export function findStrongestDay(
  days: ForgalomDayRow[],
  metric: 'bejott' | 'arbevetel' = 'bejott'
): { day: string; bolt: number; label: string } | null {
  let best: ForgalomDayRow | null = null
  for (const d of days) {
    const score =
      metric === 'arbevetel'
        ? Math.abs(totalArbevetelNet(d.invoiceNet, d.receiptGross))
        : d.dayRevenueGross
    const bestScore =
      best == null
        ? -1
        : metric === 'arbevetel'
          ? Math.abs(
              totalArbevetelNet(best.invoiceNet, best.receiptGross)
            )
          : best.dayRevenueGross
    if (!best || score > bestScore) best = d
  }
  if (!best) return null
  const value =
    metric === 'arbevetel'
      ? totalArbevetelNet(best.invoiceNet, best.receiptGross)
      : best.dayRevenueGross
  if (metric === 'bejott' && value <= 0) return null
  if (metric === 'arbevetel' && value === 0) return null
  return {
    day: best.day,
    bolt: value,
    label: `${best.day} · ${compactFt(value)}`
  }
}

export function buildSeasonMonths(
  days: ForgalomDayRow[],
  year: number
): ForgalomSeasonMonth[] {
  const byMonth = new Map<
    number,
    { revenue: number; invoice: number; arbevetel: number }
  >()
  for (let m = 1; m <= 12; m++) {
    byMonth.set(m, { revenue: 0, invoice: 0, arbevetel: 0 })
  }
  for (const d of days) {
    if (!d.day.startsWith(String(year))) continue
    const month = Number(d.day.slice(5, 7))
    const slot = byMonth.get(month)
    if (!slot) continue
    slot.revenue += d.dayRevenueGross
    slot.invoice += d.invoiceNet
    slot.arbevetel += totalArbevetelNet(d.invoiceNet, d.receiptGross)
  }
  return Array.from(byMonth.entries()).map(([month, v]) => ({
    year,
    month,
    label: MONTH_SHORT[month - 1]!,
    revenue: v.revenue,
    bolt: v.revenue,
    invoice: v.invoice,
    arbevetel: v.arbevetel,
    hasData: v.revenue > 0 || v.invoice !== 0
  }))
}

/** Óra 8–17 default (BP helyi; bolt nyitvatartás). */
export function buildHourHeatmap(
  receipts: Array<{ dts: string; sum_gross: number; cnc: string }>,
  hourStart = 8,
  hourEnd = 17
): ForgalomHeatRow[] {
  const hours = Array.from(
    { length: hourEnd - hourStart + 1 },
    (_, i) => hourStart + i
  )
  const matrix = Array.from({ length: 7 }, () =>
    Object.fromEntries(hours.map((h) => [h, 0])) as Record<number, number>
  )
  const dayCounts = Array.from({ length: 7 }, () => 0)
  const seenDays = Array.from({ length: 7 }, () => new Set<string>())

  for (const r of receipts) {
    if (String(r.cnc ?? '0') !== '0') continue
    const dts = String(r.dts ?? '')
    const day = budapestYmd(dts)
    const hour = budapestHour(dts)
    if (day == null || hour == null) continue
    if (hour < hourStart || hour > hourEnd) continue
    const wi = weekdayIndexMon0(day)
    matrix[wi]![hour] += Number(r.sum_gross) || 0
    seenDays[wi]!.add(day)
  }

  for (let w = 0; w < 7; w++) {
    dayCounts[w] = seenDays[w]!.size
  }

  return WEEKDAY_LABELS_HU.map((label, weekday) => {
    const cells = hours.map((hour) => {
      const sum = matrix[weekday]![hour] ?? 0
      const n = dayCounts[weekday] || 0
      return { hour, value: n > 0 ? Math.round(sum / n) : 0 }
    })
    const total = cells.reduce((s, c) => s + c.value, 0)
    return { weekday, label, cells, total }
  })
}
