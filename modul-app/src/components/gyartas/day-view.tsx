'use client'

import Link from 'next/link'
import { useState } from 'react'

import { CutPanel } from '@/components/gyartas/cut-panel'
import { EdgeBadge, EdgeLegend } from '@/components/gyartas/edge-badge'
import {
  countOverdue,
  dayTotals,
  freeLabel,
  href,
  isJobDone,
  jobStatusLabel,
  machineVars,
  meters,
  pct,
  sumCut,
  sumEdge,
  weekdayDay,
  weekdayShort,
  type DayPlan,
  type MachineDay
} from '@/components/gyartas/gyartas-view'
import { cn } from '@/lib/utils'

export function DayStrip({
  week,
  selected,
  today
}: {
  week: DayPlan[]
  selected: string
  today: string
}) {
  return (
    <nav
      aria-label="A hét napjai"
      className="grid grid-cols-5 gap-1.5 sm:gap-2"
    >
      {week.map((d) => {
        const t = dayTotals(d)
        const on = d.date === selected
        const full = weekdayDay(d.date)
        return (
          <Link
            key={d.date}
            href={href('day', d.date)}
            aria-current={on ? 'date' : undefined}
            aria-label={`${full}, ${t.pct} százalék${d.date === today ? ', ma' : ''}${d.closed ? ', zárva' : ''}`}
            className={cn(
              'flex flex-col gap-1.5 rounded-lg px-2 py-2.5 no-underline sm:px-3 sm:py-2.5',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
              d.closed && !on && 'opacity-50',
              on
                ? 'bg-ink text-white'
                : d.date < today
                  ? 'bg-subtle text-ink-muted'
                  : 'bg-surface text-ink hover:bg-subtle'
            )}
          >
            <span className="flex flex-col whitespace-nowrap text-[12.5px] sm:flex-row sm:items-baseline sm:justify-between sm:text-[13px]">
              <span className="font-semibold">
                <span className="lg:hidden">{weekdayShort(d.date)}</span>
                <span className="hidden lg:inline">{full}</span>
              </span>
              <span className="text-[17px] font-semibold leading-6 tracking-tight tabular-nums sm:text-xl">
                {d.closed ? '—' : `${t.pct}%`}
              </span>
            </span>
            <span
              className={cn(
                'h-1 overflow-hidden rounded-full',
                on ? 'bg-white/20' : 'bg-ink/10'
              )}
            >
              <span
                style={{ width: `${d.closed ? 0 : Math.min(100, t.pct)}%` }}
                className={cn(
                  'block h-full rounded-full',
                  on ? 'bg-success' : 'bg-ink/50'
                )}
              />
            </span>
          </Link>
        )
      })}
    </nav>
  )
}

export function DayView({ day }: { day: DayPlan }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState(0)
  const [onlyLate, setOnlyLate] = useState(false)
  const toggle = (id: string) => setSelected((s) => (s === id ? null : id))
  const dayLate = day.machines.reduce((n, m) => n + countOverdue(m.jobs), 0)

  if (day.closed) {
    return (
      <p className="rounded-lg border border-border bg-surface px-4 py-8 text-[13.5px] text-ink-muted">
        Ez a nap zárva van a munkanaptár szerint.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <section
        role="region"
        aria-label="Gépek terhelése"
        className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 sm:gap-5 sm:px-5 sm:py-5"
      >
        {day.machines.map((m, i) => {
          const used = sumCut(m.jobs)
          const loadPct = pct(used, m.capacityM)
          const late = countOverdue(m.jobs)
          return (
            <div
              key={m.machineId}
              style={machineVars(i)}
              className="grid items-center gap-x-5 gap-y-1.5 sm:grid-cols-[148px_minmax(0,1fr)]"
            >
              <div className="flex flex-wrap items-baseline gap-x-1.5 sm:block">
                <div className="flex flex-wrap items-baseline gap-x-2 text-[13.5px] font-semibold leading-5 text-ink">
                  <span>{m.name}</span>
                  {late > 0 ? (
                    <span className="text-hint font-semibold tabular-nums text-danger-ink">
                      {late} késik
                    </span>
                  ) : null}
                </div>
                <div className="text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums text-ink sm:text-[2.5rem] sm:leading-[2.75rem]">
                  {loadPct}%
                </div>
                <div
                  className={cn(
                    'ml-auto text-[13.5px] font-semibold sm:ml-0 sm:mt-1',
                    loadPct >= 90
                      ? 'text-danger-ink'
                      : 'text-[var(--m-deep)]'
                  )}
                >
                  {freeLabel(used, m.capacityM)}
                </div>
              </div>
              <CutPanel
                size="lg"
                jobs={m.jobs}
                capacityM={m.capacityM}
                selectedId={selected}
                onSelect={toggle}
              />
            </div>
          )
        })}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <EdgeLegend />
          {dayLate > 0 ? (
            <button
              type="button"
              aria-pressed={onlyLate}
              onClick={() => setOnlyLate((v) => !v)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-[13px] font-semibold tabular-nums',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
                onlyLate
                  ? 'bg-danger-soft text-danger-ink'
                  : 'text-danger-ink hover:bg-danger-soft/60'
              )}
            >
              {onlyLate ? 'Összes munka' : `Csak késők (${dayLate})`}
            </button>
          ) : null}
        </div>
      </section>

      <div
        className="grid grid-cols-3 gap-1.5 md:hidden"
        role="group"
        aria-label="Gép választása"
      >
        {day.machines.map((m, i) => (
          <button
            key={m.machineId}
            type="button"
            style={machineVars(i)}
            aria-pressed={tab === i}
            onClick={() => setTab(i)}
            className={cn(
              'h-10 rounded-md text-[13px] font-semibold',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
              tab === i
                ? 'bg-[var(--m-solid)] text-[var(--m-ink)]'
                : 'border border-border bg-surface text-ink'
            )}
          >
            {m.name}
          </button>
        ))}
      </div>

      <section
        aria-label="Munkák gépenként"
        className="grid items-start gap-3 md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))]"
      >
        {day.machines.map((m, i) => (
          <JobList
            key={m.machineId}
            machine={m}
            index={i}
            selected={selected}
            onlyLate={onlyLate}
            className={cn(tab !== i && 'hidden md:block')}
          />
        ))}
      </section>
    </div>
  )
}

