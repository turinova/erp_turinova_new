'use client'

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'

import { buttonVariants } from '@/components/ui/button'
import { href, weekdayDay, weekTitle } from '@/components/gyartas/gyartas-view'
import {
  addDaysYmd,
  fridayOfWeek,
  mondayOfWeek
} from '@/lib/home/date'
import { cn } from '@/lib/utils'

type Props = {
  view: 'day' | 'week'
  date: string
  todayYmd: string
  prevDate: string
  nextDate: string
  title: string
}

export function GyartasHeader(p: Props) {
  const isToday =
    p.view === 'day'
      ? p.date === p.todayYmd
      : mondayOfWeek(p.date) === mondayOfWeek(p.todayYmd)

  const arrow = cn(
    buttonVariants({ variant: 'secondary', size: 'md' }),
    'size-9 shrink-0 p-0 no-underline'
  )
  const tab = (on: boolean) =>
    cn(
      'rounded-md px-3.5 py-1.5 text-[13px] no-underline transition-colors',
      on
        ? 'bg-surface font-semibold text-ink shadow-sm'
        : 'text-ink-muted hover:text-ink'
    )

  return (
    <header className="-mx-4 border-b border-border bg-app px-4 py-3 md:-mx-6 md:px-6">
      <div
        className="flex flex-wrap items-center gap-x-3 gap-y-2"
        role="group"
        aria-label="Nap és hét választása"
      >
        <h1 className="min-w-0 shrink text-[1.25rem] font-semibold tracking-tight text-ink sm:text-[1.5rem] sm:leading-8">
          {p.title}
        </h1>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!isToday ? (
            <Link
              href={href(p.view, p.todayYmd)}
              className={cn(
                buttonVariants({ variant: 'primary', size: 'sm' }),
                'no-underline'
              )}
            >
              Ma
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: 'secondary', size: 'sm' }),
                'pointer-events-none opacity-60'
              )}
              aria-current="date"
            >
              Ma
            </span>
          )}

          <div className="flex items-center gap-1">
            <Link
              href={href(p.view, p.prevDate)}
              aria-label={p.view === 'week' ? 'Előző hét' : 'Előző nap'}
              title={p.view === 'week' ? 'Előző hét' : 'Előző nap'}
              className={arrow}
            >
              <ChevronLeft className="size-4" />
            </Link>

            <DateJump
              view={p.view}
              date={p.date}
              todayYmd={p.todayYmd}
            />

            <Link
              href={href(p.view, p.nextDate)}
              aria-label={p.view === 'week' ? 'Következő hét' : 'Következő nap'}
              title={p.view === 'week' ? 'Következő hét' : 'Következő nap'}
              className={arrow}
            >
              <ChevronRight className="size-4" />
            </Link>
          </div>

          <nav
            aria-label="Nézet"
            className="flex rounded-md bg-subtle p-0.5"
          >
            <Link
              href={href('day', p.date)}
              aria-current={p.view === 'day' ? 'page' : undefined}
              className={tab(p.view === 'day')}
            >
              Nap
            </Link>
            <Link
              href={href('week', p.date)}
              aria-current={p.view === 'week' ? 'page' : undefined}
              className={tab(p.view === 'week')}
            >
              Hét
            </Link>
          </nav>
        </div>
      </div>
    </header>
  )
}

function DateJump({
  view,
  date,
  todayYmd
}: {
  view: 'day' | 'week'
  date: string
  todayYmd: string
}) {
  const [open, setOpen] = useState(false)
  const [previewMonday, setPreviewMonday] = useState(() => mondayOfWeek(date))
  const rootRef = useRef<HTMLDivElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (open) setPreviewMonday(mondayOfWeek(date))
  }, [open, date])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const days = [0, 1, 2, 3, 4].map((i) => addDaysYmd(previewMonday, i))
  const friday = fridayOfWeek(previewMonday)

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Dátum választása"
        title="Dátum választása"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          buttonVariants({ variant: 'secondary', size: 'md' }),
          'size-9 p-0'
        )}
      >
        <CalendarDays className="size-4" />
      </button>
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Dátum választása"
          className="absolute right-0 top-full z-30 mt-1.5 w-[min(100vw-2rem,20rem)] rounded-lg border border-border bg-surface p-3 shadow-md sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Előző hét a naptárban"
              onClick={() => setPreviewMonday((m) => addDaysYmd(m, -7))}
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'size-8 p-0'
              )}
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-[13px] font-semibold text-ink">
              {weekTitle(previewMonday, friday)}
            </span>
            <button
              type="button"
              aria-label="Következő hét a naptárban"
              onClick={() => setPreviewMonday((m) => addDaysYmd(m, 7))}
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'size-8 p-0'
              )}
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {days.map((ymd) => {
              const on = view === 'day' && ymd === date
              const isToday = ymd === todayYmd
              return (
                <Link
                  key={ymd}
                  href={href('day', ymd)}
                  onClick={() => setOpen(false)}
                  aria-current={on ? 'date' : undefined}
                  className={cn(
                    'flex flex-col items-center rounded-md px-1 py-2 text-center no-underline',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
                    on
                      ? 'bg-ink text-white'
                      : isToday
                        ? 'bg-subtle font-semibold text-ink'
                        : 'text-ink hover:bg-subtle'
                  )}
                >
                  <span className="text-[11px] opacity-80">
                    {weekdayDay(ymd).split(' ')[0]}
                  </span>
                  <span className="text-[15px] font-semibold tabular-nums">
                    {Number(ymd.slice(8, 10))}
                  </span>
                </Link>
              )
            })}
          </div>
          <Link
            href={href('week', previewMonday)}
            onClick={() => setOpen(false)}
            className={cn(
              buttonVariants({
                variant: view === 'week' ? 'primary' : 'secondary',
                size: 'sm'
              }),
              'mt-2 w-full no-underline'
            )}
          >
            Egész hét
          </Link>
          <p className="mt-2 text-hint text-ink-muted">
            Nap = napi board. Egész hét = heti rács.
          </p>
        </div>
      ) : null}
    </div>
  )
}
