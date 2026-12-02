import type { Metadata } from 'next'

import { BelepokAnalysisTabs } from '@/components/footcounter/belepok-analysis-tabs'
import type { BelepokMonthConversionGlance } from '@/components/footcounter/belepok-hero'
import { BelepokLiveIndicator } from '@/components/footcounter/belepok-live-indicator'
import { BelepokOpenHoursSettings } from '@/components/footcounter/belepok-open-hours-settings'
import { BelepokTodayPanel } from '@/components/footcounter/belepok-today-panel'
import { WeekHourHeatmap } from '@/components/footcounter/charts/week-hour-heatmap'
import { getSessionUser } from '@/lib/auth/session'
import {
  FOOTCOUNTER_HOUR_LABELS,
  MONTH_SHORT_HU
} from '@/lib/footcounter/chart-tokens'
import {
  conversionPct,
  getBelepokConversionBundle,
  revenuePerVisit
} from '@/lib/footcounter/conversion'
import { tenantHasFootcounter } from '@/lib/footcounter/entitlement'
import { hourLabelsForRange } from '@/lib/footcounter/open-hours'
import {
  getFootcounterDashboard,
  getFootcounterLiveStatus
} from '@/lib/footcounter/queries'
import { buildMonthGlance } from '@/lib/footcounter/summary'
import { FOOTCOUNTER_PAGE } from '@/lib/footcounter/types'
import { budapestTodayYmd } from '@/lib/home/date'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Belépők'
}

type SearchParams = Promise<{ year?: string; month?: string }>

function budapestNowParts() {
  const now = new Date()
  const year = Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Budapest',
      year: 'numeric'
    }).format(now)
  )
  const month = Number(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Budapest',
      month: 'numeric'
    }).format(now)
  )
  return { year, month }
}

function parseMonthParams(
  rawYear: string | undefined,
  rawMonth: string | undefined
): { year: number; month: number } {
  const current = budapestNowParts()
  let year = Number(rawYear)
  let month = Number(rawMonth)

  if (!Number.isInteger(year) || year < 2026 || year > current.year + 1) {
    year = current.year
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    month = current.month
  }

  if (year < 2026 || (year === 2026 && month < 1)) {
    return { year: 2026, month: 1 }
  }
  if (
    year > current.year ||
    (year === current.year && month > current.month)
  ) {
    return current
  }

  return { year, month }
}

export default async function BelepokPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const { year, month } = parseMonthParams(params.year, params.month)
  const user = await getSessionUser()

  if (!user?.tenantId) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Belépők</h1>
        <p className="text-body text-ink-secondary">Nincs aktív céged.</p>
      </div>
    )
  }

  if (!user.allowedPages.includes(FOOTCOUNTER_PAGE)) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Belépők</h1>
        <p className="text-body text-danger-ink" role="alert">
          Nincs jogosultságod ehhez az oldalhoz.
        </p>
      </div>
    )
  }

  const supabase = await createClient()
  if (!supabase) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Belépők</h1>
        <p className="text-body text-danger-ink" role="alert">
          Az adatbázis kapcsolat nem elérhető.
        </p>
      </div>
    )
  }

  const entitled = await tenantHasFootcounter(supabase, user.tenantId)
  if (!entitled && !user.isDevSession) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Belépők</h1>
        <p className="max-w-xl text-body text-ink-secondary">
          A Belépők add-on nincs bekapcsolva ennél a cégnél. Platform admin
          tudja aktiválni.
        </p>
      </div>
    )
  }

  const monthFrom = `${year}-${String(month).padStart(2, '0')}-01`
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const monthTo = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

  const [dashboard, live, conversion] = await Promise.all([
    getFootcounterDashboard(supabase, user.tenantId, year, month),
    getFootcounterLiveStatus(supabase, user.tenantId),
    getBelepokConversionBundle(supabase, user.tenantId, monthFrom, monthTo)
  ])

  const glance = buildMonthGlance(
    dashboard.monthDays.map((d) => ({ day: d.day, count: d.inCount })),
    dashboard.prevMonthTotalIn > 0 ? dashboard.prevMonthTotalIn : null,
    dashboard.monthPeakHour,
    dashboard.monthPeakHourIn
  )

  const monthLabel = `${year}. ${MONTH_SHORT_HU[month - 1]}`
  const heatHourLabels = hourLabelsForRange(
    dashboard.openHours.weekdayOpen,
    dashboard.openHours.weekdayClose
  )

  if (dashboard.loadError) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Belépők</h1>
        <p className="text-body text-danger-ink" role="alert">
          {dashboard.loadError}
        </p>
      </div>
    )
  }

  const todayYmd = budapestTodayYmd()

  let monthDays = dashboard.monthDays
  let monthConversion: BelepokMonthConversionGlance | null = null

  if (conversion.available) {
    monthDays = dashboard.monthDays.map((d) => {
      const ymd = `${year}-${String(month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`
      if (ymd === todayYmd) {
        return {
          ...d,
          purchaseCount: undefined,
          receiptCount: undefined,
          invoiceCount: undefined,
          purchaseGross: undefined,
          salesPending: true
        }
      }
      if (ymd > todayYmd) return d
      const row = conversion.byDay.get(ymd)
      return {
        ...d,
        purchaseCount: row?.transactionCount ?? 0,
        receiptCount: row?.receiptCount ?? 0,
        invoiceCount: row?.invoiceCount ?? 0,
        purchaseGross: row?.receiptGross ?? 0,
        salesPending: false
      }
    })

    let purchaseTotal = 0
    let receiptTotal = 0
    let invoiceTotal = 0
    let grossTotal = 0
    let entryTotal = 0
    for (const d of monthDays) {
      if (d.closed || d.salesPending) continue
      if (d.purchaseCount == null) continue
      purchaseTotal += d.purchaseCount
      receiptTotal += d.receiptCount ?? 0
      invoiceTotal += d.invoiceCount ?? 0
      grossTotal += d.purchaseGross ?? 0
      entryTotal += d.inCount
    }
    monthConversion = {
      purchaseTotal,
      receiptTotal,
      invoiceTotal,
      conversionPct: conversionPct(purchaseTotal, entryTotal),
      revenuePerVisit: revenuePerVisit(grossTotal, entryTotal)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-h1 text-ink">Belépők</h1>
        <BelepokLiveIndicator
          status={live.status}
          lastSeenAt={live.lastSeenAt}
        />
      </div>

      <BelepokOpenHoursSettings initial={dashboard.openHours} />

      <BelepokTodayPanel data={dashboard.today} />

      <BelepokAnalysisTabs
        year={year}
        month={month}
        monthLabel={monthLabel}
        glance={glance}
        monthDays={monthDays}
        weekdayProfile={dashboard.weekdayProfile}
        season={dashboard.season}
        weatherImpact={dashboard.weatherImpact}
        monthConversion={monthConversion}
      />

      <section className="rounded-md border border-border bg-surface p-4">
        <div className="mb-3">
          <h2 className="text-body font-semibold text-ink">
            Hét napja × óra
          </h2>
          <p className="text-hint text-ink-secondary">
            Átlagos belépésszám óránként · {monthLabel} ·{' '}
            {heatHourLabels.length > 0
              ? `${heatHourLabels[0]}–${heatHourLabels[heatHourLabels.length - 1]}`
              : FOOTCOUNTER_HOUR_LABELS.join('–')}
          </p>
        </div>
        <WeekHourHeatmap rows={dashboard.heatmap} hourLabels={heatHourLabels} />
      </section>
    </div>
  )
}
