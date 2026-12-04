'use client'

import { ArrowDown, ArrowUp, Eye } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  useTransition
} from 'react'
import { toast } from 'sonner'

import { MapSheetDialog } from '@/components/price-watch/map-sheet-dialog'
import {
  fmtAmount,
  fmtDate,
  fmtNetM2,
  fmtDateTime,
  fmtFt,
  fmtGrossFromNet,
  fmtMargin,
  fmtMatchKey,
  fmtPct,
  fmtPrice,
  impliedMarginFactor,
  marginChipTone,
  projectedSellGross
} from '@/components/price-watch/format'
import { PageHeader } from '@/components/patterns/page-header'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import {
  acceptPriceChangeAction,
  acceptTipAction,
  bulkAcceptPriceChangesAction,
  bulkDismissPriceChangesAction,
  dismissPriceChangeAction,
  ignoreUnmappedKeyAction,
  mapLineToSheetAction,
  revertPriceLogAction,
  runPriceWatchNowAction
} from '@/lib/price-watch/actions'
import type {
  ChangeRow,
  LogRow,
  PriceWatchCounts,
  PriceWatchTab,
  UnmappedRow
} from '@/lib/price-watch/queries'
import { grossFromNet } from '@/lib/sheet-materials/parse'
import { cn } from '@/lib/utils'

type WatchedSupplier = { id: string; name: string }

type Props = {
  tab: PriceWatchTab
  page: number
  limit: number
  total: number
  counts: PriceWatchCounts
  changes: ChangeRow[]
  unmapped: UnmappedRow[]
  logRows: LogRow[]
  watchedSuppliers: WatchedSupplier[]
  lastRunHint: string | null
}

