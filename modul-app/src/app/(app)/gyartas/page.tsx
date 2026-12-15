import type { Metadata } from 'next'
import { Suspense } from 'react'

import { GyartasBoard } from '@/components/gyartas/gyartas-board'
import { ListPageSkeleton } from '@/components/patterns/list-page-skeleton'
import { getSessionUser } from '@/lib/auth/session'
import { budapestTodayYmd } from '@/lib/home/date'
import { getWeekDayPlans } from '@/lib/orders/week-day-plans'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Napi gyártás'
}

type SearchParams = Promise<{
  view?: string
  date?: string
}>

export default function GyartasPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  return (
    <Suspense fallback={<ListPageSkeleton title="Napi gyártás betöltése" />}>
      <GyartasLoader searchParams={searchParams} />
    </Suspense>
  )
}

async function GyartasLoader({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const user = await getSessionUser()
  const view = params.view === 'week' ? 'week' : 'day'
  const dateYmd = params.date?.trim()?.slice(0, 10) || budapestTodayYmd()

  let loadError: string | null = null
  let payload: Awaited<ReturnType<typeof getWeekDayPlans>> | null = null

  if (user?.tenantId && !user.isDevSession) {
    const supabase = await createClient()
    if (supabase) {
      try {
        payload = await getWeekDayPlans(supabase, user.tenantId, { dateYmd })
      } catch (err) {
        loadError =
          err instanceof Error
            ? err.message
            : 'Nem sikerült betölteni a napi gyártást.'
      }
    } else {
      loadError = 'Az adatbázis kapcsolat nem elérhető.'
    }
  } else if (user?.isDevSession) {
    loadError =
      'Dev bypass módban nincs tenant adatbázis. Kapcsold be a Supabase env-et.'
  } else {
    loadError = 'Nincs aktív céged.'
  }

  if (loadError || !payload) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Napi gyártás</h1>
        <p
          className="max-w-xl rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink"
          role="alert"
        >
          {loadError ?? 'Nincs adat.'}
        </p>
        <p className="max-w-xl text-body text-ink-secondary">
          Jogosultsághoz futtasd:{' '}
          <code className="text-hint">
            supabase/migrations/20261075_napi_gyartas_page_access.sql
          </code>
        </p>
      </div>
    )
  }

  return (
    <GyartasBoard
      view={view}
      week={payload.week}
      selectedDate={payload.selectedDate}
      todayYmd={payload.todayYmd}
      mondayYmd={payload.mondayYmd}
      fridayYmd={payload.fridayYmd}
      latePool={payload.latePool}
    />
  )
}
