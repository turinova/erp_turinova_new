import { FORGALOM_CHART } from '@/lib/nav/chart-tokens'
import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomWeekdayRow } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

export function ForgalomWeekdayChart({
  rows,
  caption
}: {
  rows: ForgalomWeekdayRow[]
  caption?: string
}) {
  const maxAvg = Math.max(1, ...rows.map((r) => r.avgBolt))
  const open = rows.filter((r) => !r.closed)
  const top = open.reduce<(typeof open)[0] | null>((best, r) => {
    if (!best || r.avgBolt > best.avgBolt) return r
    return best
  }, null)

  if (open.length === 0) {
    return (
      <p className="py-8 text-center text-body text-ink-secondary">
        Még nincs elég nap a heti profilhoz. Frissítsd a NAV adatokat.
      </p>
    )
  }

  return (
    <div
      className="min-w-0 space-y-1.5"
      role="img"
      aria-label={
        top
          ? `Hét napja szerinti átlagos napi árbevétel. Legerősebb: ${top.label}.`
          : 'Hét napja szerinti átlagos napi árbevétel.'
      }
    >
      {rows.map((row) => {
        const pct = maxAvg > 0 ? (row.avgBolt / maxAvg) * 100 : 0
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
              {row.closed ? 'Nincs adat' : `${compactFt(row.avgBolt)} / nap`}
            </span>
          </div>
        )
      })}
      {caption ? (
        <p className="pt-1 text-[11.5px] text-ink-muted">{caption}</p>
      ) : top ? (
        <p className="pt-1 text-[11.5px] text-ink-muted">
          Legerősebb bolti nap: {top.label} · átlag {compactFt(top.avgBolt)}.
        </p>
      ) : null}
    </div>
  )
}