export function PriceWatchClient(props: Props) {
  const {
    tab,
    page,
    limit,
    total,
    counts,
    changes,
    unmapped,
    logRows,
    watchedSuppliers,
    lastRunHint
  } = props
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [mapLineId, setMapLineId] = useState<string | null>(null)
  const [confirmIds, setConfirmIds] = useState<string[] | null>(null)
  const [invoiceRow, setInvoiceRow] = useState<ChangeRow | null>(null)

  useEffect(() => {
    setSelected(new Set())
    setConfirmIds(null)
    setInvoiceRow(null)
  }, [tab, page])

  function push(next: { tab?: PriceWatchTab; page?: number }) {
    const sp = new URLSearchParams()
    const t = next.tab ?? tab
    if (t !== 'changes') sp.set('tab', t)
    const p = next.page ?? 1
    if (p > 1) sp.set('page', String(p))
    const qs = sp.toString()
    router.push(qs ? `/ar-figyelo?${qs}` : '/ar-figyelo')
  }

  function run(
    fn: () => Promise<{ ok: boolean; message?: string }>,
    okFallback?: string
  ) {
    startTransition(async () => {
      const r = await fn()
      if (!r?.ok) {
        toast.error(r?.message ?? 'Nem sikerült.')
        router.refresh()
        return
      }
      if (r.message || okFallback) toast.success(r.message ?? okFallback)
      router.refresh()
    })
  }

  const pageIds = useMemo(() => changes.map((c) => c.id), [changes])
  const selectedRows = changes.filter((c) => selected.has(c.id))
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id))
  const someSelected = selectedRows.length > 0 && !allSelected

  const from = total === 0 ? 0 : (page - 1) * limit + 1
  const to = Math.min(page * limit, total)
  const hasSelection = selectedRows.length > 0

  return (
    <div className={cn('space-y-3', hasSelection && tab === 'changes' && 'pb-20')}>
      <PageHeader
        title="Ár figyelő"
        icon={Eye}
        accent="slate"
        className="mb-2"
        actions={
          <Button
            variant="secondary"
            loading={pending && !confirmIds && !mapLineId && !hasSelection}
            disabled={pending}
            onClick={() => run(() => runPriceWatchNowAction())}
          >
            Számlák ellenőrzése
          </Button>
        }
      />

      <div className="space-y-1.5">
        {watchedSuppliers.length === 0 ? (
          <p className="text-[13px] text-ink-secondary">
            Még nincs figyelt beszállító.{' '}
            <Link
              href="/beszallitok"
              className="font-medium text-ink underline-offset-2 hover:underline"
            >
              Beszállítók
            </Link>
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] text-ink-secondary">
              Jelenleg a következő beszállítók vannak figyelve:
            </span>
            {watchedSuppliers.map((s) => (
              <StatusBadge key={s.id} tone="neutral" variant="outline">
                {s.name}
              </StatusBadge>
            ))}
          </div>
        )}
        {lastRunHint ? (
          <p className="text-hint text-ink-muted">{lastRunHint}</p>
        ) : null}
      </div>

      <div
        role="tablist"
        aria-label="Ár figyelő nézetek"
        className="flex flex-wrap gap-1.5"
      >
        {(
          [
            { key: 'changes' as const, label: 'Árváltozás', count: counts.changes },
            { key: 'unmapped' as const, label: 'Párosítandó', count: counts.unmapped },
            { key: 'log' as const, label: 'Napló', count: null as number | null }
          ] as const
        ).map((t) => {
          const active = tab === t.key
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={pending}
              onClick={() => push({ tab: t.key, page: 1 })}
              className={cn(
                'h-7 rounded-md px-2.5 text-hint font-medium transition-colors',
                active
                  ? 'bg-ink text-surface'
                  : 'bg-subtle text-ink-secondary hover:bg-border/60 hover:text-ink'
              )}
            >
              {t.label}
              {t.count != null ? ` (${t.count})` : ''}
            </button>
          )
        })}
      </div>

      <p className="text-hint tabular-nums text-ink-muted">
        {from}–{to} / {total}
      </p>

      {tab === 'changes' ? (
        <ChangesTable
          rows={changes}
          pending={pending}
          selected={selected}
          allSelected={allSelected}
          someSelected={someSelected}
          onToggleAll={() => setSelected(allSelected ? new Set() : new Set(pageIds))}
          onToggle={(id) =>
            setSelected((prev) => {
              const n = new Set(prev)
              if (n.has(id)) n.delete(id)
              else n.add(id)
              return n
            })
          }
          onAccept={(row) => setConfirmIds([row.id])}
          onDismiss={(id) => run(() => dismissPriceChangeAction(id))}
          onOpenInvoice={(row) => setInvoiceRow(row)}
        />
      ) : null}

      {tab === 'unmapped' ? (
        <UnmappedTable
          rows={unmapped}
          pending={pending}
          onAcceptTip={(row) => {
            if (!row.tip) return
            run(() =>
              acceptTipAction({ lineId: row.id, materialId: row.tip!.materialId })
            )
          }}
          onMapOther={(id) => setMapLineId(id)}
          onIgnore={(id) => run(() => ignoreUnmappedKeyAction({ lineId: id }))}
        />
      ) : null}

      {tab === 'log' ? (
        <LogTable
          rows={logRows}
          pending={pending}
          onRevert={(id) => run(() => revertPriceLogAction(id))}
        />
      ) : null}

      {total > limit ? (
        <div className="flex justify-end gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1 || pending}
            onClick={() => push({ page: page - 1 })}
          >
            Előző
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={page * limit >= total || pending}
            onClick={() => push({ page: page + 1 })}
          >
            Következő
          </Button>
        </div>
      ) : null}

      <MapSheetDialog
        open={mapLineId != null}
        pending={pending}
        onClose={() => setMapLineId(null)}
        onPick={(materialId) => {
          const lineId = mapLineId
          if (!lineId) return
          setMapLineId(null)
          run(() => mapLineToSheetAction({ lineId, materialId }))
        }}
      />

      {confirmIds ? (
        <ConfirmDialog
          rows={changes.filter((c) => confirmIds.includes(c.id))}
          pending={pending}
          onCancel={() => setConfirmIds(null)}
          onConfirm={() => {
            const ids = confirmIds
            setConfirmIds(null)
            run(() =>
              ids.length === 1
                ? acceptPriceChangeAction({ changeId: ids[0]! })
                : bulkAcceptPriceChangesAction(ids)
            )
          }}
        />
      ) : null}

      {invoiceRow ? (
        <InvoiceEvidenceDialog
          row={invoiceRow}
          onClose={() => setInvoiceRow(null)}
        />
      ) : null}

      {hasSelection && tab === 'changes' ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border-strong bg-canvas/95 px-4 py-2.5 backdrop-blur md:left-[var(--sidebar-width)]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-body text-ink">
                {selectedRows.length} kijelölve
              </span>
              <span className="text-hint text-ink-muted">
                Eladási ár is újraszámolódik.
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                onClick={() => setSelected(new Set())}
              >
                Kijelölés törlése
              </Button>
            </div>
            <div className="flex gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  run(() =>
                    bulkDismissPriceChangesAction(selectedRows.map((r) => r.id))
                  )
                }
              >
                Marad ({selectedRows.length})
              </Button>
              <Button
                size="sm"
                disabled={pending}
                onClick={() => setConfirmIds(selectedRows.map((r) => r.id))}
              >
                Új ár ({selectedRows.length})
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** Nyíl + előjeles % — szó nélkül; a11y labelben Drágább/Olcsóbb. */
function DeltaChip({ deltaPct }: { deltaPct: number | null }) {
  if (deltaPct == null) {
    return (
      <span
        className="inline-flex items-center rounded bg-info-soft px-1.5 py-0.5 text-[12.5px] font-semibold text-info-ink"
        aria-label="Új ár"
      >
        Új
      </span>
    )
  }
  if (deltaPct === 0) {
    return (
      <span
        className="tabular-nums text-[12.5px] font-semibold text-ink-muted"
        aria-label="Változatlan"
      >
        0%
      </span>
    )
  }
  const up = deltaPct > 0
  const Icon = up ? ArrowUp : ArrowDown
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[12.5px] font-semibold tabular-nums',
        up
          ? 'bg-danger-soft text-danger-ink'
          : 'bg-success-soft text-success-ink'
      )}
      aria-label={up ? `Drágább ${fmtPct(deltaPct)}` : `Olcsóbb ${fmtPct(deltaPct)}`}
    >
      <Icon className="size-3.5 shrink-0" strokeWidth={2.5} aria-hidden />
      {fmtPct(deltaPct)}
    </span>
  )
}

