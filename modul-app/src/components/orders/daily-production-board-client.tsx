'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useTransition } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { Button, buttonVariants } from '@/components/ui/button'
import { addDaysYmd, mondayOfWeek } from '@/lib/home/date'
import type {
  BoardColumn,
  BoardJob,
  DayBoardData,
  ProductionBoardData,
  WeekBoardData,
  WeekCell
} from '@/lib/orders/daily-production-board'
import { cn } from '@/lib/utils'

type Props = {
  data: ProductionBoardData
}

function formatM(n: number): string {
  return `${n.toLocaleString('hu-HU', { maximumFractionDigits: 1 })} m`
}

function formatMShort(n: number): string {
  return n.toLocaleString('hu-HU', { maximumFractionDigits: 1 })
}

function utcNoon(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0))
}

/** „Kedd, dec. 15.” */
function formatDayHeading(ymd: string): string {
  const dt = utcNoon(ymd)
  const weekday = new Intl.DateTimeFormat('hu-HU', {
    timeZone: 'UTC',
    weekday: 'long'
  }).format(dt)
  const rest = new Intl.DateTimeFormat('hu-HU', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric'
  }).format(dt)
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${rest}`
}

function formatShortDate(ymd: string): string {
  return new Intl.DateTimeFormat('hu-HU', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric'
  }).format(utcNoon(ymd))
}

function capacityTone(pct: number): 'ink' | 'warning' | 'danger' {
  if (pct > 100) return 'danger'
  if (pct >= 85) return 'warning'
  return 'ink'
}

function FillBar({
  ratio,
  tone = 'ink'
}: {
  ratio: number
  tone?: 'ink' | 'warning' | 'danger'
}) {
  const widthPct = Math.min(100, Math.max(0, ratio) * 100)
  return (
    <div
      className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-subtle"
      aria-hidden
    >
      <div
        className={cn(
          'h-full rounded-sm',
          tone === 'danger' && 'bg-danger',
          tone === 'warning' && 'bg-warning',
          tone === 'ink' && 'bg-ink'
        )}
        style={{ width: `${widthPct}%` }}
      />
    </div>
  )
}

function JobCard({ job }: { job: BoardJob }) {
  const showCustomer =
    job.customerName !== '—' &&
    job.customerName.toLowerCase() !== job.title.toLowerCase()

  return (
    <Link
      href={`/ajanlatok/${job.id}`}
      className="group block border-b border-border/80 px-3 py-2.5 no-underline transition-colors last:border-b-0 hover:bg-subtle"
    >
      <div className="flex gap-2">
        <span
          className={cn(
            'mt-1 w-[3px] shrink-0 rounded-full',
            job.overdue ? 'bg-danger' : 'bg-transparent'
          )}
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-baseline justify-between gap-2">
            <p
              className={cn(
                'min-w-0 truncate text-[13.5px] font-semibold leading-snug tracking-tight text-ink',
                job.overdue && 'text-danger-ink'
              )}
            >
              {job.title}
            </p>
            {job.cuttingM > 0 ? (
              <p className="shrink-0 text-[13px] tabular-nums tracking-tight text-ink">
                {formatMShort(job.cuttingM)}
                <span className="ml-0.5 text-hint font-normal text-ink-muted">
                  m
                </span>
              </p>
            ) : null}
          </div>
          <div className="mt-0.5 flex min-w-0 items-baseline justify-between gap-2">
            <p className="min-w-0 truncate text-hint text-ink-muted">
              {job.overdue ? (
                <span className="font-medium text-danger-ink">Késik</span>
              ) : null}
              {job.overdue && showCustomer ? ' · ' : null}
              {showCustomer ? job.customerName : null}
            </p>
            {job.edgeM > 0 ? (
              <p className="shrink-0 text-hint tabular-nums text-ink-secondary">
                él {formatMShort(job.edgeM)}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </Link>
  )
}

function DayColumn({ column }: { column: BoardColumn }) {
  const tone = capacityTone(column.pct)
  const isUnassigned = column.machineId == null
  const jobCount = column.jobs.length

  return (
    <section
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden border-r border-border bg-surface last:border-r-0',
        isUnassigned && 'bg-warning-soft/20'
      )}
    >
      <header className="shrink-0 border-b border-border px-3 py-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="truncate text-[13px] font-semibold text-ink">
            {column.machineName}
          </h2>
          <p className="shrink-0 text-hint tabular-nums text-ink-muted">
            {jobCount === 0
              ? 'üres'
              : `${jobCount} munka`}
          </p>
        </div>

        {column.limitM > 0 ? (
          <>
            <p
              className={cn(
                'mt-2 text-[1.75rem] font-semibold tabular-nums leading-none tracking-tight',
                tone === 'danger' && 'text-danger-ink',
                tone === 'warning' && 'text-warning-ink',
                tone === 'ink' && 'text-ink'
              )}
            >
              {Math.round(column.pct)}
              <span className="text-[1.125rem] font-semibold">%</span>
            </p>
            <p className="mt-1.5 text-hint tabular-nums text-ink-muted">
              {formatM(column.cuttingM)} / {formatM(column.limitM)}
              {column.edgeM > 0 ? (
                <span> · él {formatM(column.edgeM)}</span>
              ) : null}
            </p>
            <FillBar ratio={column.pct / 100} tone={tone} />
          </>
        ) : (
          <>
            <p className="mt-2 text-[1.75rem] font-semibold tabular-nums leading-none tracking-tight text-ink">
              {formatMShort(column.cuttingM)}
              <span className="text-[1.125rem] font-semibold"> m</span>
            </p>
            {column.edgeM > 0 ? (
              <p className="mt-1.5 text-hint tabular-nums text-ink-muted">
                él {formatM(column.edgeM)}
              </p>
            ) : null}
          </>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {jobCount === 0 ? (
          <p className="px-3 py-6 text-hint text-ink-muted">Nincs munka</p>
        ) : (
          column.jobs.map((job) => <JobCard key={job.id} job={job} />)
        )}
      </div>
    </section>
  )
}

function DayBoard({ data }: { data: DayBoardData }) {
  const colCount = Math.max(1, data.columns.length)
  return (
    <div
      className="grid min-h-[calc(100vh-10rem)] overflow-hidden rounded-md border border-border bg-surface"
      style={{
        gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`
      }}
    >
      {data.columns.map((col) => (
        <DayColumn key={col.machineId ?? 'unassigned'} column={col} />
      ))}
    </div>
  )
}

