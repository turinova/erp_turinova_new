import {
  WEEKDAY_LABELS_HU,
  compactFt,
  weekdayIndexMon0
} from '@/lib/nav/forgalom-range'
import type {
  ForgalomDayRow,
  ForgalomHeatRow,
  ForgalomSeasonMonth,
  ForgalomWeekdayRow
} from '@/lib/nav/types'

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
    boltDays: 0,
    invoiceDays: 0,
    calendarDays: 0
  }))

  for (const d of days) {
    const i = weekdayIndexMon0(d.day)
    const b = buckets[i]!
    b.calendarDays += 1
    if (d.receiptGross > 0 || d.receiptCount > 0) {
      b.boltSum += d.receiptGross
      b.boltDays += 1
    }
    if (d.invoiceNet !== 0 || d.invoiceCount > 0) {
      b.invoiceSum += d.invoiceNet
      b.invoiceDays += 1
    }
  }

  return buckets.map((b) => {
    const closed = b.boltDays === 0 && b.invoiceDays === 0
    return {
      weekday: b.weekday,
      label: b.label,
      avgBolt: b.boltDays > 0 ? b.boltSum / b.boltDays : 0,
      avgInvoice: b.invoiceDays > 0 ? b.invoiceSum / b.invoiceDays : 0,
      daysWithBolt: b.boltDays,
      closed
    }
  })
}

export function findStrongestDay(
  days: ForgalomDayRow[]
): { day: string; bolt: number; label: string } | null {
  let best: ForgalomDayRow | null = null
  for (const d of days) {
    if (!best || d.receiptGross > best.receiptGross) best = d
  }
  if (!best || best.receiptGross <= 0) return null
  return {
    day: best.day,
    bolt: best.receiptGross,
    label: `${best.day} · ${compactFt(best.receiptGross)}`
  }
}

export function buildSeasonMonths(
  days: ForgalomDayRow[],
  year: number
): ForgalomSeasonMonth[] {
  const byMonth = new Map<number, { bolt: number; invoice: number }>()
  for (let m = 1; m <= 12; m++) {
    byMonth.set(m, { bolt: 0, invoice: 0 })
  }
  for (const d of days) {
    if (!d.day.startsWith(String(year))) continue
    const month = Number(d.day.slice(5, 7))
    const slot = byMonth.get(month)
    if (!slot) continue
    slot.bolt += d.receiptGross
    slot.invoice += d.invoiceNet
  }
  return Array.from(byMonth.entries()).map(([month, v]) => ({
    year,
    month,
    label: MONTH_SHORT[month - 1]!,
    bolt: v.bolt,
    invoice: v.invoice,
    hasData: v.bolt > 0 || v.invoice !== 0
  }))
}

/** Óra 8–17 default (bolti nyitvatartás tipikus). */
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
    if (dts.length < 13) continue
    const day = dts.slice(0, 10)
    const hour = Number(dts.slice(11, 13))
    if (!Number.isFinite(hour) || hour < hourStart || hour > hourEnd) continue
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