function JobList({
  machine,
  index,
  selected,
  onlyLate,
  className
}: {
  machine: MachineDay
  index: number
  selected: string | null
  onlyLate: boolean
  className?: string
}) {
  const late = countOverdue(machine.jobs)
  const jobs = [...machine.jobs]
    .filter((j) => !onlyLate || j.overdue)
    .sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
      return b.cutM - a.cutM
    })
  return (
    <div style={machineVars(index)} className={className}>
      <div className="flex items-center justify-between gap-2 px-0.5 pb-2.5 pt-1 text-[12.5px] font-medium text-ink-muted">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold leading-6 tracking-tight text-ink">
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-sm bg-[var(--m-solid)]"
          />
          {machine.name}
          {late > 0 ? (
            <span className="text-hint font-semibold tabular-nums text-danger-ink">
              {late} késik
            </span>
          ) : null}
        </h2>
        <span className="tabular-nums">
          {jobs.length} munka
          {sumEdge(jobs) > 0 ? `, él ${meters(sumEdge(jobs))} m` : ''}
        </span>
      </div>
      {machine.jobs.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-3 py-3.5 text-[13.5px] text-ink-muted">
          Erre a napra nincs munka, {meters(machine.capacityM)} m szabad.
        </p>
      ) : jobs.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface px-3 py-3.5 text-[13.5px] text-ink-muted">
          Nincs késő munka ezen a gépen.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {jobs.map((j) => {
            const showCustomer =
              j.customer !== '—' &&
              j.customer.toLowerCase() !== j.title.toLowerCase()
            const done = isJobDone(j.status)
            const doneLabel = jobStatusLabel(j.status)
            return (
              <li key={j.id}>
                <Link
                  href={`/ajanlatok/${j.id}`}
                  aria-current={selected === j.id ? 'true' : undefined}
                  className={cn(
                    'flex min-h-[64px] w-full items-center justify-between gap-3 rounded-lg border bg-surface px-3 py-2 no-underline',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
                    selected === j.id
                      ? 'border-[var(--m-solid)] ring-1 ring-inset ring-[var(--m-solid)]'
                      : 'border-border hover:border-ink/25',
                    j.overdue && 'border-danger/40 bg-danger-soft/40',
                    done && !j.overdue && 'opacity-70'
                  )}
                >
                  <span className="min-w-0">
                    <span
                      className={cn(
                        'block truncate text-[13.5px] font-semibold leading-5 text-ink',
                        j.overdue && 'text-danger-ink'
                      )}
                    >
                      {j.title}
                    </span>
                    {j.overdue ? (
                      <span className="mt-0.5 block text-hint font-medium text-danger-ink">
                        Késik
                        {showCustomer ? ` · ${j.customer}` : ''}
                      </span>
                    ) : j.missingIssue ? (
                      <span className="mt-0.5 block text-hint font-medium text-warning-ink">
                        Nincs kiadva
                        {showCustomer ? ` · ${j.customer}` : ''}
                      </span>
                    ) : doneLabel ? (
                      <span className="mt-0.5 block text-hint font-medium text-ink-muted">
                        {doneLabel}
                        {showCustomer ? ` · ${j.customer}` : ''}
                      </span>
                    ) : showCustomer ? (
                      <span className="mt-0.5 block truncate text-hint text-ink-muted">
                        {j.customer}
                      </span>
                    ) : null}
                    <EdgeBadge edgeM={j.edgeM} />
                  </span>
                  <span className="flex-none text-[1.375rem] font-semibold leading-7 tracking-tight tabular-nums text-ink">
                    {meters(j.cutM)}
                    <span className="text-[13px] font-medium tracking-normal text-ink-muted">
                      {' '}
                      m
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
