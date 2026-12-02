import type { Metadata } from 'next'
import { Suspense } from 'react'

import { HomeChartsDashboard } from '@/components/home/home-charts-dashboard'
import {
  HomeGlanceSection,
  HomeGlanceSkeleton
} from '@/components/home/home-glance-section'
import { HOME_QUICK_LINKS, HomeQuickLinks } from '@/components/home/home-quick-links'
import { getSessionUser, type SessionUser } from '@/lib/auth/session'
import { getHomePageData } from '@/lib/home/chart-queries'
import {
  homeFlagsFromSessionPages,
  loadHomePagePayload,
  type HomeFeatureFlags
} from '@/lib/home/home-page-load'
import { pathIsAllowed } from '@/lib/permissions/pages'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Kezdőlap'
}

async function HomeGlanceLoader({
  tenantId,
  flags
}: {
  tenantId: string
  flags: HomeFeatureFlags
}) {
  const supabase = await createClient()
  if (!supabase) return null
  try {
    const data = await loadHomePagePayload(supabase, tenantId, flags, {
      includeCharts: false
    })
    return <HomeGlanceSection data={data} />
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : 'Nem sikerült betölteni az adatokat.'
    return (
      <p className="text-body text-danger-ink" role="alert">
        {msg}
      </p>
    )
  }
}

async function HomeChartsLoader({
  tenantId
}: {
  tenantId: string
}) {
  const supabase = await createClient()
  if (!supabase) return null
  try {
    const data = await getHomePageData(supabase, tenantId, 0)
    return (
      <HomeChartsDashboard
        backlog={data.backlog}
        initialCutting={data.weeklyCutting}
        initialEdge={data.weeklyEdge}
        yearlyAvg={data.yearlyAvg}
        showLapszabaszatCharts
      />
    )
  } catch (e) {
    console.error('home charts', e)
    return null
  }
}

function flagsForUser(user: SessionUser): HomeFeatureFlags {
  return homeFlagsFromSessionPages([
    ...user.allowedPages,
    ...user.entitledPages
  ])
}

export default async function HomePage() {
  const user = await getSessionUser()
  const flags =
    user && !user.isDevSession
      ? flagsForUser(user)
      : {
          hasFootcounter: false,
          hasLapszabaszat: false,
          hasJelenlet: false,
          hasPartnerOrders: false
        }

  const canLoad =
    Boolean(user?.tenantId) && !user?.isDevSession

  return (
    <div>
      <h1 className="sr-only">Kezdőlap</h1>
      <HomeQuickLinks
        links={HOME_QUICK_LINKS.filter(
          (l) =>
            Boolean(user && pathIsAllowed(l.navPath, user.allowedPages)) &&
            (l.navPath !== '/opti' ||
              flags.hasLapszabaszat ||
              Boolean(user?.isDevSession))
        )}
      />

      {user?.isDevSession ? (
        <p className="rounded-md border border-dashed border-border bg-subtle px-3 py-4 text-body text-ink-secondary">
          Dev bypass — nincs tenant adat a chartokhoz.
        </p>
      ) : null}

      {/*
        Sorrend: emberek → mai forgalom → teendő → tegnap → ops → gyártás.
        Glance és chart külön Suspense — above-the-fold előbb streamel.
      */}
      {canLoad && user?.tenantId ? (
        <>
          <Suspense fallback={<HomeGlanceSkeleton />}>
            <HomeGlanceLoader tenantId={user.tenantId} flags={flags} />
          </Suspense>
          {flags.hasLapszabaszat ? (
            <Suspense
              fallback={
                <p className="py-8 text-center text-body text-ink-secondary">
                  Gyártási chartok betöltése…
                </p>
              }
            >
              <HomeChartsLoader tenantId={user.tenantId} />
            </Suspense>
          ) : null}
        </>
      ) : !user?.isDevSession ? (
        <p className="text-body text-ink-secondary">Nincs betölthető adat.</p>
      ) : null}
    </div>
  )
}
