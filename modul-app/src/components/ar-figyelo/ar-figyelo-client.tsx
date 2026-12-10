'use client'

import { Eye, Search, Settings2, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition, type ReactNode } from 'react'
import { toast } from 'sonner'

import { ArFigyeloMaterialMapDialog } from '@/components/ar-figyelo/ar-figyelo-material-map-dialog'
import { ArFigyeloPriceTable, liveDelta } from '@/components/ar-figyelo/ar-figyelo-price-table'
import { ArFigyeloUnknownRow } from '@/components/ar-figyelo/ar-figyelo-unknown-row'
import { PageHeader } from '@/components/patterns/page-header'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'
import {
  acceptAiMatchAction,
  acceptPriceProposalAction,
  bulkAcceptAiTipsAction,
  bulkAcceptPendingAction,
  bulkDismissPendingAction,
  bulkIgnoreMatchGroupsAction,
  dismissPriceProposalAction,
  ignoreMatchGroupAction,
  rejectAiMatchAction,
  restoreSkippedAction,
  revertPriceHistoryAction,
  runArFigyeloNowAction,
  saveMaterialMapAction
} from '@/lib/ar-figyelo/actions'
import { humanizeSkipReason } from '@/lib/ar-figyelo/engine'
import type {
  ArFigyeloCounts,
  ArFigyeloDirection,
  ArFigyeloHistoryRow,
  ArFigyeloKindFilter,
  ArFigyeloProposalRow,
  ArFigyeloSort,
  ArFigyeloStatus,
  ArFigyeloTab,
  ArFigyeloTodoType
} from '@/lib/ar-figyelo/queries'
import { PRICE_DELTA_CONFIRM_PCT } from '@/lib/ar-figyelo/types'
import { cn } from '@/lib/utils'

import { fmtDate, fmtDateTime, fmtPrice } from './ar-figyelo-format'

const KIND_OPTIONS = [
  { value: 'all', label: 'Minden fajta' },
  { value: 'sheet', label: 'Táblás' },
  { value: 'linear', label: 'Szálas' },
  { value: 'accessory', label: 'Termék' }
]

const SORT_OPTIONS = [
  { value: 'delta_desc', label: 'Legnagyobb drágulás elöl' },
  { value: 'delta_asc', label: 'Legnagyobb olcsóbbodás elöl' },
  { value: 'date_desc', label: 'Legújabb számla elöl' }
]

const DIR_OPTIONS = [
  { value: 'all', label: 'Drágább és olcsóbb' },
  { value: 'up', label: 'Csak drágább' },
  { value: 'down', label: 'Csak olcsóbb' }
]

function actionErr(
  r: { ok: boolean; message?: string } | null | undefined,
  fallback = 'A művelet megszakadt. Próbáld újra.'
): string | null {
  if (r == null) return fallback
  if (!r.ok) return r.message?.trim() || fallback
  return null
}

type Props = {
  tab: ArFigyeloTab
  type: ArFigyeloTodoType
  direction: ArFigyeloDirection
  sort: ArFigyeloSort
  kind: ArFigyeloKindFilter
  supplierId: string
  q: string
  page: number
  limit: number
  total: number
  rows: ArFigyeloProposalRow[]
  logRows: ArFigyeloHistoryRow[]
  counts: ArFigyeloCounts
  status: ArFigyeloStatus
  suppliers: Array<{ id: string; name: string }>
  statusSlot: ReactNode
}

type UrlState = {
  tab: ArFigyeloTab
  type: ArFigyeloTodoType | null
  dir: ArFigyeloDirection
  sort: ArFigyeloSort
  kind: ArFigyeloKindFilter
  supplier: string
  q: string
  page: number
}

