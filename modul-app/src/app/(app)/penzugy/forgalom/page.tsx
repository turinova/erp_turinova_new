import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'

import { ForgalomDayDialog } from '@/components/finance/forgalom-day-dialog'
import { ForgalomMetricStrip } from '@/components/finance/forgalom-metric-strip'
import { ForgalomMonthStepper } from '@/components/finance/forgalom-month-stepper'
import { ForgalomToolbar } from '@/components/finance/forgalom-toolbar'
import { ForgalomTrendChart } from '@/components/finance/forgalom-trend-chart'
import { ForgalomWeekdayChart } from '@/components/finance/forgalom-weekday-chart'
import { ForgalomYearKpiStrip } from '@/components/finance/forgalom-year-kpi-strip'
import { ForgalomYearStrip } from '@/components/finance/forgalom-year-strip'
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow
} from '@/components/patterns/data-table'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { getSessionUser } from '@/lib/auth/session'
import {
  buildSeasonMonths,
  buildWeekdayProfile,
  findStrongestDay
} from '@/lib/nav/forgalom-aggregates'
import {
  MONTH_NAMES_HU,
  monthBounds,
  parseForgalomMetricMode,
  parseMonthParams,
  priorWindow,
  todayBpYmd,
  totalArbevetelNet,
  yearBounds
} from '@/lib/nav/forgalom-range'
import {
  FORGALOM_PAGE_SIZE,
  getForgalomDayDetail,
  getForgalomSummary
} from '@/lib/nav/queries'
import { getNavSettings, hasNavCredentials } from '@/lib/nav/settings'
import { formatMoneyFt } from '@/lib/sales/parse'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Forgalom'
}

type SearchParams = Promise<{
  axis?: string
  year?: string
  month?: string
  page?: string
  day?: string
  view?: string
}>

function formatSync(iso: string | null | undefined): string | null {
  if (!iso) return null
  try {
    return new Date(iso).toLocaleString('hu-HU', {
      timeZone: 'Europe/Budapest',
      dateStyle: 'short',
      timeStyle: 'short'
    })
  } catch {
    return null
  }
}

function parseDayParam(raw: string | undefined): string | null {
  if (!raw) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  return raw
}