function WeekCellButton({
  cell,
  isToday
}: {
  cell: WeekCell
  isToday: boolean
}) {
  const tone = capacityTone(cell.pct)
  if (cell.closed) {
    return (
      <div className="flex min-h-[4.25rem] items-center justify-center px-2 text-hint text-ink-muted">
        Zárva
      </div>
    )
  }

  return (
    <Link
      href={`/gyartas?view=day&date=${cell.dateYmd}`}
      className={cn(
        'block min-h-[4.25rem] rounded-sm px-2 py-2 no-underline transition-colors hover:bg-subtle',
        isToday && 'bg-subtle',
        tone === 'danger' && 'bg-danger-soft/40'
      )}
    >
      <p
        className={cn(
          'text-[1.375rem] font-semibold tabular-nums leading-none tracking-tight',
          tone === 'danger' && 'text-danger-ink',
          tone === 'warning' && 'text-warning-ink',
          tone === 'ink' &&
            (cell.orderCount > 0 ? 'text-ink' : 'text-ink-muted')
        )}
      >
        {cell.orderCount === 0 ? '—' : `${Math.round(cell.pct)}%`}
      </p>
      {cell.orderCount > 0 ? (
        <>
          <p className="mt-1.5 text-hint tabular-nums text-ink-secondary">
            {formatM(cell.cuttingM)}
            {cell.edgeM > 0 ? (
              <span className="text-ink-muted"> · él {formatMShort(cell.edgeM)}</span>
            ) : null}
          </p>
          <p className="mt-0.5 text-hint text-ink-muted">
            {cell.orderCount} munka
          </p>
          <FillBar ratio={cell.pct / 100} tone={tone} />
        </>
      ) : (
        <p className="mt-1.5 text-hint text-ink-muted">üres</p>
      )}
    </Link>
  )
}