function changeRowTint(row: ChangeRow, selected: boolean): string {
  if (selected) return 'border-l-ink/25 bg-subtle/50'
  if (row.status === 'suspect') return 'border-l-danger bg-danger-soft/30'
  if (row.deltaPct != null && row.deltaPct > 0) {
    return 'border-l-danger bg-danger-soft/20'
  }
  if (row.deltaPct != null && row.deltaPct < 0) {
    return 'border-l-success bg-success-soft/20'
  }
  return 'border-l-transparent'
}

type ChangeGroup = {
  materialId: string
  materialName: string
  rows: ChangeRow[]
}

/** Anyagonként csoport; csoporton belül és csoportok közt is +Δ% szerint. */
function groupChangesByMaterial(rows: ChangeRow[]): ChangeGroup[] {
  const byId = new Map<string, ChangeRow[]>()
  for (const r of rows) {
    const list = byId.get(r.materialId)
    if (list) list.push(r)
    else byId.set(r.materialId, [r])
  }

  const deltaDesc = (a: ChangeRow, b: ChangeRow) => {
    if (a.deltaPct == null && b.deltaPct == null) return 0
    if (a.deltaPct == null) return 1
    if (b.deltaPct == null) return -1
    return b.deltaPct - a.deltaPct
  }

  const groups: ChangeGroup[] = []
  for (const [materialId, list] of byId) {
    list.sort(deltaDesc)
    groups.push({
      materialId,
      materialName: list[0]!.materialName,
      rows: list
    })
  }

  groups.sort((ga, gb) => deltaDesc(ga.rows[0]!, gb.rows[0]!))
  return groups
}

function cheapestIdInGroup(rows: ChangeRow[]): string | null {
  if (rows.length < 2) return null
  let best = rows[0]!
  for (const r of rows) {
    if (r.pricePerUnit < best.pricePerUnit) best = r
  }
  return best.id
}