export default async function ForgalomPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Forgalom</h1>
        <p className="text-body text-ink-secondary">Nincs aktív munkamenet.</p>
      </div>
    )
  }

  const sp = await searchParams
  const dateAxis = sp.axis === 'delivery' ? 'delivery' : 'issue'
  const view = parseForgalomMetricMode(sp.view)
  const isRevenue = view === 'arbevetel'
  const { year, month } = parseMonthParams(sp.year, sp.month)
  const page = Math.max(1, Number(sp.page) || 1)
  const dayParam = parseDayParam(sp.day)
  const period = monthBounds(year, month)
  const yearPeriod = yearBounds(year)
  const prior = priorWindow(period.from, period.to)

  const supabase = await createClient()
  if (!supabase) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Forgalom</h1>
        <p className="text-body text-danger-ink">Nincs adatbázis kapcsolat.</p>
      </div>
    )
  }

  let settings = null
  try {
    settings = await getNavSettings(supabase, user.tenantId)
  } catch {
    return (
      <div className="space-y-3">
        <PageHeader title="Forgalom" />
        <p className="rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink">
          Nem sikerült betölteni a NAV beállításokat. Futtasd a{' '}
          <code className="text-hint">20261035_nav_settings_and_forgalom.sql</code>{' '}
          migrációt.
        </p>
      </div>
    )
  }

  const configured = hasNavCredentials(settings)

  const dayInMonth =
    dayParam != null &&
    dayParam >= period.from &&
    dayParam <= period.to
      ? dayParam
      : null

  const [yearSummary, monthSummary, priorSummary, dayDetail] = configured
    ? await Promise.all([
        getForgalomSummary(supabase, user.tenantId, {
          from: yearPeriod.from,
          to: yearPeriod.to,
          dateAxis,
          page: 1
        }),
        getForgalomSummary(supabase, user.tenantId, {
          from: period.from,
          to: period.to,
          dateAxis,
          page
        }),
        getForgalomSummary(supabase, user.tenantId, {
          from: prior.from,
          to: prior.to,
          dateAxis,
          page: 1
        }),
        dayInMonth
          ? getForgalomDayDetail(supabase, user.tenantId, dayInMonth, dateAxis)
          : Promise.resolve(null)
      ])
    : [null, null, null, null]

  const season = yearSummary
    ? buildSeasonMonths(yearSummary.allDays, year)
    : []
  const weekday = monthSummary
    ? buildWeekdayProfile(monthSummary.allDays)
    : []
  const strongest = monthSummary
    ? findStrongestDay(monthSummary.allDays, view)
    : null
  const todayYmd = todayBpYmd()

  const totalPages = monthSummary
    ? Math.max(1, Math.ceil(monthSummary.totalDays / FORGALOM_PAGE_SIZE))
    : 1

  function hrefBase(extra?: Record<string, string>) {
    const q = new URLSearchParams({
      axis: dateAxis,
      year: String(year),
      month: String(month),
      page: String(page),
      view,
      ...extra
    })
    return `/penzugy/forgalom?${q.toString()}`
  }

  function hrefPage(p: number) {
    return hrefBase({ page: String(p) })
  }

  function hrefDay(day: string) {
    return hrefBase({ day })
  }

  const closeDayHref = hrefBase()

  const lastSync = formatSync(
    settings?.last_opg_sync_at || settings?.last_osa_sync_at
  )
  const monthLabel = `${year}. ${MONTH_NAMES_HU[month - 1]}`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Forgalom"
        description={
          isRevenue
            ? 'Számla nettó + nyugta nettó (27% ÁFA) — átutalásos is.'
            : 'Mennyi pénz jött be készpénzen és kártyán.'
        }
      />

      {settings?.last_error ? (
        <p
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-body text-warning-ink"
          role="status"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {settings.last_error}
        </p>
      ) : null}

      <ForgalomToolbar
        axis={dateAxis}
        year={year}
        month={month}
        view={view}
      />

      {!configured ? (
        <p className="rounded-md border border-dashed border-border bg-subtle px-4 py-8 text-body text-ink-secondary">
          Még nincs NAV adat.{' '}
          <Link href="/beallitasok/nav" className="text-ink underline">
            Állítsd be a NAV kapcsolatot
          </Link>
          , majd töltsd fel a kimenő számlákat az évre.
        </p>
      ) : (
        <>
          <ForgalomYearStrip
            months={season}
            year={year}
            selectedMonth={month}
            axis={dateAxis}
            view={view}
          />

          {yearSummary ? (
            <ForgalomYearKpiStrip
              year={year}
              summary={yearSummary}
              months={season}
              view={view}
            />
          ) : null}

          {monthSummary ? (
            <>
              <section className="rounded-md border border-border bg-surface p-3.5">
                <ForgalomMonthStepper
                  year={year}
                  month={month}
                  axis={dateAxis}
                  view={view}
                />
              </section>

              <ForgalomMetricStrip
                summary={monthSummary}
                prior={
                  priorSummary
                    ? {
                        dayRevenueGross: priorSummary.dayRevenueGross,
                        payCash: priorSummary.payCash,
                        payCard: priorSummary.payCard,
                        payTransfer: priorSummary.payTransfer,
                        invoiceNet: priorSummary.invoiceNet,
                        invoiceCount: priorSummary.invoiceCount,
                        medianBasket: priorSummary.medianBasket,
                        receiptGross: priorSummary.receiptGross,
                        receiptCount: priorSummary.receiptCount
                      }
                    : null
                }
                title={`${monthLabel} részletek`}
                view={view}
              />

              <ForgalomTrendChart
                days={monthSummary.allDays}
                view={view}
              />

              <section className="rounded-md border border-border bg-surface p-3.5 space-y-2">
                <h2 className="text-body font-semibold text-ink">Hét napja</h2>
                <p className="text-hint text-ink-secondary">
                  {isRevenue
                    ? `Átlagos árbevétel / nap · ${monthLabel}`
                    : `Átlagos bejött pénz / nap · ${monthLabel}`}
                  {strongest ? ` · legerősebb: ${strongest.day}` : ''}
                </p>
                <ForgalomWeekdayChart rows={weekday} view={view} />
              </section>

              <section className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
                  <h2 className="text-body font-semibold text-ink">
                    Napi részletek
                  </h2>
                  {lastSync ? (
                    <p className="text-hint text-ink-muted">
                      Utolsó NAV sync: {lastSync}
                    </p>
                  ) : null}
                </div>

                {monthSummary.days.every(
                  (d) => d.dayRevenueGross === 0 && d.invoiceCount === 0
                ) ? (
                  <p className="rounded-md border border-dashed border-border bg-subtle px-4 py-8 text-body text-ink-secondary">
                    Ebben a hónapban még nincs mentett forgalom. Válts másik
                    hónapra, vagy a NAV beállításokban töltsd fel a kimenő
                    számlákat ({year}).
                  </p>
                ) : (
                  <>
                    <DataTable>
                      <DataTableHead>
                        <DataTableRow>
                          <DataTableHeaderCell>Nap</DataTableHeaderCell>
                          {isRevenue ? (
                            <>
                              <DataTableHeaderCell align="right">
                                Árbevétel
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Átutalás
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Azonnali
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Számla db
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Nyugta db
                              </DataTableHeaderCell>
                            </>
                          ) : (
                            <>
                              <DataTableHeaderCell align="right">
                                Bejött
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Készpénz
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Kártya
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Nyugta db
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Számla db
                              </DataTableHeaderCell>
                              <DataTableHeaderCell align="right">
                                Kosár
                              </DataTableHeaderCell>
                            </>
                          )}
                        </DataTableRow>
                      </DataTableHead>
                      <DataTableBody>
                        {monthSummary.days.map((d) => {
                          const dayOpen = d.day === todayYmd
                          const hasActivity =
                            d.receiptCount > 0 || d.invoiceCount > 0
                          return (
                            <DataTableRow key={d.day}>
                              <DataTableCell className="tabular-nums">
                                <Link
                                  href={hrefDay(d.day)}
                                  className="whitespace-nowrap text-ink no-underline hover:underline"
                                  scroll={false}
                                >
                                  {d.day}
                                  {dayOpen ? (
                                    <span className="ml-1.5 text-hint text-ink-muted">
                                      · nap még nyitva
                                    </span>
                                  ) : null}
                                </Link>
                              </DataTableCell>
                              {isRevenue ? (
                                <>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums font-medium"
                                  >
                                    <Link
                                      href={hrefDay(d.day)}
                                      className="text-ink no-underline hover:underline"
                                      scroll={false}
                                    >
                                      {hasActivity
                                        ? formatMoneyFt(
                                            Math.round(
                                              totalArbevetelNet(
                                                d.invoiceNet,
                                                d.receiptGross
                                              )
                                            )
                                          )
                                        : '—'}
                                    </Link>
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums"
                                  >
                                    {d.payTransfer !== 0
                                      ? formatMoneyFt(d.payTransfer)
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums"
                                  >
                                    {d.dayRevenueGross !== 0
                                      ? formatMoneyFt(d.dayRevenueGross)
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="tabular-nums"
                                  >
                                    {d.invoiceCount > 0
                                      ? d.invoiceCount.toLocaleString('hu-HU')
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="tabular-nums"
                                  >
                                    {d.receiptCount > 0
                                      ? d.receiptCount.toLocaleString('hu-HU')
                                      : '—'}
                                  </DataTableCell>
                                </>
                              ) : (
                                <>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums font-medium"
                                  >
                                    <Link
                                      href={hrefDay(d.day)}
                                      className="text-ink no-underline hover:underline"
                                      scroll={false}
                                    >
                                      {hasActivity
                                        ? formatMoneyFt(d.dayRevenueGross)
                                        : '—'}
                                    </Link>
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums"
                                  >
                                    {hasActivity
                                      ? formatMoneyFt(d.payCash)
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums"
                                  >
                                    {hasActivity
                                      ? formatMoneyFt(d.payCard)
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="tabular-nums"
                                  >
                                    {d.receiptCount > 0
                                      ? d.receiptCount.toLocaleString('hu-HU')
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="tabular-nums"
                                  >
                                    {d.invoiceCount > 0
                                      ? d.invoiceCount.toLocaleString('hu-HU')
                                      : '—'}
                                  </DataTableCell>
                                  <DataTableCell
                                    align="right"
                                    className="whitespace-nowrap tabular-nums"
                                  >
                                    {d.medianBasket != null
                                      ? formatMoneyFt(
                                          Math.round(d.medianBasket)
                                        )
                                      : '—'}
                                  </DataTableCell>
                                </>
                              )}
                            </DataTableRow>
                          )
                        })}
                      </DataTableBody>
                    </DataTable>

                    <p className="flex flex-wrap items-center gap-3 text-hint text-ink-secondary">
                      <span>
                        {(page - 1) * FORGALOM_PAGE_SIZE + 1}–
                        {Math.min(
                          page * FORGALOM_PAGE_SIZE,
                          monthSummary.totalDays
                        )}{' '}
                        / {monthSummary.totalDays} nap
                      </span>
                      {page > 1 ? (
                        <Link
                          href={hrefPage(page - 1)}
                          className="text-ink underline"
                        >
                          Előző
                        </Link>
                      ) : null}
                      {page < totalPages ? (
                        <Link
                          href={hrefPage(page + 1)}
                          className="text-ink underline"
                        >
                          Következő
                        </Link>
                      ) : null}
                    </p>
                  </>
                )}
              </section>

              <ForgalomDayDialog
                detail={dayDetail}
                closeHref={closeDayHref}
              />
            </>
          ) : null}
        </>
      )}
    </div>
  )
}
