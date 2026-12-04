import type { CSSProperties } from 'react'

import { FORGALOM_CHART } from '@/lib/nav/chart-tokens'
import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomHeatRow } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

function heatStyle(value: number, max: number): CSSProperties {
  if (value <= 0 || max <= 0) {
    return { backgroundColor: FORGALOM_CHART.empty, color: '#A3A3A3' }
  }
  const t = Math.min(1, value / max)
  const alpha = 0.1 + t * 0.85
  return {
    backgroundColor: `rgba(24, 24, 27, ${alpha})`,
    color: t > 0.45 ? '#fff' : '#18181B'
  }
}

export function ForgalomHourHeatmap({
  rows,
  hourStart = 7,
  hourEnd = 19
}: {
  rows: ForgalomHeatRow[]
  hourStart?: number
  hourEnd?: number
}) {
  const hours = Array.from(
    { length: hourEnd - hourStart + 1 },
    (_, i) => hourStart + i
  )
  const max = Math.max(1, ...rows.flatMap((r) => r.cells.map((c) => c.value)))
  const empty = rows.every((r) => r.total <= 0)

  let peak = { label: '', hour: -1, value: 0 }
  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.value > peak.value) {
        peak = { label: row.label, hour: cell.hour, value: cell.value }
      }
    }
  }

  if (empty) {
    return (
      <p className="py-8 text-center text-body text-ink-secondary">
        Nincs órás bolti adat. A heatmap a pénztárgép nyugták idejéből épül —
        OPG sync után jelenik meg (~14 napos NAV ablak).
      </p>
    )
  }

  return (
    <div className="min-w-0">
      <div className="overflow-x-auto">
        <div
          className="min-w-[560px]"
          role="img"
          aria-label={
            peak.value > 0
              ? `Bolti forgalom hét napja és óra szerint. Csúcs: ${peak.label} ${peak.hour} óra.`
              : 'Bolti forgalom hét napja és óra szerint.'
          }
        >
          <div className="flex items-center gap-1 pl-[72px] pr-2">
            {hours.map((h) => (
              <span
                key={h}
                className="flex-1 text-center text-[10.5px] tabular-nums text-ink-muted"
              >
                {h}
              </span>
            ))}
          </div>
          <div className="mt-1 space-y-1">
            {rows.map((row) => (
              <div key={row.weekday} className="flex items-center gap-1">
                <span
                  className={cn(
                    'w-[72px] shrink-0 pr-2 text-right text-[11.5px]',
                    row.weekday === 4
                      ? 'font-semibold text-ink'
                      : 'text-ink-secondary'
                  )}
                >
                  {row.label}
                </span>
                {row.cells.map((cell) => {
                  const isPeak =
                    peak.value > 0 &&
                    row.label === peak.label &&
                    cell.hour === peak.hour
                  return (
                    <span
                      key={cell.hour}
                      title={`${row.label} ${cell.hour}:00 — átlag ${compactFt(cell.value)}`}
                      className={cn(
                        'flex h-8 flex-1 items-center justify-center rounded-sm text-[10px] font-medium tabular-nums',
                        isPeak && 'ring-1 ring-ink'
                      )}
                      style={heatStyle(cell.value, max)}
                    >
                      {cell.value > 0
                        ? cell.value >= 1_000_000
                          ? `${(cell.value / 1_000_000).toFixed(1)}M`
                          : cell.value >= 1000
                            ? `${Math.round(cell.value / 1000)}k`
                            : String(Math.round(cell.value))
                        : ''}
                    </span>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      {peak.value > 0 ? (
        <p className="mt-2 text-[11.5px] text-ink-muted">
          Csúcs: {peak.label} {peak.hour}:00 körül · átlag{' '}
          {compactFt(peak.value)} / nap (csak bolti nyugta).
        </p>
      ) : null}
    </div>
  )
}
