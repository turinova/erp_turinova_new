import { cn } from '@/lib/utils'
import { FOOTCOUNTER_HOUR_LABELS } from '@/lib/footcounter/chart-tokens'
import type { FootcounterTodayHourBar } from '@/lib/footcounter/chart-types'

export function TodayHourlyChart({
  hourly,
  peakHour,
  hourLabels = FOOTCOUNTER_HOUR_LABELS,
  showPurchases = false,
  className
}: {
  hourly: FootcounterTodayHourBar[]
  peakHour?: number | null
  hourLabels?: string[]
  /** Belépő + vásárlás (OPG) — kilépő helyett. */
  showPurchases?: boolean
  className?: string
}) {
  const max = Math.max(
    1,
    ...hourly.map((h) =>
      Math.max(h.inCount, showPurchases ? h.purchaseCount ?? 0 : h.outCount)
    )
  )
  const resolvedPeak =
    peakHour ??
    hourly.reduce(
      (best, h) => (h.inCount > best.inCount ? h : best),
      hourly[0] ?? { hour: 0, inCount: 0, outCount: 0 }
    ).hour

  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex items-end gap-[3px] sm:gap-1.5">
        {hourly.map((h) => {
          const inPct = max > 0 ? (h.inCount / max) * 100 : 0
          const second = showPurchases ? h.purchaseCount ?? 0 : h.outCount
          const secondPct = max > 0 ? (second / max) * 100 : 0
          const topLabel = showPurchases
            ? h.pending
              ? '0'
              : `${h.inCount}/${second}`
            : h.pending
              ? '0'
              : String(h.inCount)
          return (
            <div
              key={h.hour}
              className="flex min-w-0 flex-1 flex-col items-center gap-1"
              title={
                showPurchases && !h.pending
                  ? `${String(h.hour).padStart(2, '0')}:00 — ${h.inCount} belépő · ${second} vásárlás`
                  : undefined
              }
            >
              <span
                className={cn(
                  'text-[10px] tabular-nums leading-none',
                  h.pending
                    ? 'text-transparent'
                    : h.hour === resolvedPeak
                      ? 'font-semibold text-ink'
                      : 'text-ink-muted'
                )}
              >
                {topLabel}
              </span>
              <div className="flex h-[104px] w-full items-end justify-center gap-[2px] sm:h-[124px]">
                {h.pending ? (
                  <div className="h-3 w-full rounded-t-sm border border-dashed border-border" />
                ) : (
                  <>
                    <div
                      className={cn(
                        'w-1/2 rounded-t-sm',
                        h.running
                          ? 'bg-[repeating-linear-gradient(135deg,#18181b_0_3px,#52525b_3px_6px)]'
                          : 'bg-ink'
                      )}
                      style={{ height: `${Math.max(inPct, 2)}%` }}
                    />
                    <div
                      className={cn(
                        'w-1/2 rounded-t-sm',
                        showPurchases ? 'bg-ink/35' : 'bg-border'
                      )}
                      style={{ height: `${Math.max(secondPct, second > 0 ? 2 : 0)}%` }}
                    />
                  </>
                )}
              </div>
              <span className="text-[10px] tabular-nums text-ink-muted">
                {h.hour}
              </span>
            </div>
          )
        })}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-ink" aria-hidden />
          Belépés
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              'size-2.5 rounded-sm',
              showPurchases ? 'bg-ink/35' : 'bg-border'
            )}
            aria-hidden
          />
          {showPurchases ? 'Vásárlás' : 'Kilépő'}
        </span>
        <span className="text-ink-muted">
          Óra · {hourLabels[0]}–{hourLabels.at(-1)}
        </span>
      </div>
    </div>
  )
}
