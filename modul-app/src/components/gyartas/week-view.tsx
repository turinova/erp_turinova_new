import Link from 'next/link'

import { StatusBadge } from '@/components/patterns/status-badge'
import { CutPanel } from '@/components/gyartas/cut-panel'
import {
  countOverdue,
  dayTotals,
  freeLabel,
  href,
  machineVars,
  meters,
  metersRound,
  pct,
  sumCut,
  sumEdge,
  weekdayDay,
  type DayPlan
} from '@/components/gyartas/gyartas-view'
import { cn } from '@/lib/utils'

/** Minden napban ugyanaz a géplista, ugyanabban a sorrendben. */
export function WeekView({
  week,
  today
}: {
  week: DayPlan[]
  today: string
}) {
  const machines = week[0]?.machines ?? []
  const line = 'border-b border-border'
  const todayBg = (d: string) => d === today && 'bg-subtle/80'

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table className="w-full min-w-[900px] table-fixed border-separate border-spacing-0 text-left">
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(
                'sticky left-0 z-10 w-[14%] bg-surface py-3.5 pl-4 pr-3 text-hint font-medium text-ink-muted',
                line
              )}
            >
              Gép
            </th>
            {week.map((d) => (
              <th
                key={d.date}
                scope="col"
                className={cn(
                  'whitespace-nowrap px-3 py-3.5 text-[13px] font-semibold',
                  line,
                  todayBg(d.date),
                  (d.date < today || d.closed) && 'text-ink-muted'
                )}
              >
                {weekdayDay(d.date)}
                {d.date === today ? (
                  <StatusBadge
                    tone="neutral"
                    variant="solid"
                    className="ml-2 align-middle"
                  >
                    Ma
                  </StatusBadge>
                ) : null}
                {d.closed ? (
                  <span className="ml-1.5 text-hint font-normal text-ink-muted">
                    zárva
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {machines.map((m, i) => (
            <tr key={m.machineId} style={machineVars(i)}>
              <th
                scope="row"
                className={cn(
                  'sticky left-0 z-10 bg-surface py-4 pl-4 pr-3 align-top font-normal',
                  line
                )}
              >
                <div className="text-[15px] font-semibold leading-7 tracking-tight text-ink">
                  {m.name}
                </div>
                <div className="text-hint leading-5 text-ink-muted tabular-nums">
                  {metersRound(m.capacityM)} m naponta
                </div>
              </th>
              {week.map((d) => {
                const c = d.machines[i]!
                const u = sumCut(c.jobs)
                const e = sumEdge(c.jobs)
                const late = countOverdue(c.jobs)
                const p = pct(u, c.capacityM)
                const past = d.date < today
                if (d.closed) {
                  return (
                    <td
                      key={d.date}
                      className={cn('px-3 py-4 align-top text-hint text-ink-muted', line, todayBg(d.date))}
                    >
                      Zárva
                    </td>
                  )
                }
                return (
                  <td
                    key={d.date}
                    className={cn('px-1 py-2 align-top', line, todayBg(d.date))}
                  >
                    <Link
                      href={href('day', d.date)}
                      aria-label={`${m.name}, ${weekdayDay(d.date)} ${p} százalék, ${c.jobs.length} munka. Nap megnyitása`}
                      className="block rounded-lg px-2 py-2.5 no-underline hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30"
                    >
                      <span
                        className={cn(
                          'block text-[1.875rem] font-semibold leading-9 tracking-tight tabular-nums',
                          (past || !c.jobs.length) && 'text-ink-muted'
                        )}
                      >
                        {p}%
                      </span>
                      <span
                        className={cn(
                          'block text-[13px]',
                          past
                            ? 'text-ink-muted'
                            : p >= 90
                              ? 'font-semibold text-danger-ink'
                              : 'font-semibold text-[var(--m-deep)]'
                        )}
                      >
                        {past
                          ? 'elmúlt nap'
                          : freeLabel(u, c.capacityM, true)}
                      </span>
                      <CutPanel
                        size="sm"
                        jobs={c.jobs}
                        capacityM={c.capacityM}
                        className={cn('my-2', past && 'opacity-50')}
                      />
                      <span className="block text-[13.5px] font-semibold leading-5 tabular-nums text-ink">
                        {c.jobs.length
                          ? `${meters(u)} m`
                          : past
                            ? 'Üres nap volt'
                            : 'Még üres'}
                      </span>
                      <span className="block min-h-[19px] text-hint text-ink-muted">
                        {c.jobs.length
                          ? `${c.jobs.length} munka${e > 0 ? `, él ${meters(e)} m` : ', nincs él'}`
                          : ''}
                      </span>
                      {late > 0 ? (
                        <span className="mt-0.5 block text-hint font-semibold tabular-nums text-danger-ink">
                          {late} késik
                        </span>
                      ) : null}
                    </Link>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th
              scope="row"
              className="sticky left-0 z-10 bg-surface py-3.5 pl-4 pr-3 align-top text-[13.5px] font-semibold text-ink"
            >
              Összesen
            </th>
            {week.map((d) => {
              const t = dayTotals(d)
              return (
                <td
                  key={d.date}
                  className={cn('px-3 py-3.5 text-[13px]', todayBg(d.date))}
                >
                  <span className="block text-lg font-semibold leading-6 tracking-tight tabular-nums text-ink">
                    {d.closed ? '—' : `${metersRound(t.used)} m`}
                  </span>
                  {!d.closed ? (
                    <span className="text-ink-muted">{t.count} munka</span>
                  ) : null}
                </td>
              )
            })}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
