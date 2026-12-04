import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'

import { ForgalomBoltDrivers } from '@/components/finance/forgalom-bolt-drivers'
import { ForgalomHourHeatmap } from '@/components/finance/forgalom-hour-heatmap'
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
  buildBoltDrivers,
  buildHourHeatmap,
  buildSeasonMonths,
  buildWeekdayProfile,
  findStrongestDay
} from '@/lib/nav/forgalom-aggregates'
import {
  MONTH_NAMES_HU,
  avgBasket,
  monthBounds,
  parseMonthParams,
  priorWindow,
  todayBpYmd,
  yearBounds
} from '@/lib/nav/forgalom-range'
import {
  FORGALOM_PAGE_SIZE,
  getForgalomSummary,
  listOpgReceiptsForHeatmap
} from '@/lib/nav/queries'
import { getNavSettings, hasNavCredentials } from '@/lib/nav/settings'
import { formatMoneyFt } from '@/lib/sales/parse'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Bizonylati forgalom'
}

type SearchParams = Promise<{
  axis?: string
  year?: string
  month?: string
  page?: string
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

export default async function ForgalomPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Bizonylati forgalom</h1>
        <p className="text-body text-ink-secondary">Nincs aktív munkamenet.</p>
      </div>
    )
  }

  const sp = await searchParams
  const dateAxis = sp.axis === 'delivery' ? 'delivery' : 'issue'
  const { year, month } = parseMonthParams(sp.year, sp.month)
  const page = Math.max(1, Number(sp.page) || 1)
  const period = monthBounds(year, month)
  const yearPeriod = yearBounds(year)
  const prior = priorWindow(period.from, period.to)

  const supabase = await createClient()
  if (!supabase) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Bizonylati forgalom</h1>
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
        <PageHeader title="Bizonylati forgalom" />
        <p className="rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink">
          Nem sikerült betölteni a NAV beállításokat. Futtasd a{' '}
          <code className="text-hint">20261035_nav_settings_and_forgalom.sql</code>{' '}
          migrációt.
        </p>
      </div>
    )
  }

  const configured = hasNavCredentials(settings)

  const [yearSummary, monthSummary, priorSummary, heatReceipts] = configured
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
        listOpgReceiptsForHeatmap(
          supabase,
          user.tenantId,
          period.from,
          period.to
        )
      ])
    : [null, null, null, []]

  const season = yearSummary
    ? buildSeasonMonths(yearSummary.allDays, year)
    : []
  const weekday = monthSummary
    ? buildWeekdayProfile(monthSummary.allDays)
    : []
  const strongest = monthSummary
    ? findStrongestDay(monthSummary.allDays)
    : null
  const heatmap = buildHourHeatmap(heatReceipts)
  const boltDrivers =
    monthSummary != null
      ? buildBoltDrivers(
          monthSummary,
          priorSummary
            ? {
                receiptGross: priorSummary.receiptGross,
                receiptCount: priorSummary.receiptCount,
                medianBasket: priorSummary.medianBasket
              }
            : null
        )
      : null
  const todayYmd = todayBpYmd()

  const totalPages = monthSummary
    ? Math.max(1, Math.ceil(monthSummary.totalDays / FORGALOM_PAGE_SIZE))
    : 1

  function hrefPage(p: number) {
    const q = new URLSearchParams({
      axis: dateAxis,
      year: String(year),
      month: String(month),
      page: String(p)
    })
    return `/penzugy/forgalom?${q.toString()}`
  }

  const lastSync = formatSync(
    settings?.last_opg_sync_at || settings?.last_osa_sync_at
  )
  const monthLabel = `${year}. ${MONTH_NAMES_HU[month - 1]}`

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bizonylati forgalom"
        description="Éves havi kép felül — alatta a kiválasztott hónap részletei."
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

      <ForgalomToolbar axis={dateAxis} year={year} month={month} />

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
          />

          {yearSummary ? (
            <ForgalomYearKpiStrip
              year={year}
              summary={yearSummary}
              months={season}
            />
          ) : null}

          {monthSummary ? (
            <>
              <section className="rounded-md border border-border bg-surface p-3.5">
                <ForgalomMonthStepper
                  year={year}
                  month={month}
                  axis={dateAxis}
                />
              </section>

              <ForgalomMetricStrip
                summary={monthSummary}
                prior={
                  priorSummary
                    ? {
                        receiptGross: priorSummary.receiptGross,
                        receiptCount: priorSummary.receiptCount,
                        medianBasket: priorSummary.medianBasket,
                        payCash: priorSummary.payCash,
                        payCard: priorSummary.payCard,
                        invoiceNet: priorSummary.invoiceNet
                      }
                    : null
                }
                title={`${monthLabel} részletek`}
              />

              {boltDrivers ? (
                <ForgalomBoltDrivers drivers={boltDrivers} />
              ) : null}

              <ForgalomTrendChart days={monthSummary.allDays} />

              <section className="rounded-md border border-border bg-surface p-3.5 space-y-2">
                <h2 className="text-body font-semibold text-ink">Hét napja</h2>
                <p className="text-hint text-ink-secondary">
                  Átlagos bolti forgalom naponta · {monthLabel}
                  {strongest
                    ? ` · legerősebb: ${strongest.day}`
                    : ''}
                </p>
                <ForgalomWeekdayChart rows={weekday} />
              </section>

              <section className="rounded-md border border-border bg-surface p-3.5 space-y-2">
                <h2 className="text-body font-semibold text-ink">
                  Hét napja × óra (bolt)
                </h2>
                <p className="text-hint text-ink-secondary">
                  Átlagos nyugta-bruttó óránként · csak pénztárgép · helyi idő
                  7–19
                </p>
                <ForgalomHourHeatmap rows={heatmap} />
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
                  (d) => d.receiptGross === 0 && d.invoiceCount === 0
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
                          <DataTableHeaderCell align="right">
                            Bolt bruttó
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Nyugta db
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Átlagos kosár
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            KP %
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Számla nettó
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Számla db
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Sztornó
                          </DataTableHeaderCell>
                        </DataTableRow>
                      </DataTableHead>
                      <DataTableBody>
                        {monthSummary.days.map((d) => {
                          const payTotal = d.payCash + d.payCard
                          const kp =
                            payTotal > 0
                              ? `${Math.round((d.payCash / payTotal) * 100)}%`
                              : '—'
                          const dayBasket = avgBasket(
                            d.receiptGross,
                            d.receiptCount
                          )
                          const storno =
                            d.receiptStorno > 0 || d.invoiceStornoNet > 0
                          const dayOpen = d.day === todayYmd
                          return (
                            <DataTableRow key={d.day}>
                              <DataTableCell className="tabular-nums">
                                <span className="whitespace-nowrap">
                                  {d.day}
                                  {dayOpen ? (
                                    <span className="ml-1.5 text-hint text-ink-muted">
                                      · nap még nyitva
                                    </span>
                                  ) : null}
                                </span>
                              </DataTableCell>
                              <DataTableCell
                                align="right"
                                className="whitespace-nowrap tabular-nums font-medium"
                              >
                                {formatMoneyFt(d.receiptGross)}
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
                                className="whitespace-nowrap tabular-nums"
                              >
                                {dayBasket != null
                                  ? formatMoneyFt(Math.round(dayBasket))
                                  : '—'}
                              </DataTableCell>
                              <DataTableCell
                                align="right"
                                className="tabular-nums"
                              >
                                {kp}
                              </DataTableCell>
                              <DataTableCell
                                align="right"
                                className="whitespace-nowrap tabular-nums"
                              >
                                {formatMoneyFt(d.invoiceNet)}
                              </DataTableCell>
                              <DataTableCell
                                align="right"
                                className="tabular-nums"
                              >
                                {d.invoiceCount}
                              </DataTableCell>
                              <DataTableCell
                                align="right"
                                className={
                                  storno
                                    ? 'whitespace-nowrap tabular-nums text-warning-ink'
                                    : 'tabular-nums text-ink-muted'
                                }
                              >
                                {storno
                                  ? `${d.receiptStorno} ny. / ${formatMoneyFt(d.invoiceStornoNet)}`
                                  : '—'}
                              </DataTableCell>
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
            </>
          ) : null}
        </>
      )}
    </div>
  )
}
