'use client'

import { cn } from '@/lib/utils'
import {
  isJobDone,
  meters,
  sumCut,
  type GyartasJob
} from '@/components/gyartas/gyartas-view'

type Props = {
  jobs: GyartasJob[]
  capacityM: number
  /** lg: napi nézet, kattintható. sm: heti cella. */
  size: 'lg' | 'sm'
  selectedId?: string | null
  onSelect?: (id: string) => void
  className?: string
}

function jobHint(j: GyartasJob) {
  const parts = [
    j.title,
    `${meters(j.cutM)} m`,
    j.edgeM > 0 ? `él ${meters(j.edgeM)} m` : null,
    j.overdue ? 'késik' : null,
    j.missingIssue ? 'nincs kiadva' : null,
    isJobDone(j.status)
      ? j.status === 'ready'
        ? 'kész'
        : 'átadva'
      : null
  ].filter(Boolean)
  return parts.join(', ')
}

/**
 * A gép napja egy tábla: szelet = munka fm, tint = szabad.
 * Túlterhelésnél a skála a teljes beosztás; a kapacitást danger vonal jelöli.
 * Késő munka: danger felső csík (nem szín-only).
 */
export function CutPanel({
  jobs,
  capacityM,
  size,
  selectedId,
  onSelect,
  className
}: Props) {
  const used = sumCut(jobs)
  const free = Math.max(0, capacityM - used)
  const scale = Math.max(capacityM, used) || 1
  const over = used > capacityM + 0.05
  const sorted = [...jobs].sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
    return b.cutM - a.cutM
  })

  return (
    <div
      className={cn(
        'relative flex',
        size === 'lg'
          ? 'h-12 gap-[3px] sm:h-[104px] sm:gap-[5px]'
          : 'h-11 gap-[3px]',
        className
      )}
      {...(size === 'sm' ? { 'aria-hidden': true } : {})}
    >
      {sorted.map((j) => {
        const share = (j.cutM / scale) * 100
        const style = { flex: `${j.cutM} 1 0%` }
        const done = isJobDone(j.status)
        if (size === 'sm') {
          return (
            <span
              key={j.id}
              style={style}
              title={j.overdue ? 'Késik' : undefined}
              className={cn(
                'relative min-w-0 overflow-hidden rounded-sm bg-[var(--m-solid)]',
                done && 'opacity-45'
              )}
            >
              {j.overdue ? (
                <span
                  aria-hidden
                  className="absolute inset-x-0 top-0 h-1 bg-danger"
                />
              ) : null}
            </span>
          )
        }

        const on = selectedId === j.id
        const hint = jobHint(j)
        return (
          <button
            key={j.id}
            type="button"
            style={style}
            title={hint}
            aria-label={hint}
            aria-pressed={on}
            onClick={() => onSelect?.(j.id)}
            className={cn(
              'relative flex min-w-0 flex-col overflow-hidden rounded-md bg-[var(--m-solid)] text-left text-[var(--m-ink)] sm:rounded-lg',
              'transition-opacity duration-150 motion-reduce:transition-none',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
              done && 'opacity-55',
              selectedId && !on && 'opacity-35'
            )}
          >
            {j.overdue ? (
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 z-[1] h-1.5 bg-danger sm:h-2"
              />
            ) : null}
            <span
              className={cn(
                'flex min-h-0 w-full flex-1 flex-col justify-center',
                share >= 6 && 'px-2 sm:pb-1.5 sm:pr-0.5 sm:pt-2.5'
              )}
            >
              {share >= 12 ? (
                <span className="hidden truncate text-[13px] font-medium sm:block">
                  {j.title}
                </span>
              ) : null}
              {share >= 6 ? (
                <span
                  className={cn(
                    'whitespace-nowrap font-semibold tracking-tight sm:mt-auto sm:leading-7',
                    share >= 14 ? 'block text-[15px]' : 'hidden sm:block',
                    share >= 12 ? 'sm:text-2xl sm:leading-7' : 'sm:text-[15px]'
                  )}
                >
                  {meters(j.cutM)}
                  {share >= 20 && j.edgeM > 0 ? (
                    <span className="ml-2 hidden text-[13px] font-medium tracking-normal sm:inline">
                      él {meters(j.edgeM)}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </span>
            {j.edgeM > 0 ? (
              <span
                aria-hidden
                className="h-1.5 w-full flex-none bg-ink sm:h-[9px]"
              />
            ) : null}
          </button>
        )
      })}
      {free > 0 ? (
        <span
          style={{ flex: `${free} 1 0%` }}
          className="min-w-0 rounded-md bg-[var(--m-tint)] sm:rounded-lg"
        />
      ) : null}
      {over ? (
        <span
          aria-hidden
          style={{ left: `${(capacityM / scale) * 100}%` }}
          className="pointer-events-none absolute -inset-y-1.5 w-1 -translate-x-1/2 rounded-full bg-danger ring-2 ring-surface"
        />
      ) : null}
    </div>
  )
}
