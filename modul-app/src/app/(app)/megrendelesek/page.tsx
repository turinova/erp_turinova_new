import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ListPageSkeleton } from '@/components/patterns/list-page-skeleton'
import { OrdersListClient } from '@/components/orders/orders-list-client'
import { getSessionUser } from '@/lib/auth/session'
import { listActivePaymentMethods } from '@/lib/payment-methods/queries'
import { getSchedulerKpis } from '@/lib/orders/scheduler-kpi-queries'
import { budapestTodayYmd } from '@/lib/home/date'
import { lateCutoffYmd } from '@/lib/orders/late-cutoff'
import {
  listOrders,
  ORDER_LIST_FOCUS,
  type OrderListFocus,
  type OrderListStatusFilter
} from '@/lib/quotes/orders-queries'
import { listActiveProductionMachines } from '@/lib/production-machines/queries'
import { tenantHasQuoteReadySms } from '@/lib/sms/entitlement'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Megrendelések'
}

type SearchParams = Promise<{
  q?: string
  page?: string
  status?: string
  machine?: string
  date?: string
  archived?: string
  /** Műhelylista — in_production, gyártási nap < ma−1 munkanap, max 90 nap. */
  overdue?: string
  /** ordered|in_production, production_date IS NULL. */
  unscheduled?: string
  /** ordered|in_production, production_date = ma (BP). */
  today?: string
  /** Kezdőlap / lista fókusz: late | finished_today | unpaid | stale_ready. */
  focus?: string
}>

const STATUS_VALUES: OrderListStatusFilter[] = [
  'all',
  'ordered',
  'in_production',
  'ready',
  'finished',
  'cancelled'
]

function parseStatus(raw: string | undefined): OrderListStatusFilter {
  if (raw && STATUS_VALUES.includes(raw as OrderListStatusFilter)) {
    return raw as OrderListStatusFilter
  }
  return 'ordered'
}

export default function MegrendelesekPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  return (
    <Suspense fallback={<ListPageSkeleton title="Megrendelések betöltése" />}>
      <OrdersListLoader searchParams={searchParams} />
    </Suspense>
  )
}

async function OrdersListLoader({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const user = await getSessionUser()
  const canWrite = Boolean(user?.role && user.role !== 'viewer')

  const q = params.q?.trim() ?? ''
  const page = Math.max(1, Number(params.page) || 1)
  const focus: OrderListFocus | null =
    !params.archived && (ORDER_LIST_FOCUS as readonly string[]).includes(params.focus ?? '')
      ? (params.focus as OrderListFocus)
      : null
  const archivedOnly = params.archived === '1'
  const overdueOnly = params.overdue === '1' && !archivedOnly && !focus
  const unscheduledOnly =
    params.unscheduled === '1' && !archivedOnly && !overdueOnly && !focus
  const todayOnly =
    params.today === '1' &&
    !focus &&
    !archivedOnly &&
    !overdueOnly &&
    !unscheduledOnly
  /** Kereséskor minden státusz (lemondott is) — ne essen el a találat. */
  const status: OrderListStatusFilter =
    q || archivedOnly || focus ? 'all' : parseStatus(params.status)
  const machineId = params.machine?.trim() ?? ''
  const productionDate =
    focus || overdueOnly || unscheduledOnly || todayOnly
      ? ''
      : (params.date?.trim() ?? '')

  let loadError: string | null = null
  let rows: Awaited<ReturnType<typeof listOrders>>['rows'] = []
  let total = 0
  let limit = 25
  let machines: Awaited<ReturnType<typeof listActiveProductionMachines>> = []
  let paymentMethods: Awaited<ReturnType<typeof listActivePaymentMethods>> = []
  let hasSmsAddon = false
  let schedulerKpis: Awaited<ReturnType<typeof getSchedulerKpis>> | null = null

  if (user?.tenantId && !user.isDevSession) {
    const supabase = await createClient()
    if (supabase) {
      try {
        const lateCutoff =
          focus === 'late' || overdueOnly
            ? await lateCutoffYmd(
                supabase,
                user.tenantId,
                budapestTodayYmd()
              )
            : undefined
        const [ordersResult, machineRows, methodRows, smsAddon, kpis] =
          await Promise.all([
            listOrders(supabase, {
              tenantId: user.tenantId,
              status,
              q: q || undefined,
              machineId: machineId || undefined,
              productionDate: productionDate || undefined,
              overdueOnly,
              unscheduledOnly,
              todayOnly,
              archivedOnly,
              focus: focus ?? undefined,
              lateCutoff,
              page,
              limit: 25
            }),
            listActiveProductionMachines(supabase, user.tenantId),
            listActivePaymentMethods(supabase, user.tenantId),
            tenantHasQuoteReadySms(supabase, user.tenantId),
            getSchedulerKpis(supabase, user.tenantId)
          ])
        rows = ordersResult.rows
        total = ordersResult.total
        limit = ordersResult.limit
        machines = machineRows
        paymentMethods = methodRows
        hasSmsAddon = smsAddon
        schedulerKpis = kpis
      } catch (err) {
        loadError =
          err instanceof Error
            ? err.message
            : 'Nem sikerült betölteni a megrendeléseket.'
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

  if (loadError) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Megrendelések</h1>
        <p
          className="max-w-xl rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink"
          role="alert"
        >
          {loadError}
        </p>
        <p className="max-w-xl text-body text-ink-secondary">
          A gyártás mezőkhöz futtasd a{' '}
          <code className="text-hint">
            supabase/migrations/20260324_quote_production.sql
          </code>{' '}
          migrációt is. A lista indexhez:{' '}
          <code className="text-hint">
            20260405_quotes_orders_list_index.sql
          </code>
          .
        </p>
      </div>
    )
  }

  return (
    <OrdersListClient
      rows={rows}
      total={total}
      page={page}
      limit={limit}
      canWrite={canWrite}
      hasSmsAddon={hasSmsAddon}
      initialQ={q}
      initialStatus={status}
      initialMachineId={machineId}
      initialProductionDate={productionDate}
      initialOverdueOnly={overdueOnly}
      initialUnscheduledOnly={unscheduledOnly}
      initialTodayOnly={todayOnly}
      initialArchivedOnly={archivedOnly}
      initialFocus={focus}
      machines={machines}
      paymentMethods={paymentMethods}
      schedulerKpis={schedulerKpis}
    />
  )
}