export function ArFigyeloClient(props: Props) {
  const {
    tab,
    type,
    direction,
    sort,
    kind,
    supplierId,
    q,
    page,
    limit,
    total,
    rows,
    logRows,
    counts,
    status,
    suppliers,
    statusSlot
  } = props
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [qDraft, setQDraft] = useState(q)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [confirmRow, setConfirmRow] = useState<ArFigyeloProposalRow | null>(null)
  const [recalcSell, setRecalcSell] = useState(status.settings.recalcSellDefault)
  const [mapFor, setMapFor] = useState<ArFigyeloProposalRow | null>(null)
  const [bulkConfirm, setBulkConfirm] = useState<null | 'accept' | 'dismiss' | 'ignore' | 'tips'>(null)

  useEffect(() => setQDraft(q), [q])
  useEffect(() => {
    setSelected(new Set())
    setBulkConfirm(null)
  }, [tab, type, direction, sort, kind, supplierId, q, page])

  const todoCount = counts.price + counts.unknown

  function push(next: Partial<UrlState>) {
    const s: UrlState = {
      tab,
      type,
      dir: direction,
      sort,
      kind,
      supplier: supplierId,
      q,
      page,
      ...next
    }
    const sp = new URLSearchParams()
    if (s.tab !== 'todo') sp.set('tab', s.tab)
    if (s.tab === 'todo' && s.type) sp.set('type', s.type)
    if (s.tab === 'todo' && s.type === 'price' && s.dir !== 'all') sp.set('dir', s.dir)
    if (s.tab === 'todo' && s.type === 'price' && s.sort !== 'delta_desc') sp.set('sort', s.sort)
    if (s.kind !== 'all') sp.set('kind', s.kind)
    if (s.supplier) sp.set('supplier', s.supplier)
    if (s.q.trim()) sp.set('q', s.q.trim())
    if (s.page > 1) sp.set('page', String(s.page))
    const qs = sp.toString()
    router.push(qs ? `/ar-figyelo?${qs}` : '/ar-figyelo')
  }

  function run(
    fn: () => Promise<{ ok: boolean; message?: string } | undefined | null>,
    okMessage?: string,
    after?: () => void
  ) {
    startTransition(async () => {
      const r = await fn()
      const err = actionErr(r)
      if (err) {
        toast.error(err)
        router.refresh()
        return
      }
      const msg = (r && 'message' in r && r.message) || okMessage
      if (msg) toast.success(msg)
      after?.()
      router.refresh()
    })
  }

  function onAccept(row: ArFigyeloProposalRow) {
    const d = liveDelta(row)
    const big = d.pct != null && Math.abs(d.pct) >= PRICE_DELTA_CONFIRM_PCT
    if (big || d.base == null) {
      setConfirmRow(row)
      return
    }
    run(
      () => acceptPriceProposalAction({ proposalId: row.id, recalcSell }),
      'Az új ár bekerült.'
    )
  }

  const pageIds = useMemo(() => rows.map((r) => r.id), [rows])
  const selectedRows = rows.filter((r) => selected.has(r.id))
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id))
  const someSelected = selectedRows.length > 0 && !allSelected

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(pageIds))
  }

  const activeFilters: Array<{ key: string; label: string; clear: Partial<UrlState> }> = []
  if (kind !== 'all') {
    activeFilters.push({
      key: 'kind',
      label: KIND_OPTIONS.find((o) => o.value === kind)?.label ?? kind,
      clear: { kind: 'all', page: 1 }
    })
  }
  if (supplierId) {
    activeFilters.push({
      key: 'supplier',
      label: suppliers.find((s) => s.id === supplierId)?.name ?? 'Beszállító',
      clear: { supplier: '', page: 1 }
    })
  }
  if (tab === 'todo' && type === 'price' && direction !== 'all') {
    activeFilters.push({
      key: 'dir',
      label: DIR_OPTIONS.find((o) => o.value === direction)?.label ?? '',
      clear: { dir: 'all', page: 1 }
    })
  }
  if (q) {
    activeFilters.push({ key: 'q', label: `„${q}”`, clear: { q: '', page: 1 } })
  }

  const from = total === 0 ? 0 : (page - 1) * limit + 1
  const to = Math.min(page * limit, total)

  return (
    <div className="space-y-3">
      <PageHeader
        title="Ár figyelő"
        icon={Eye}
        accent="slate"
        description="Minden reggel megnézzük a beszállítók számláit, és szólunk, ha változott egy ár."
        actions={
          <>
            <Link
              href="/ar-figyelo/beallitasok"
              className={cn(buttonVariants({ variant: 'ghost' }), 'no-underline')}
            >
              <Settings2 className="size-3.5" aria-hidden />
              Beállítások
            </Link>
            <Button
              variant="secondary"
              loading={pending && bulkConfirm == null && confirmRow == null && mapFor == null}
              disabled={pending}
              onClick={() =>
                run(() => runArFigyeloNowAction(), 'Megnéztük a számlákat.')
              }
            >
              Frissítés most
            </Button>
          </>
        }
      />

      {statusSlot}

      <div
        role="tablist"
        aria-label="Ár figyelő nézetek"
        className="inline-flex gap-1 rounded-lg border border-border bg-subtle p-1"
      >
        {(
          [
            { key: 'todo', label: 'Teendők', count: todoCount },
            { key: 'log', label: 'Napló', count: null },
            { key: 'skipped', label: 'Kihagyott', count: null }
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            disabled={pending}
            onClick={() => push({ tab: t.key, type: null, dir: 'all', page: 1 })}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
              tab === t.key
                ? 'bg-ink text-white'
                : 'text-ink-secondary hover:bg-surface hover:text-ink'
            )}
          >
            {t.label}
            {t.count != null && t.count > 0 ? (
              <span
                className={cn(
                  'tabular-nums text-[12px]',
                  tab === t.key ? 'text-white/80' : 'text-ink-muted'
                )}
              >
                {t.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2" role="search">
        <form
          className="relative min-w-[12rem] flex-1"
          onSubmit={(e) => {
            e.preventDefault()
            push({ q: qDraft, page: 1 })
          }}
        >
          <label className="sr-only" htmlFor="af-search">
            Keresés
          </label>
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
            aria-hidden
          />
          <Input
            id="af-search"
            value={qDraft}
            onChange={(e) => setQDraft(e.target.value)}
            placeholder={tab === 'log' ? 'Számlaszám…' : 'Számlaszám vagy tétel neve…'}
            className="pl-8 pr-8"
            disabled={pending}
          />
          {qDraft ? (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-muted hover:bg-subtle hover:text-ink"
              aria-label="Keresés törlése"
              onClick={() => {
                setQDraft('')
                push({ q: '', page: 1 })
              }}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </form>

        {tab === 'todo' ? (
          <div className="w-[13rem] shrink-0">
            <label className="sr-only" htmlFor="af-type">
              Teendő típusa
            </label>
            <MenuSelect
              id="af-type"
              value={type}
              allowEmpty={false}
              disabled={pending}
              options={[
                { value: 'price', label: `Árváltozás (${counts.price})` },
                { value: 'unknown', label: `Ismeretlen tétel (${counts.unknown})` }
              ]}
              onChange={(v) => push({ type: v as ArFigyeloTodoType, dir: 'all', sort: 'delta_desc', page: 1 })}
            />
          </div>
        ) : null}

        {tab === 'todo' && type === 'price' ? (
          <div className="w-[11.5rem] shrink-0">
            <label className="sr-only" htmlFor="af-dir">
              Irány
            </label>
            <MenuSelect
              id="af-dir"
              value={direction}
              allowEmpty={false}
              disabled={pending}
              options={DIR_OPTIONS}
              onChange={(v) => push({ dir: v as ArFigyeloDirection, page: 1 })}
            />
          </div>
        ) : null}

        {tab === 'todo' && type === 'price' ? (
          <div className="w-[14rem] shrink-0">
            <label className="sr-only" htmlFor="af-sort">
              Rendezés
            </label>
            <MenuSelect
              id="af-sort"
              value={sort}
              allowEmpty={false}
              disabled={pending}
              options={SORT_OPTIONS}
              onChange={(v) => push({ sort: v as ArFigyeloSort, page: 1 })}
            />
          </div>
        ) : null}

        <div className="w-[9.5rem] shrink-0">
          <label className="sr-only" htmlFor="af-kind">
            Anyagfajta
          </label>
          <MenuSelect
            id="af-kind"
            value={kind}
            allowEmpty={false}
            disabled={pending}
            options={KIND_OPTIONS}
            onChange={(v) => push({ kind: v as ArFigyeloKindFilter, page: 1 })}
          />
        </div>

        {suppliers.length > 1 ? (
          <div className="w-[12rem] shrink-0">
            <label className="sr-only" htmlFor="af-supplier">
              Beszállító
            </label>
            <MenuSelect
              id="af-supplier"
              value={supplierId || 'all'}
              allowEmpty={false}
              disabled={pending}
              options={[
                { value: 'all', label: 'Minden beszállító' },
                ...suppliers.map((s) => ({ value: s.id, label: s.name }))
              ]}
              onChange={(v) => push({ supplier: v === 'all' ? '' : v, page: 1 })}
            />
          </div>
        ) : null}

        <p className="shrink-0 text-hint tabular-nums text-ink-muted">
          {from}–{to} / {total}
        </p>
      </div>

      {activeFilters.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              disabled={pending}
              onClick={() => push(f.clear)}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-subtle px-2 py-0.5 text-[12px] text-ink-secondary hover:text-ink"
              aria-label={`Szűrő törlése: ${f.label}`}
            >
              {f.label}
              <X className="size-3" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            disabled={pending}
            className="text-[12px] text-ink-muted underline hover:text-ink"
            onClick={() => {
              setQDraft('')
              push({ kind: 'all', supplier: '', dir: 'all', q: '', page: 1 })
            }}
          >
            Szűrők törlése
          </button>
        </div>
      ) : null}

      {tab === 'todo' && type === 'price' && rows.length > 0 ? (
        <label className="flex items-center gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            className="size-3.5"
            checked={recalcSell}
            disabled={pending}
            onChange={(e) => setRecalcSell(e.target.checked)}
          />
          Frissítéskor az eladási árat is újraszámolom (a termék árrés szorzójával)
        </label>
      ) : null}

      {selectedRows.length > 0 && tab !== 'log' ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-subtle/50 px-3 py-2">
          <span className="text-[13px] text-ink-secondary">{selectedRows.length} kijelölve</span>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setSelected(new Set())}>
            Kijelölés törlése
          </Button>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {tab === 'todo' && type === 'price' ? (
              <>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => setBulkConfirm('dismiss')}>
                  Maradjon a régi ár ({selectedRows.length})
                </Button>
                <Button size="sm" disabled={pending} onClick={() => setBulkConfirm('accept')}>
                  Frissítem az árakat ({selectedRows.length})
                </Button>
              </>
            ) : null}
            {tab === 'todo' && type === 'unknown' ? (
              <>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => setBulkConfirm('ignore')}>
                  Ezekkel nem foglalkozunk ({selectedRows.length})
                </Button>
                {selectedRows.some((r) => r.aiSuggestedMaterialId) ? (
                  <Button size="sm" disabled={pending} onClick={() => setBulkConfirm('tips')}>
                    Elfogadom a tippeket ({selectedRows.filter((r) => r.aiSuggestedMaterialId).length})
                  </Button>
                ) : null}
              </>
            ) : null}
            {tab === 'skipped' ? (
              <Button
                size="sm"
                disabled={pending}
                onClick={() =>
                  run(() => restoreSkippedAction(selectedRows.map((r) => r.id)), undefined, () =>
                    setSelected(new Set())
                  )
                }
              >
                Mégis figyeljük ({selectedRows.length})
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === 'log' ? (
        <LogTable rows={logRows} pending={pending} onRevert={(id) => run(() => revertPriceHistoryAction(id))} />
      ) : rows.length === 0 ? (
        <EmptyState tab={tab} type={type} counts={counts} filtered={activeFilters.length > 0} onSwitch={(t) => push({ type: t, dir: 'all', page: 1 })} />
      ) : tab === 'todo' && type === 'price' ? (
        <ArFigyeloPriceTable
          rows={rows}
          pending={pending}
          selected={selected}
          allSelected={allSelected}
          someSelected={someSelected}
          recalcSell={recalcSell}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onAccept={onAccept}
          onDismiss={(row) =>
            run(() => dismissPriceProposalAction(row.id), 'Rendben, a régi ár marad.')
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-ink-secondary">
                <th className="w-10 px-2 py-2">
                  <input
                    type="checkbox"
                    className="size-3.5"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected
                    }}
                    aria-label="Az oldalon láthatók kijelölése"
                    onChange={toggleAll}
                  />
                </th>
                <th className="px-3 py-2 font-medium">
                  {tab === 'skipped' ? 'Kihagyott tétel' : 'Tétel'}
                </th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Műveletek</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {tab === 'todo' && type === 'unknown'
                ? rows.map((row) => (
                    <ArFigyeloUnknownRow
                      key={row.id}
                      row={row}
                      pending={pending}
                      selected={selected.has(row.id)}
                      onToggle={() => toggle(row.id)}
                      onAcceptTip={(pick) =>
                        run(() =>
                          acceptAiMatchAction({
                            proposalId: row.id,
                            proposalIds: row.proposalIds,
                            ...pick
                          })
                        )
                      }
                      onRejectTip={() =>
                        run(() => rejectAiMatchAction({ proposalIds: row.proposalIds }), 'Rendben, ezt a tippet elvetettük.')
                      }
                      onMapOther={() => setMapFor(row)}
                      onIgnore={() => {
                        const pattern = row.groupKey || row.lineDescription?.trim() || ''
                        run(
                          () =>
                            ignoreMatchGroupAction({
                              proposalIds: row.proposalIds,
                              pattern,
                              supplierId: row.supplierId
                            }),
                          'Rendben — ezt a tételt ezentúl nem mutatjuk.'
                        )
                      }}
                    />
                  ))
                : rows.map((row) => (
                    <SkippedRow
                      key={row.id}
                      row={row}
                      pending={pending}
                      selected={selected.has(row.id)}
                      onToggle={() => toggle(row.id)}
                      onRestore={() => run(() => restoreSkippedAction([row.id]))}
                    />
                  ))}
            </tbody>
          </table>
        </div>
      )}

      {total > limit ? (
        <div className="flex items-center justify-end gap-1.5">
          <Button size="sm" variant="secondary" disabled={page <= 1 || pending} onClick={() => push({ page: page - 1 })}>
            Előző
          </Button>
          <Button size="sm" variant="secondary" disabled={page * limit >= total || pending} onClick={() => push({ page: page + 1 })}>
            Következő
          </Button>
        </div>
      ) : null}

      {bulkConfirm ? (
        <Dialog
          title={
            bulkConfirm === 'accept'
              ? `Frissítsük ${selectedRows.length} anyag beszerzési árát?`
              : bulkConfirm === 'dismiss'
                ? `Maradjon a régi ár ${selectedRows.length} anyagnál?`
                : bulkConfirm === 'tips'
                  ? 'Elfogadod a kijelölt tippeket?'
                  : `Ne foglalkozzunk ezzel a(z) ${selectedRows.length} tétellel?`
          }
          body={
            bulkConfirm === 'accept'
              ? recalcSell
                ? 'A beszerzési árat és az eladási árat is frissítjük (árrés szorzóval). A Napló fülön bármikor visszavonhatod.'
                : 'Csak a beszerzési ár változik, az eladási ár marad. A Napló fülön bármikor visszavonhatod.'
              : bulkConfirm === 'dismiss'
                ? 'Ha ugyanez az ár jön újra, nem kérdezünk rá még egyszer.'
                : bulkConfirm === 'tips'
                  ? 'Megjegyezzük a párosítást, és legközelebb magától felismerjük ezeket a tételeket.'
                  : 'A következő számlákon sem mutatjuk őket. A Beállításokban visszakapcsolhatod.'
          }
          confirmLabel={
            bulkConfirm === 'accept'
              ? 'Igen, frissítem'
              : bulkConfirm === 'dismiss'
                ? 'Igen, maradjon'
                : bulkConfirm === 'tips'
                  ? 'Igen, elfogadom'
                  : 'Igen, ne foglalkozzunk vele'
          }
          pending={pending}
          onCancel={() => setBulkConfirm(null)}
          onConfirm={() => {
            const mode = bulkConfirm
            const snapshot = selectedRows
            setBulkConfirm(null)
            run(
              () => {
                if (mode === 'accept') return bulkAcceptPendingAction(snapshot.map((r) => r.id), { recalcSell })
                if (mode === 'dismiss') return bulkDismissPendingAction(snapshot.map((r) => r.id))
                if (mode === 'tips') {
                  return bulkAcceptAiTipsAction(
                    snapshot
                      .filter((r) => r.aiSuggestedKind && r.aiSuggestedMaterialId)
                      .map((r) => ({
                        proposalIds: r.proposalIds,
                        materialKind: r.aiSuggestedKind!,
                        materialId: r.aiSuggestedMaterialId!
                      }))
                  )
                }
                return bulkIgnoreMatchGroupsAction(
                  snapshot
                    .filter((r) => r.supplierId)
                    .map((r) => ({
                      proposalIds: r.proposalIds,
                      pattern: r.groupKey || r.lineDescription?.trim() || r.id,
                      supplierId: r.supplierId!
                    }))
                )
              },
              undefined,
              () => setSelected(new Set())
            )
          }}
        />
      ) : null}

      {confirmRow ? (
        <Dialog
          title="Biztosan frissítjük az árat?"
          body={
            <>
              <span className="font-medium text-ink">{confirmRow.materialName ?? 'Anyag'}</span>:{' '}
              {fmtPrice(liveDelta(confirmRow).base, confirmRow.priceUnit)} →{' '}
              {fmtPrice(confirmRow.proposedPriceNet, confirmRow.priceUnit)}. Számla:{' '}
              {confirmRow.supplierName} · {confirmRow.invoiceNumber}.
              {liveDelta(confirmRow).base == null
                ? ' Eddig nem volt beszerzési ár rögzítve.'
                : ' Nagy változás — nézd meg a számlát, ha bizonytalan vagy.'}
            </>
          }
          extra={
            <label className="flex items-start gap-2 text-[13px] text-ink">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={recalcSell}
                onChange={(e) => setRecalcSell(e.target.checked)}
              />
              <span>Az eladási árat is számold újra a megszokott haszonnal.</span>
            </label>
          }
          confirmLabel="Igen, frissítem"
          pending={pending}
          onCancel={() => setConfirmRow(null)}
          onConfirm={() => {
            const id = confirmRow.id
            const sell = recalcSell
            setConfirmRow(null)
            run(() => acceptPriceProposalAction({ proposalId: id, recalcSell: sell }), 'Az új ár bekerült.')
          }}
        />
      ) : null}

      {mapFor ? (
        <ArFigyeloMaterialMapDialog
          row={mapFor}
          pending={pending}
          onClose={() => setMapFor(null)}
          onPick={({ materialKind, materialId }) => {
            const row = mapFor
            run(
              () =>
                row.aiSuggestedMaterialId
                  ? acceptAiMatchAction({
                      proposalId: row.id,
                      proposalIds: row.proposalIds,
                      materialKind,
                      materialId
                    })
                  : saveMaterialMapAction({
                      proposalId: row.id,
                      proposalIds: row.proposalIds,
                      materialKind,
                      materialId
                    }),
              undefined,
              () => setMapFor(null)
            )
          }}
        />
      ) : null}

    </div>
  )
}

function SkippedRow({
  row,
  pending,
  selected,
  onToggle,
  onRestore
}: {
  row: ArFigyeloProposalRow
  pending: boolean
  selected: boolean
  onToggle: () => void
  onRestore: () => void
}) {
  return (
    <tr className={cn('border-b border-border last:border-0', selected && 'bg-subtle/40')}>
      <td className="w-10 px-2 py-2.5 align-top">
        <input type="checkbox" className="mt-0.5 size-3.5" checked={selected} aria-label="Sor kijelölése" onChange={onToggle} />
      </td>
      <td className="px-3 py-2.5 align-top">
        <div className="font-medium text-ink">{row.lineDescription ?? row.materialName ?? 'Tétel'}</div>
        <div className="mt-0.5 text-hint text-ink-muted">
          {row.supplierName ?? 'Beszállító'} · {fmtDate(row.invoiceIssueDate)} · {row.invoiceNumber}
        </div>
        <div className="mt-0.5 text-hint text-ink-secondary">
          Miért hagytuk ki: {humanizeSkipReason(row.skipReason)}
        </div>
      </td>
      <td className="px-3 py-2.5 align-top">
        <div className="flex justify-end">
          <Button size="sm" variant="secondary" disabled={pending} onClick={onRestore}>
            Mégis figyeljük
          </Button>
        </div>
      </td>
    </tr>
  )
}

function LogTable({
  rows,
  pending,
  onRevert
}: {
  rows: ArFigyeloHistoryRow[]
  pending: boolean
  onRevert: (id: string) => void
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-md border border-border bg-surface px-4 py-10 text-center text-body text-ink-secondary">
        Még nem frissítettél árat. Amit frissítesz, itt látod, és vissza is vonhatod.
      </div>
    )
  }
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border text-ink-secondary">
            <th className="px-3 py-2 font-medium">Mikor</th>
            <th className="px-3 py-2 font-medium">Anyag</th>
            <th className="px-3 py-2 font-medium tabular-nums">Régi → új</th>
            <th className="px-3 py-2 font-medium">Ki</th>
            <th className="px-3 py-2 font-medium">
              <span className="sr-only">Műveletek</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={cn('border-b border-border last:border-0', r.revertedAt && 'text-ink-muted')}>
              <td className="px-3 py-2.5 align-top whitespace-nowrap">{fmtDateTime(r.createdAt)}</td>
              <td className="px-3 py-2.5 align-top">
                <div className="font-medium text-ink">{r.materialName ?? 'Anyag'}</div>
                <div className="text-hint text-ink-muted">
                  {r.supplierName ?? '—'}
                  {r.invoiceNumber ? ` · ${r.invoiceNumber}` : ''}
                  {r.invoiceIssueDate ? ` · ${fmtDate(r.invoiceIssueDate)}` : ''}
                </div>
              </td>
              <td className="px-3 py-2.5 align-top tabular-nums">
                {fmtPrice(r.oldPriceNet, r.priceUnit)} → {fmtPrice(r.newPriceNet, r.priceUnit)}
                {r.recalcSell ? <div className="text-hint text-ink-muted">eladási ár is</div> : null}
              </td>
              <td className="px-3 py-2.5 align-top">
                {r.auto ? 'Automatikus' : 'Kézi'}
                {r.revertedAt ? <div className="text-hint">Visszavonva {fmtDateTime(r.revertedAt)}</div> : null}
              </td>
              <td className="px-3 py-2.5 align-top">
                <div className="flex justify-end">
                  {!r.revertedAt && r.oldPriceNet != null ? (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => onRevert(r.id)}>
                      Visszavonás
                    </Button>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function EmptyState({
  tab,
  type,
  counts,
  filtered,
  onSwitch
}: {
  tab: ArFigyeloTab
  type: ArFigyeloTodoType
  counts: ArFigyeloCounts
  filtered: boolean
  onSwitch: (t: ArFigyeloTodoType) => void
}) {
  let text = 'Nincs találat.'
  let switchTo: ArFigyeloTodoType | null = null
  if (filtered) text = 'Ezekkel a szűrőkkel nincs találat.'
  else if (tab === 'skipped') text = 'Nincs kihagyott tétel.'
  else if (type === 'price') {
    text = 'Nincs árváltozás, amiről dönteni kell.'
    if (counts.unknown > 0) switchTo = 'unknown'
  } else {
    text = 'Minden tételt felismerünk — nincs ismeretlen.'
    if (counts.price > 0) switchTo = 'price'
  }
  return (
    <div className="rounded-md border border-border bg-surface px-4 py-10 text-center">
      <p className="text-body text-ink-secondary">{text}</p>
      {switchTo ? (
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => onSwitch(switchTo!)}>
          {switchTo === 'unknown'
            ? `${counts.unknown} ismeretlen tétel megnézése`
            : `${counts.price} árváltozás megnézése`}
        </Button>
      ) : null}
    </div>
  )
}

function Dialog({
  title,
  body,
  extra,
  confirmLabel,
  pending,
  onCancel,
  onConfirm
}: {
  title: string
  body: ReactNode
  extra?: ReactNode
  confirmLabel: string
  pending: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="af-dialog-title"
    >
      <div className="w-full max-w-md space-y-3 rounded-md border border-border bg-surface p-4 shadow-elev3">
        <h2 id="af-dialog-title" className="text-body font-semibold text-ink">
          {title}
        </h2>
        <p className="text-body text-ink-secondary">{body}</p>
        {extra}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" autoFocus disabled={pending} onClick={onCancel}>
            Mégse
          </Button>
          <Button size="sm" disabled={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}
