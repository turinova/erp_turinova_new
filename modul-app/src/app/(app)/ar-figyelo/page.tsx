import type { Metadata } from 'next'

import { PriceWatchClient } from '@/components/price-watch/price-watch-client'
import { getSessionUser } from '@/lib/auth/session'
import {
  listPriceChanges,
  listPriceLog,
  listUnmappedKeys,
  loadLastRun,
  loadPriceWatchCounts,
  parsePriceWatchTab,
  PRICE_WATCH_PAGE_SIZE,
  type ChangeRow,
  type LogRow,
  type UnmappedRow
} from '@/lib/price-watch/queries'
import { PRICE_WATCH_PAGE } from '@/lib/price-watch/types'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Ár figyelő'
}

type SearchParams = Promise<{ tab?: string; page?: string }>

export default async function ArFigyeloPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const user = await getSessionUser()
  if (!user?.tenantId) {
    return <p className="text-body text-ink-secondary">Nincs aktív céged.</p>
  }
  if (!user.allowedPages.includes(PRICE_WATCH_PAGE)) {
    return (
      <p className="text-body text-danger-ink" role="alert">
        Nincs jogosultságod ehhez az oldalhoz.
      </p>
    )
  }
  const supabase = await createClient()
  if (!supabase) {
    return (
      <p className="text-body text-danger-ink" role="alert">
        Az adatbázis kapcsolat nem elérhető.
      </p>
    )
  }

  const tenantId = user.tenantId
  const tab = parsePriceWatchTab(params.tab)
  const page = Math.max(1, Number(params.page) || 1)

  const tablesProbe = await supabase
    .from('price_watch_runs')
    .select('id')
    .eq('tenant_id', tenantId)
    .limit(1)
  if (tablesProbe.error) {
    return (
      <div className="max-w-xl space-y-3">
        <h1 className="text-h1 text-ink">Ár figyelő</h1>
        <p className="text-body text-ink-secondary">
          Az új adatbázis-migráció még nem futott. Futtasd kézzel:{' '}
          <code className="text-hint">20261044_price_watch.sql</code>
        </p>
      </div>
    )
  }

  try {
    const [{ data: watchedRows }, counts, lastRun] = await Promise.all([
      supabase
        .from('suppliers')
        .select('id, name')
        .eq('tenant_id', tenantId)
        .eq('price_watch', true)
        .is('deleted_at', null)
        .order('name'),
      loadPriceWatchCounts(supabase, tenantId),
      loadLastRun(supabase, tenantId)
    ])

    const watchedSuppliers = (watchedRows ?? []).map((s) => ({
      id: s.id as string,
      name: String(s.name)
    }))

    let changes: ChangeRow[] = []
    let unmapped: UnmappedRow[] = []
    let logRows: LogRow[] = []
    let total = 0
    if (tab === 'changes') {
      const res = await listPriceChanges(supabase, tenantId, { page })
      changes = res.rows
      total = res.total
    } else if (tab === 'unmapped') {
      const res = await listUnmappedKeys(supabase, tenantId, { page })
      unmapped = res.rows
      total = res.total
    } else {
      const res = await listPriceLog(supabase, tenantId, { page })
      logRows = res.rows
      total = res.total
    }

    let lastRunHint: string | null = null
    if (lastRun?.ok === false) {
      lastRunHint = `Az utolsó ellenőrzés nem sikerült${
        lastRun.error ? `: ${lastRun.error}` : ''
      }.`
    } else if (lastRun) {
      lastRunHint = `Utolsó ellenőrzés: ${new Date(
        lastRun.finishedAt ?? lastRun.startedAt
      ).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' })} · ${
        lastRun.invoices
      } számla`
    } else if (watchedSuppliers.length > 0) {
      lastRunHint = 'Még nem futott ellenőrzés — nyomd meg a „Számlák ellenőrzése” gombot.'
    }

    return (
      <PriceWatchClient
        tab={tab}
        page={page}
        limit={PRICE_WATCH_PAGE_SIZE}
        total={total}
        counts={counts}
        changes={changes}
        unmapped={unmapped}
        logRows={logRows}
        watchedSuppliers={watchedSuppliers}
        lastRunHint={lastRunHint}
      />
    )
  } catch (err) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Ár figyelő</h1>
        <p className="text-body text-danger-ink" role="alert">
          {err instanceof Error ? err.message : 'Betöltés sikertelen.'}
        </p>
      </div>
    )
  }
}
