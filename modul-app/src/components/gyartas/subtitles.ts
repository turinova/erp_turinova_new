import {
  dayTotals,
  metersRound,
  sumCut,
  weekdayDay,
  type DayPlan
} from '@/components/gyartas/gyartas-view'

/** Egy mondat a cím alatt: mennyi fér még be, és hol van a legtöbb hely. */
export function daySubtitle(day: DayPlan, today: string) {
  const t = dayTotals(day)
  if (day.closed) return 'Ez a nap zárva van a naptár szerint.'
  if (day.date < today) {
    return `${metersRound(t.used)} m volt betervezve, ${t.count} munka.`
  }
  if (t.free < 1) return 'Ez a nap betelt.'
  const best = [...day.machines].sort(
    (a, b) =>
      b.capacityM -
      sumCut(b.jobs) -
      (a.capacityM - sumCut(a.jobs))
  )[0]
  if (!best) return `Még ${metersRound(t.free)} m fér be.`
  const when = day.date === today ? 'Ma még' : 'Még'
  return `${when} ${metersRound(t.free)} m fér be. A legtöbb hely: ${best.name}.`
}

export function weekSubtitle(week: DayPlan[], today: string) {
  const open = week.filter((d) => d.date >= today && !d.closed)
  if (!open.length) {
    return `${metersRound(week.reduce((a, d) => a + dayTotals(d).used, 0))} m volt betervezve.`
  }
  const free = open.reduce((a, d) => a + dayTotals(d).free, 0)
  if (free < 1) return 'Ez a hét betelt.'
  const best = [...open].sort(
    (a, b) => dayTotals(b).free - dayTotals(a).free
  )[0]
  if (!best) return `Még ${metersRound(free)} m szabad.`
  return `Még ${metersRound(free)} m szabad. A legtöbb hely: ${weekdayDay(best.date).toLowerCase()}`
}
