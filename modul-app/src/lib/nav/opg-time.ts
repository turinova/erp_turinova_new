/** OPG / timestamptz → Europe/Budapest naptári nap és óra (ne UTC string-slice). */

const BP = 'Europe/Budapest'

const ymdFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: BP,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

const hourFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: BP,
  hour: '2-digit',
  hourCycle: 'h23'
})

function asDate(dts: string | Date): Date | null {
  if (dts instanceof Date) {
    return Number.isFinite(dts.getTime()) ? dts : null
  }
  const raw = String(dts ?? '').trim()
  if (!raw) return null
  const d = new Date(raw)
  return Number.isFinite(d.getTime()) ? d : null
}

/** Budapest naptári nap: YYYY-MM-DD. */
export function budapestYmd(dts: string | Date): string | null {
  const d = asDate(dts)
  if (!d) return null
  return ymdFmt.format(d)
}

/** Budapest óra 0–23. */
export function budapestHour(dts: string | Date): number | null {
  const d = asDate(dts)
  if (!d) return null
  const h = Number(hourFmt.format(d))
  return Number.isFinite(h) ? h : null
}

/**
 * BP nap tartomány timestamptz szűréshez (ISO UTC).
 * [fromYmd 00:00 BP, toYmd+1 00:00 BP)
 */
export function budapestDayRangeIso(
  fromYmd: string,
  toYmd: string
): { fromIso: string; toIsoExclusive: string } {
  // Local wall midnight as absolute instant via offset-less parse trick:
  // `Date` from `ymd T12:00Z` then format parts — use explicit offset via Temporal-like:
  // Construct: interpret ymd as BP calendar date at 00:00.
  const fromIso = bpMidnightUtcIso(fromYmd)
  const toExclusive = addOneCalendarDay(toYmd)
  const toIsoExclusive = bpMidnightUtcIso(toExclusive)
  return { fromIso, toIsoExclusive }
}

/** Inclusive end-of-day bound (23:59:59.999 BP) — legacy lte filters. */
export function budapestDayEndInclusiveIso(ymd: string): string {
  const next = addOneCalendarDay(ymd)
  const startNext = new Date(bpMidnightUtcIso(next)).getTime()
  return new Date(startNext - 1).toISOString()
}

function addOneCalendarDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dt = new Date(Date.UTC(y!, m! - 1, d!))
  dt.setUTCDate(dt.getUTCDate() + 1)
  return dt.toISOString().slice(0, 10)
}

/**
 * Midnight Europe/Budapest as UTC ISO.
 * Próbál +02 / +01 — amelyik civil nap+óra 0-ra esik BP-ben.
 */
function bpMidnightUtcIso(ymd: string): string {
  for (const off of ['+02:00', '+01:00'] as const) {
    const d = new Date(`${ymd}T00:00:00${off}`)
    if (
      Number.isFinite(d.getTime()) &&
      budapestYmd(d) === ymd &&
      budapestHour(d) === 0
    ) {
      return d.toISOString()
    }
  }
  return new Date(`${ymd}T00:00:00+01:00`).toISOString()
}
