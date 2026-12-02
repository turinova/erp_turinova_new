'use client'

import Link from 'next/link'
import { useMemo } from 'react'

import { BelepokLiveIndicator } from '@/components/footcounter/belepok-live-indicator'
import {
  formatHoursLabel,
  todayDisplayRange
} from '@/lib/footcounter/open-hours'
import type { FootcounterHomeSlim } from '@/lib/footcounter/types'
import { cn } from '@/lib/utils'

function heatOpacity(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0.06
  const t = Math.min(1, value / max)
  return 0.12 + t * 0.78
}

function budapestCurrentHour(): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Budapest',
    hour: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date())
  return Number(parts.find((p) => p.type === 'hour')?.value ?? 0)
}

function budapestWeekday(): number {
  const key = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Budapest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date())
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay()
  return (dow + 6) % 7
}

export function BelepokHomeCard({ data }: { data: FootcounterHomeSlim }) {
  const range = todayDisplayRange(data.openHours, budapestWeekday())
  const hourStart = range.open
  const hourEnd = range.close
  const slice = range.closed
    ? []
    : data.hourlyIn.slice(hourStart, hourEnd + 1)
  const max = Math.max(1, ...slice, 0)
  const hasData = slice.some((v) => v > 0)
  const currentHour = budapestCurrentHour()

  const peak = useMemo(() => {
    let bestIdx = 0
    let bestVal = -1
    slice.forEach((v, i) => {
      if (v > bestVal) {
        bestVal = v
        bestIdx = i
      }
    })
    return { hour: hourStart + bestIdx, count: bestVal }
  }, [slice, hourStart])

  const hoursLabel = formatHoursLabel(hourStart, hourEnd)
  const moodEmphasize =
    data.mood === 'busy'
      ? 'success'
      : data.mood === 'quiet'
        ? null
        : data.todayIn > 0
          ? 'success'
          : null

  return (
    <section
      className="rounded-md border border-border bg-surface"
      aria-label="Belépők mai forgalom"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">Belépők</h2>
        <Link
          href="/belepok"
          className="text-hint text-ink-secondary no-underline hover:underline"
        >
          Részletek →
        </Link>
      </div>

      <div className="grid grid-cols-2 divide-x divide-border">
        <div className="min-w-0 px-3 py-3">
          <p className="truncate text-hint text-ink-secondary">Mai belépő</p>
          <p
            className={cn(
              'mt-1 whitespace-nowrap text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight',
              moodEmphasize === 'success' ? 'text-success-ink' : 'text-ink'
            )}
          >
            {data.todayIn.toLocaleString('hu-HU')}
          </p>
          <p className="mt-1 truncate text-hint text-ink-muted">
            {data.moodLabel}
          </p>
          {data.moodHint ? (
            <p className="truncate text-hint text-ink-muted">{data.moodHint}</p>
          ) : null}
        </div>
        <div className="min-w-0 px-3 py-3">
          <p className="truncate text-hint text-ink-secondary">Csúcs</p>
          <p className="mt-1 whitespace-nowrap text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight text-ink">
            {hasData ? `${String(peak.hour).padStart(2, '0')}:00` : '—'}
          </p>
          <p className="mt-1 truncate text-hint text-ink-muted">
            {hasData
              ? `${peak.count.toLocaleString('hu-HU')} belépő`
              : 'Még nincs csúcs'}
          </p>
        </div>
      </div>

      <div className="border-t border-border px-3 py-2.5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-hint text-ink-secondary">
            Napi eloszlás ({hoursLabel})
          </p>
          <BelepokLiveIndicator
            status={data.liveStatus}
            lastSeenAt={data.deviceLastSeen}
          />
        </div>
        {range.closed ? (
          <p className="py-2 text-body text-ink-secondary">
            Ma zárva van a beállított nyitvatartás szerint.
          </p>
        ) : !hasData && data.todayIn === 0 ? (
          <p className="py-2 text-body text-ink-secondary">
            Ma még nincs belépő.
          </p>
        ) : (
          <>
            <div className="flex gap-0.5 overflow-hidden rounded-sm">
              {slice.map((v, i) => {
                const hour = hourStart + i
                const isCurrent = hour === currentHour
                return (
                  <div
                    key={hour}
                    title={`${hour}:00 — ${v} belépő`}
                    className={cn(
                      'h-[22px] flex-1 rounded-[3px]',
                      isCurrent && 'ring-1 ring-ink/40 ring-offset-0'
                    )}
                    style={{
                      backgroundColor: `rgba(24, 24, 27, ${heatOpacity(v, max)})`
                    }}
                  />
                )
              })}
            </div>
            <div className="mt-0.5 flex gap-0.5">
              {slice.map((_, i) => {
                const hour = hourStart + i
                const show =
                  hour === hourStart ||
                  hour === 12 ||
                  hour === hourEnd ||
                  (hourStart < 12 && hourEnd > 12 && hour === 12)
                return (
                  <div key={hour} className="flex-1 text-center">
                    {show ? (
                      <span className="text-[10px] tabular-nums text-ink-muted">
                        {hour}
                      </span>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </section>
  )
}
