import type { Metadata } from 'next'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'

import { BejovoKpiStrip } from '@/components/finance/bejovo-kpi-strip'
import { BejovoSuppliersTable } from '@/components/finance/bejovo-suppliers-table'
import { BejovoTrendChart } from '@/components/finance/bejovo-trend-chart'
import { BejovoYearStrip } from '@/components/finance/bejovo-year-strip'
import { ForgalomMonthStepper } from '@/components/finance/forgalom-month-stepper'
import { ForgalomToolbar } from '@/components/finance/forgalom-toolbar'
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
  MONTH_NAMES_HU,
  monthBounds,
  parseMonthParams,
  priorWindow,
  yearBounds
} from '@/lib/nav/forgalom-range'
import {
  BEJOVO_PAGE_SIZE,
  buildBejovoExecMetrics,
  buildBejovoSeasonMonths,
  countNewInboundSuppliers,
  getBejovoNetTotal,
  getBejovoSummary,
  getOutboundNetTotal
} from '@/lib/nav/inbound-queries'
import { getNavSettings, hasNavCredentials } from '@/lib/nav/settings'
import { formatMoneyFt } from '@/lib/sales/parse'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Bejövő számlák'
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

export default async function BejovoPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Bejövő számlák</h1>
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

  const supabase = await createClient()
  if (!supabase) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Bejövő számlák</h1>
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
        <PageHeader title="Bejövő számlák" />
        <p className="rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink">
          Nem sikerült betölteni a NAV beállításokat. Futtasd a{' '}
          <code className="text-hint">20261036_nav_inbound_digests.sql</code>{' '}
          migrációt.
        </p>
      </div>
    )
  }

  const configured = hasNavCredentials(settings)
  const priorMonth = priorWindow(period.from, period.to)
  const priorYearPeriod = yearBounds(year - 1)

  const [
    yearSummary,
    monthSummary,
    priorYearNet,
    priorMonthNet,
    outboundYearNet,
    newSuppliersYear
  ] = configured
    ? await Promise.all([
        getBejovoSummary(supabase, user.tenantId, {
          from: yearPeriod.from,
          to: yearPeriod.to,
          dateAxis,
          page: 1
        }),
        getBejovoSummary(supabase, user.tenantId, {
          from: period.from,
          to: period.to,
          dateAxis,
          page
        }),
        year > 2024
          ? getBejovoNetTotal(supabase, user.tenantId, {
              from: priorYearPeriod.from,
              to: priorYearPeriod.to,
              dateAxis
            })
          : Promise.resolve(null),
        getBejovoNetTotal(supabase, user.tenantId, {
          from: priorMonth.from,
          to: priorMonth.to,
          dateAxis
        }),
        getOutboundNetTotal(supabase, user.tenantId, {
          from: yearPeriod.from,
          to: yearPeriod.to,
          dateAxis
        }),
        countNewInboundSuppliers(supabase, user.tenantId, {
          from: yearPeriod.from,
          to: yearPeriod.to,
          dateAxis
        })
      ])
    : [null, null, null, null, null, null]

  const season = yearSummary
    ? buildBejovoSeasonMonths(yearSummary.allDays, year)
    : []

  const yearExec = yearSummary
    ? buildBejovoExecMetrics(yearSummary, newSuppliersYear)
    : null
  const monthExec = monthSummary
    ? buildBejovoExecMetrics(monthSummary)
    : null

  const totalPages = monthSummary
    ? Math.max(1, Math.ceil(monthSummary.totalDays / BEJOVO_PAGE_SIZE))
    : 1

  function hrefPage(p: number) {
    const q = new URLSearchParams({
      axis: dateAxis,
      year: String(year),
      month: String(month),
      page: String(p)
    })
    return `/penzugy/bejovo?${q.toString()}`
  }

  const lastSync = formatSync(settings?.last_osa_sync_at)
  const monthLabel = `${year}. ${MONTH_NAMES_HU[month - 1]}`
  const yearSuppliers = (yearSummary?.suppliers ?? []).slice(0, 15)
  const monthSuppliers = (monthSummary?.suppliers ?? []).slice(0, 10)
  const yearParetoHint =
    yearExec?.suppliersFor80Pct != null
      ? `80%-hoz ${yearExec.suppliersFor80Pct} partner · top 5: ${yearExec.top5SharePct ?? '—'}%`
      : lastSync
        ? `Utolsó OSA sync: ${lastSync}`
        : null

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bejövő számlák"
        description="Csak NAV riport — nem könyvelés és nem egyeztetés. Éves kép felül, hónap alatta."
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
        basePath="/penzugy/bejovo"
      />

      {!configured ? (
        <p className="rounded-md border border-dashed border-border bg-subtle px-4 py-8 text-body text-ink-secondary">
          Még nincs NAV adat.{' '}
          <Link href="/beallitasok/nav" className="text-ink underline">
            Állítsd be a NAV kapcsolatot
          </Link>
          , majd töltsd fel a bejövő számlákat az évre.
        </p>
      ) : (
        <>
          <BejovoYearStrip
            months={season}
            year={year}
            selectedMonth={month}
            axis={dateAxis}
          />

          {yearSummary && yearExec ? (
            <>
              <BejovoKpiStrip
                year={year}
                summary={yearSummary}
                months={season}
                exec={yearExec}
                scope="year"
                title={`Éves KPI (${year})`}
                priorNet={priorYearNet}
                outboundNet={outboundYearNet}
              />
              <BejovoSuppliersTable
                title={`Éves függőség (${year})`}
                hint="Stratégiai kép · top 15 beszállító az év nettójából"
                empty={`Ehhez az évhez nincs mentett bejövő számla. Töltsd fel a bejövő számlákat (${year}).`}
                suppliers={yearSuppliers}
                footerHint={yearParetoHint}
              />
            </>
          ) : null}

          {monthSummary && monthExec ? (
            <>
              <section className="rounded-md border border-border bg-surface p-3.5">
                <ForgalomMonthStepper
                  year={year}
                  month={month}
                  axis={dateAxis}
                  basePath="/penzugy/bejovo"
                />
              </section>

              <BejovoKpiStrip
                year={year}
                summary={monthSummary}
                months={season}
                exec={monthExec}
                scope="month"
                title={`${monthLabel} részletek`}
                priorNet={priorMonthNet}
              />

              <BejovoTrendChart days={monthSummary.allDays} />

              <BejovoSuppliersTable
                title={`Havi bontás (${monthLabel})`}
                hint="Operatív · ki számlázott ebben a hónapban"
                empty={`Ebben a hónapban nincs mentett bejövő számla.`}
                suppliers={monthSuppliers}
                footerHint={
                  lastSync ? `Utolsó OSA sync: ${lastSync}` : null
                }
              />

              <section className="space-y-2">
                <h2 className="text-body font-semibold text-ink px-0.5">
                  Napi részletek
                </h2>
                {monthSummary.days.every((d) => d.invoiceCount === 0) ? (
                  <p className="rounded-md border border-dashed border-border bg-subtle px-4 py-8 text-body text-ink-secondary">
                    Nincs napi bontás ehhez a hónaphoz.
                  </p>
                ) : (
                  <>
                    <DataTable>
                      <DataTableHead>
                        <DataTableRow>
                          <DataTableHeaderCell>Nap</DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Db
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            Nettó
                          </DataTableHeaderCell>
                          <DataTableHeaderCell align="right">
                            ÁFA
                          </DataTableHeaderCell>
                        </DataTableRow>
                      </DataTableHead>
                      <DataTableBody>
                        {monthSummary.days.map((d) => (
                          <DataTableRow key={d.day}>
                            <DataTableCell className="tabular-nums">
                              {d.day}
                            </DataTableCell>
                            <DataTableCell
                              align="right"
                              className="tabular-nums"
                            >
                              {d.invoiceCount}
                            </DataTableCell>
                            <DataTableCell
                              align="right"
                              className="tabular-nums"
                            >
                              {formatMoneyFt(d.invoiceNet)} Ft
                            </DataTableCell>
                            <DataTableCell
                              align="right"
                              className="tabular-nums"
                            >
                              {formatMoneyFt(d.invoiceVat)} Ft
                            </DataTableCell>
                          </DataTableRow>
                        ))}
                      </DataTableBody>
                    </DataTable>
                    {totalPages > 1 ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-hint text-ink-muted">
                        <span>
                          {page} / {totalPages} oldal
                        </span>
                        <div className="flex gap-2">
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
                        </div>
                      </div>
                    ) : null}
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