function WeekBoard({ data }: { data: WeekBoardData }) {
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[40rem] border-collapse text-left">
        <thead>
          <tr className="border-b border-border">
            <th className="w-36 px-3 py-2.5 text-hint font-medium text-ink-muted">
              Gép
            </th>
            {data.days.map((day) => (
              <th
                key={day.ymd}
                className={cn(
                  'px-2 py-2.5 text-center text-hint font-medium text-ink-muted',
                  day.ymd === data.todayYmd && 'text-ink'
                )}
              >
                <span className="block">{day.label}</span>
                <span className="mt-0.5 block tabular-nums text-ink-muted">
                  {day.ymd.slice(8)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr
              key={row.machineId}
              className="border-b border-border last:border-b-0"
            >
              <th className="align-top px-3 py-2.5 text-[13px] font-semibold text-ink">
                <span className="block">{row.machineName}</span>
                {row.limitM > 0 ? (
                  <span className="mt-1 block text-hint font-normal text-ink-muted tabular-nums">
                    {formatM(row.limitM)} / nap
                  </span>
                ) : null}
              </th>
              {row.cells.map((cell) => (
                <td key={cell.dateYmd} className="p-1 align-top">
                  <WeekCellButton
                    cell={cell}
                    isToday={cell.dateYmd === data.todayYmd}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {data.rows.length === 0 ? (
        <p className="px-3 py-6 text-hint text-ink-muted">Nincs aktív gép.</p>
      ) : null}
    </div>
  )
}

export function DailyProductionBoardClient({ data }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const isDay = data.view === 'day'
  const isToday = isDay
    ? data.dateYmd === data.todayYmd
    : data.mondayYmd === mondayOfWeek(data.todayYmd)

  useEffect(() => {
    const id = window.setInterval(() => {
      router.refresh()
    }, 60_000)
    return () => window.clearInterval(id)
  }, [router])

  function go(href: string) {
    startTransition(() => {
      router.push(href)
    })
  }

  const prevHref = isDay
    ? `/gyartas?view=day&date=${addDaysYmd(data.dateYmd, -1)}`
    : `/gyartas?view=week&date=${addDaysYmd(data.mondayYmd, -7)}`
  const nextHref = isDay
    ? `/gyartas?view=day&date=${addDaysYmd(data.dateYmd, 1)}`
    : `/gyartas?view=week&date=${addDaysYmd(data.mondayYmd, 7)}`
  const todayHref = isDay
    ? `/gyartas?view=day&date=${data.todayYmd}`
    : `/gyartas?view=week&date=${data.todayYmd}`

  const dateLabel = isDay
    ? formatDayHeading(data.dateYmd)
    : `${formatShortDate(data.mondayYmd)} – ${formatShortDate(data.fridayYmd)}`

  const dayLoadPct = isDay && data.totalLimitM > 0 ? data.totalPct : null
  const loadTone = dayLoadPct != null ? capacityTone(dayLoadPct) : null
  const boardOverdue = isDay ? data.boardOverdueCount : 0

  return (
    <div className="space-y-3">
      <PageHeader
        title="Napi gyártás"
        actions={
          <Link
            href="/megrendelesek"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'no-underline'
            )}
          >
            Megrendelések
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border pb-2.5">
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Előző"
            disabled={pending}
            onClick={() => go(prevHref)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending || isToday}
            onClick={() => go(todayHref)}
          >
            Ma
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="Következő"
            disabled={pending}
            onClick={() => go(nextHref)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <p className="text-[13px] font-semibold tracking-tight text-ink">
          {dateLabel}
        </p>

        <div className="flex items-center gap-0.5 rounded-md border border-border p-0.5">
          <Link
            href={`/gyartas?view=day&date=${isDay ? data.dateYmd : data.todayYmd}`}
            className={cn(
              buttonVariants({
                variant: isDay ? 'secondary' : 'ghost',
                size: 'sm'
              }),
              'no-underline'
            )}
          >
            Nap
          </Link>
          <Link
            href={`/gyartas?view=week&date=${isDay ? data.dateYmd : data.mondayYmd}`}
            className={cn(
              buttonVariants({
                variant: !isDay ? 'secondary' : 'ghost',
                size: 'sm'
              }),
              'no-underline'
            )}
          >
            Hét
          </Link>
        </div>

        <div className="ml-auto flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {isDay && boardOverdue > 0 ? (
            <p className="text-[13px] font-semibold tabular-nums text-danger-ink">
              Ma késik {boardOverdue}
            </p>
          ) : null}
          {dayLoadPct != null && loadTone ? (
            <p
              className={cn(
                'text-[1.375rem] font-semibold tabular-nums leading-none tracking-tight',
                loadTone === 'danger' && 'text-danger-ink',
                loadTone === 'warning' && 'text-warning-ink',
                loadTone === 'ink' && 'text-ink'
              )}
            >
              {Math.round(dayLoadPct)}%
            </p>
          ) : null}
          {data.overdueCount > 0 ? (
            <Link
              href="/megrendelesek?overdue=1"
              className="text-hint text-ink-muted no-underline hover:text-ink hover:underline"
            >
              Összes késés ({data.overdueCount})
            </Link>
          ) : (
            <span className="text-hint text-ink-muted">Nincs késés</span>
          )}
        </div>
      </div>

      {isDay ? <DayBoard data={data} /> : <WeekBoard data={data} />}
    </div>
  )
}
