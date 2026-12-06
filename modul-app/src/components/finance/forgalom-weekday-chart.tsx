import { FORGALOM_CHART } from '@/lib/nav/chart-tokens'
import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomMetricMode, ForgalomWeekdayRow } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

export function ForgalomWeekdayChart({
  rows,
  caption,
  view = 'bejott'
}: {
  rows: ForgalomWeekdayRow[]
  caption?: string
  view?: ForgalomMetricMode
}) {
  const isRevenue = view === 'arbevetel'
  const valueOf = (r: ForgalomWeekdayRow) =>
    isRevenue ? r.avgArbevetel : r.avgBolt

  const maxAvg = Math.max(1, ...rows.map((r) => valueOf(r)))
  const open = rows.filter((r) => !r.closed)
  const top = open.reduce<(typeof open)[0] | null>((best, r) => {
    if (!best || valueOf(r) > valueOf(best)) return r
    return best
  }, null)

  if (open.length === 0) {
    return (
      <p className="py-8 text-center text-body text-ink-secondary">
        Még nincs elég nap a heti profilhoz. Frissítsd a NAV adatokat.
      </p>
    )
  }

  const metricLabel = isRevenue
    ? 'átlagos árbevétel'
    : 'átlagos bejött pénz'

  return (
    <div
      className="min-w-0 space-y-1.5"
      role="img"
      aria-label={
        top
          ? `Hét napja szerinti ${metricLabel}. Legerősebb: ${top.label}.`
          : `Hét napja szerinti ${metricLabel}.`
      }
    >
      {rows.map((row) => {
        const avg = valueOf(row)
        const pct = maxAvg > 0 ? (avg / maxAvg) * 100 : 0
        const isTop = top != null && row.weekday === top.weekday && !row.closed
        return (
          <div key={row.weekday} className="flex items-center gap-2">
            <span
              className={cn(
                'w-[4.5rem] shrink-0 text-right text-[12px]',
                isTop ? 'font-semibold text-ink' : 'text-ink-secondary'
              )}
            >
              {row.label}
            </span>
            <div className="h-6 min-w-0 flex-1 rounded-sm bg-subtle">
              {row.closed ? null : (
                <div
                  className="h-full rounded-sm"
                  style={{
                    width: `${Math.max(pct, 3)}%`,
                    backgroundColor: isTop
                      ? FORGALOM_CHART.strong
                      : FORGALOM_CHART.mid
                  }}
                />
              )}
            </div>
            <span
              className={cn(
                'shrink-0 whitespace-nowrap text-right text-[12px] tabular-nums',
                row.closed
                  ? 'text-ink-muted'
                  : isTop
                    ? 'font-semibold text-ink'
                    : 'text-ink-secondary'
              )}
            >
              {row.closed ? 'Nincs adat' : `${compactFt(avg)} / nap`}
            </span>
          </div>
        )
      })}
      {caption ? (
        <p className="pt-1 text-[11.5px] text-ink-muted">{caption}</p>
      ) : top ? (
        <p className="pt-1 text-[11.5px] text-ink-muted">
          Legerősebb nap: {top.label} · átlag {compactFt(valueOf(top))}
          {isRevenue ? ' árbevétel' : ' bejött'}.
        </p>
      ) : null}
    </div>
  )
}