function ChangesTable({
  rows,
  pending,
  selected,
  allSelected,
  someSelected,
  onToggleAll,
  onToggle,
  onAccept,
  onDismiss,
  onOpenInvoice
}: {
  rows: ChangeRow[]
  pending: boolean
  selected: Set<string>
  allSelected: boolean
  someSelected: boolean
  onToggleAll: () => void
  onToggle: (id: string) => void
  onAccept: (row: ChangeRow) => void
  onDismiss: (id: string) => void
  onOpenInvoice: (row: ChangeRow) => void
}) {
  if (rows.length === 0) {
    return <Empty>Nincs árváltozás.</Empty>
  }

  const groups = groupChangesByMaterial(rows)

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[1080px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border bg-subtle/40 text-ink-secondary">
            <th className="w-9 px-2 py-1.5">
              <input
                type="checkbox"
                className="size-3.5"
                checked={allSelected}
                ref={(el) => {
                  if (el) el.indeterminate = someSelected
                }}
                aria-label="Az oldalon láthatók kijelölése"
                onChange={onToggleAll}
              />
            </th>
            <th className="px-3 py-1.5 font-medium">Beszállító / számla</th>
            <th className="whitespace-nowrap px-3 py-1.5 text-right font-medium">
              Beszerzés most
            </th>
            <th className="whitespace-nowrap px-3 py-1.5 font-medium">Δ</th>
            <th className="whitespace-nowrap px-3 py-1.5 text-right font-medium">
              Számlán
            </th>
            <th className="px-3 py-1.5">
              <span className="sr-only">Műveletek</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => {
            const head = group.rows[0]!
            const cheapestId = cheapestIdInGroup(group.rows)
            return (
              <Fragment key={group.materialId}>
                <tr className="border-b border-border bg-subtle/50">
                  <td colSpan={6} className="px-3 py-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/torzsadatok/alapanyagok/tablas-anyagok/${group.materialId}`}
                        className="font-medium text-ink hover:underline"
                      >
                        {group.materialName}
                      </Link>
                      <span className="tabular-nums text-hint text-ink-muted">
                        beállított árrés {fmtMargin(head.marginFactor)}
                      </span>
                      {head.currentSell != null ? (
                        <span className="tabular-nums text-hint text-ink-muted">
                          eladás {fmtGrossFromNet(head.currentSell, head.vatPercent)}
                        </span>
                      ) : null}
                      {group.rows.length > 1 ? (
                        <span className="text-hint text-ink-muted">
                          {group.rows.length} ajánlat
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
                {group.rows.map((row) => {
                  const base = row.currentPurchase ?? row.basePrice
                  const isCheapest = cheapestId != null && row.id === cheapestId
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        'border-b border-border border-l-[3px] last:border-b-0',
                        changeRowTint(row, selected.has(row.id))
                      )}
                    >
                      <td className="px-2 py-1.5 align-middle">
                        <input
                          type="checkbox"
                          className="size-3.5"
                          checked={selected.has(row.id)}
                          aria-label={`${row.supplierName} kijelölése`}
                          onChange={() => onToggle(row.id)}
                        />
                      </td>
                      <td className="px-3 py-1.5 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-ink">
                            {row.supplierName}
                          </span>
                          <span className="whitespace-nowrap tabular-nums text-hint text-ink-muted">
                            {fmtDate(row.invoiceDate)} ·{' '}
                            <button
                              type="button"
                              className="font-medium text-ink underline-offset-2 hover:underline"
                              onClick={() => onOpenInvoice(row)}
                            >
                              {row.invoiceNumber}
                            </button>
                          </span>
                          {isCheapest ? (
                            <StatusBadge tone="success" variant="outline">
                              Legolcsóbb
                            </StatusBadge>
                          ) : null}
                          {row.status === 'suspect' ? (
                            <StatusBadge tone="danger" variant="solid">
                              Ellenőrizd
                            </StatusBadge>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right align-middle tabular-nums text-ink">
                        {fmtNetM2(base)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 align-middle">
                        <DeltaChip deltaPct={row.deltaPct} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right align-middle tabular-nums font-semibold text-ink">
                        {fmtNetM2(row.pricePerUnit)}
                      </td>
                      <td className="px-3 py-1.5 align-middle">
                        <div className="flex justify-end gap-1 whitespace-nowrap">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => onDismiss(row.id)}
                          >
                            Marad
                          </Button>
                          <Button
                            size="sm"
                            disabled={pending}
                            onClick={() => onAccept(row)}
                          >
                            Új ár
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function fmtDimsMm(
  lengthMm: number | null | undefined,
  widthMm: number | null | undefined,
  thicknessMm: number | null | undefined
): string | null {
  if (lengthMm == null || widthMm == null || !lengthMm || !widthMm) return null
  return `${lengthMm}×${widthMm}${
    thicknessMm != null ? `×${thicknessMm}` : ''
  }`
}

function UnmappedTable({
  rows,
  pending,
  onAcceptTip,
  onMapOther,
  onIgnore
}: {
  rows: UnmappedRow[]
  pending: boolean
  onAcceptTip: (row: UnmappedRow) => void
  onMapOther: (id: string) => void
  onIgnore: (id: string) => void
}) {
  if (rows.length === 0) {
    return <Empty>Nincs párosítandó.</Empty>
  }
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border bg-subtle/40 text-ink-secondary">
            <th className="px-3 py-1.5 font-medium">Számlán</th>
            <th className="px-3 py-1.5 text-right font-medium">Ár / tábla</th>
            <th className="px-3 py-1.5 font-medium">Nálunk (tipp)</th>
            <th className="px-3 py-1.5">
              <span className="sr-only">Műveletek</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const invDims = fmtDimsMm(row.lengthMm, row.widthMm, row.thicknessMm)
            const tipDims = row.tip
              ? fmtDimsMm(
                  row.tip.lengthMm,
                  row.tip.widthMm,
                  row.tip.thicknessMm
                )
              : null
            const sure = row.tip?.level === 'sure'
            return (
              <tr key={row.id} className="border-b border-border last:border-0">
                <td className="px-3 py-1.5 align-middle">
                  <div className="font-medium text-ink">
                    {row.description ?? fmtMatchKey(row.key)}
                    {invDims ? (
                      <span className="ml-1.5 tabular-nums font-normal text-ink-muted">
                        {invDims}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-hint text-ink-muted">
                    <span className="text-ink-secondary">{row.supplierName}</span>
                    {' · '}
                    <span className="tabular-nums">
                      {fmtDate(row.invoiceDate)} · {row.invoiceNumber}
                    </span>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-1.5 text-right align-middle tabular-nums text-ink">
                  {fmtFt(row.unitPriceHuf)}
                </td>
                <td className="px-3 py-1.5 align-middle">
                  {row.tip ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-ink">
                        {row.tip.name}
                        {tipDims ? (
                          <span className="ml-1.5 tabular-nums font-normal text-ink-muted">
                            {tipDims}
                          </span>
                        ) : null}
                      </span>
                      <StatusBadge
                        tone={sure ? 'success' : 'warning'}
                        variant={sure ? 'solid' : 'soft'}
                      >
                        {sure ? 'Biztos' : 'Lehet'}
                      </StatusBadge>
                    </div>
                  ) : (
                    <StatusBadge tone="neutral" variant="outline">
                      Nincs tipp
                    </StatusBadge>
                  )}
                </td>
                <td className="px-3 py-1.5 align-middle">
                  <div className="flex justify-end gap-1 whitespace-nowrap">
                    {sure ? (
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => onAcceptTip(row)}
                      >
                        Igen, ez az
                      </Button>
                    ) : row.tip ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={pending}
                        onClick={() => onAcceptTip(row)}
                      >
                        Igen, ez az
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant={row.tip ? 'ghost' : 'secondary'}
                      disabled={pending}
                      onClick={() => onMapOther(row.id)}
                    >
                      Másik…
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => onIgnore(row.id)}
                    >
                      Nem figyeljük
                    </Button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LogTable({
  rows,
  pending,
  onRevert
}: {
  rows: LogRow[]
  pending: boolean
  onRevert: (id: string) => void
}) {
  if (rows.length === 0) {
    return <Empty>Még nem frissítettél árat. Amit frissítesz, itt látod.</Empty>
  }
  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border bg-subtle/40 text-ink-secondary">
            <th className="px-3 py-2 font-medium">Mikor</th>
            <th className="px-3 py-2 font-medium">Anyag</th>
            <th className="px-3 py-2 font-medium tabular-nums">Régi → új</th>
            <th className="px-3 py-2">
              <span className="sr-only">Műveletek</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              className={cn(
                'border-b border-border last:border-0',
                r.revertedAt && 'text-ink-muted'
              )}
            >
              <td className="whitespace-nowrap px-3 py-2.5 align-top">
                {fmtDateTime(r.createdAt)}
              </td>
              <td className="px-3 py-2.5 align-top">
                <div className="font-medium text-ink">{r.materialName}</div>
                <div className="text-hint text-ink-muted">
                  {r.supplierName ?? '—'}
                  {r.invoiceNumber ? ` · ${r.invoiceNumber}` : ''}
                </div>
                {r.revertedAt ? (
                  <div className="mt-1">
                    <StatusBadge tone="neutral" variant="outline">
                      Visszavonva
                    </StatusBadge>
                  </div>
                ) : null}
              </td>
              <td className="px-3 py-2.5 align-top tabular-nums">
                {fmtPrice(r.oldPurchase, r.priceUnit)} →{' '}
                {fmtPrice(r.newPurchase, r.priceUnit)}
                {r.recalcSell ? (
                  <div className="text-hint text-ink-muted">eladási ár is</div>
                ) : null}
              </td>
              <td className="px-3 py-2.5 align-top">
                <div className="flex justify-end">
                  {!r.revertedAt && r.oldPurchase != null ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() => onRevert(r.id)}
                    >
                      Visszavonom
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

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-border bg-surface px-4 py-10 text-center text-body text-ink-secondary">
      {children}
    </div>
  )
}

function ConfirmPair({
  label,
  from,
  to,
  aside
}: {
  label: string
  from: string
  to: string
  aside?: React.ReactNode
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[12.5px] text-ink-muted">{label}</span>
        {aside}
      </div>
      <div className="mt-0.5 whitespace-nowrap text-[15px] tabular-nums">
        <span className="text-ink-secondary">{from}</span>
        <span className="text-ink-muted" aria-hidden>
          {' '}
          →{' '}
        </span>
        <span className="font-semibold text-ink">{to}</span>
      </div>
    </div>
  )
}

function ConfirmDialog({
  rows,
  pending,
  onCancel,
  onConfirm
}: {
  rows: ChangeRow[]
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

  const count = rows.length
  const single = count === 1 ? rows[0] : null
  const missingMargin = rows.filter(
    (r) => r.marginFactor == null || r.marginFactor <= 0
  ).length
  const applyable = count - missingMargin
  const canConfirm = applyable > 0

  let body: React.ReactNode
  if (single) {
    const base = single.currentPurchase ?? single.basePrice
    const newGross = projectedSellGross(
      single.pricePerUnit,
      single.marginFactor,
      single.vatPercent
    )
    const noMargin = single.marginFactor == null || single.marginFactor <= 0
    const implied = impliedMarginFactor(
      single.currentSell,
      single.pricePerUnit
    )
    const weaker = marginChipTone(single.marginFactor, implied) === 'up'
    const curGross =
      single.currentSell == null
        ? null
        : grossFromNet(single.currentSell, single.vatPercent)
    body = (
      <div className="divide-y divide-border rounded-md border border-border bg-subtle px-3">
        <div className="py-2.5">
          <ConfirmPair
            label="Beszerzés · Ft/m² nettó"
            from={fmtAmount(base)}
            to={fmtAmount(single.pricePerUnit)}
            aside={<DeltaChip deltaPct={single.deltaPct} />}
          />
        </div>
        <div className="py-2.5">
          {noMargin ? (
            <p className="text-[13px] text-danger-ink">
              Nincs árrés — az anyaglapon.
            </p>
          ) : (
            <>
              <ConfirmPair
                label="Eladás · Ft/m² bruttó"
                from={fmtAmount(curGross)}
                to={fmtAmount(newGross)}
                aside={
                  <span className="tabular-nums text-[13px] font-semibold text-ink">
                    {fmtMargin(single.marginFactor)}
                  </span>
                }
              />
              {implied != null ? (
                <p className="mt-1.5 text-hint text-ink-muted">
                  <span
                    className={cn(
                      'tabular-nums font-semibold',
                      weaker ? 'text-danger-ink' : 'text-ink'
                    )}
                  >
                    {fmtMargin(implied)}
                  </span>{' '}
                  ha az eladás marad
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>
    )
  } else {
    body = (
      <div className="max-h-48 overflow-y-auto rounded-md border border-border">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="sticky top-0 border-b border-border bg-subtle text-ink-secondary">
              <th className="px-2.5 py-1.5 font-medium">Termék</th>
              <th className="px-2.5 py-1.5 font-medium">Δ</th>
              <th className="px-2.5 py-1.5 font-medium">×</th>
              <th className="whitespace-nowrap px-2.5 py-1.5 text-right font-medium">
                Ft/m² nettó
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const ok = r.marginFactor != null && r.marginFactor > 0
              return (
                <tr
                  key={r.id}
                  className={cn(
                    'border-b border-border last:border-0',
                    !ok && 'bg-danger-soft/20'
                  )}
                >
                  <td className="px-2.5 py-1.5 align-middle font-medium text-ink">
                    {r.materialName}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 align-middle">
                    <DeltaChip deltaPct={r.deltaPct} />
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 align-middle tabular-nums text-ink">
                    {ok ? fmtMargin(r.marginFactor) : '—'}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-1.5 text-right align-middle tabular-nums font-semibold text-ink">
                    {fmtAmount(r.pricePerUnit)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pw-confirm-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-md border border-border bg-surface shadow-elev3">
        <div className="px-4 pb-3 pt-4">
          <h2 id="pw-confirm-title" className="text-[15px] font-semibold text-ink">
            {single ? single.materialName : `${count} anyag`}
          </h2>
          {single ? (
            <p className="mt-0.5 text-hint text-ink-muted">
              {single.supplierName} · {fmtDate(single.invoiceDate)} ·{' '}
              {single.invoiceNumber}
            </p>
          ) : null}
        </div>
        <div className="px-4 pb-4">{body}</div>
        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <Button
            variant="secondary"
            size="sm"
            autoFocus
            disabled={pending}
            onClick={onCancel}
          >
            Mégse
          </Button>
          <Button
            size="sm"
            disabled={pending || !canConfirm}
            onClick={onConfirm}
          >
            {count === 1 || missingMargin === 0
              ? 'Új ár'
              : `Új ár (${applyable})`}
          </Button>
        </div>
      </div>
    </div>
  )
}

function bejovoMonthHref(invoiceDate: string | null): string | null {
  if (!invoiceDate || invoiceDate.length < 7) return null
  const y = invoiceDate.slice(0, 4)
  const m = Number(invoiceDate.slice(5, 7))
  if (!y || !Number.isFinite(m) || m < 1 || m > 12) return null
  return `/penzugy/bejovo?year=${y}&month=${m}`
}

function InvoiceEvidenceDialog({
  row,
  onClose
}: {
  row: ChangeRow
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const dims = fmtDimsMm(row.lengthMm, row.widthMm, row.thicknessMm)
  const monthHref = bejovoMonthHref(row.invoiceDate)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pw-invoice-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md space-y-3 rounded-md border border-border bg-surface p-4 shadow-elev3"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="pw-invoice-title" className="text-[15px] font-semibold text-ink">
          Számla tétel
        </h2>
        <dl className="space-y-2 text-[13px]">
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Beszállító</dt>
            <dd className="text-right font-medium text-ink">{row.supplierName}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Számla</dt>
            <dd className="text-right tabular-nums text-ink">
              {fmtDate(row.invoiceDate)} · {row.invoiceNumber}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Anyag</dt>
            <dd className="text-right text-ink">{row.materialName}</dd>
          </div>
          {row.lineDescription ? (
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-ink-muted">Számlán</dt>
              <dd className="text-right text-ink">{row.lineDescription}</dd>
            </div>
          ) : null}
          {dims ? (
            <div className="flex justify-between gap-3">
              <dt className="text-ink-muted">Méret</dt>
              <dd className="text-right tabular-nums text-ink">{dims} mm</dd>
            </div>
          ) : null}
          {row.lineKey ? (
            <div className="flex justify-between gap-3">
              <dt className="text-ink-muted">Kulcs</dt>
              <dd className="text-right text-ink">{fmtMatchKey(row.lineKey)}</dd>
            </div>
          ) : null}
          {row.lineQty != null ? (
            <div className="flex justify-between gap-3">
              <dt className="text-ink-muted">Mennyiség</dt>
              <dd className="text-right tabular-nums text-ink">
                {fmtAmount(row.lineQty)}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Ár / tábla</dt>
            <dd className="text-right tabular-nums font-medium text-ink">
              {row.invoiceUnitPrice != null
                ? `${fmtFt(row.invoiceUnitPrice)} nettó`
                : '—'}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-ink-muted">Számolt beszerzés</dt>
            <dd className="text-right tabular-nums font-semibold text-ink">
              {fmtNetM2(row.pricePerUnit)}
            </dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {monthHref ? (
            <Link
              href={monthHref}
              className="text-[13px] font-medium text-ink underline-offset-2 hover:underline"
            >
              Bejövő hó
            </Link>
          ) : (
            <span />
          )}
          <Button variant="secondary" size="sm" autoFocus onClick={onClose}>
            Bezárás
          </Button>
        </div>
      </div>
    </div>
  )
}
