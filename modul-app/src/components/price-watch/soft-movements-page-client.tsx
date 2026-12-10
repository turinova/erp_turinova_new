'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ArrowDownUp, Search, X } from 'lucide-react'

import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow
} from '@/components/patterns/data-table'
import { PageHeader } from '@/components/patterns/page-header'
import {
  InboundInvoicePreviewDialog,
  type InvoicePreviewOpen
} from '@/components/price-watch/inbound-invoice-preview-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SoftLedgerRow, SoftLedgerSummary } from '@/lib/soft-stock/types'
import { cn } from '@/lib/utils'

type Direction = 'all' | 'in' | 'out'

type Props = {
  rows: SoftLedgerRow[]
  total: number
  page: number
  limit: number
  q: string
  direction: Direction
  materialId: string | null
  materialName: string | null
  summary: SoftLedgerSummary
}

function fmtQty(n: number): string {
  return new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 2 }).format(n)
}

function fmtValue(n: number | null): string {
  if (n == null) return '—'
  if (Math.abs(n) >= 1_000_000) {
    return `~${(n / 1_000_000).toLocaleString('hu-HU', {
      maximumFractionDigits: 1
    })} M Ft`
  }
  return `~${Math.round(n).toLocaleString('hu-HU')} Ft`
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('hu-HU', {
      timeZone: 'Europe/Budapest'
    })
  } catch {
    return '—'
  }
}

function sourceLabel(row: SoftLedgerRow): string {
  if (row.sourceType === 'opti_order' || row.direction === 'out') {
    return 'Kész megrendelés'
  }
  if (row.sourceType === 'nav_inbound') return 'Beszállítói számla'
  return 'Kézi rögzítés'
}

const TYPE_FILTERS: { value: Direction; label: string }[] = [
  { value: 'all', label: 'Mind' },
  { value: 'in', label: 'Be' },
  { value: 'out', label: 'Ki' }
]

export function SoftMovementsPageClient({
  rows,
  total,
  page,
  limit,
  q: initialQ,
  direction,
  materialId,
  materialName,
  summary
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [search, setSearch] = useState(initialQ)
  const [invoicePreview, setInvoicePreview] =
    useState<InvoicePreviewOpen | null>(null)

  const materialScoped = Boolean(materialId && materialName)
  const hasFilters =
    materialScoped || direction !== 'all' || Boolean(initialQ.trim())

  function pushParams(next: {
    q?: string
    direction?: Direction
    page?: number
    material?: string | null
  }) {
    const params = new URLSearchParams()
    const q = next.q ?? search
    const dir = next.direction ?? direction
    const p = next.page ?? 1
    const mat =
      next.material === undefined ? materialId : next.material
    if (q.trim()) params.set('q', q.trim())
    if (dir !== 'all') params.set('direction', dir)
    if (mat) params.set('material', mat)
    if (p > 1) params.set('page', String(p))
    const qs = params.toString()
    startTransition(() => {
      router.push(qs ? `/ar-figyelo/mozgasok?${qs}` : '/ar-figyelo/mozgasok')
    })
  }

  function clearAllFilters() {
    setSearch('')
    startTransition(() => {
      router.push('/ar-figyelo/mozgasok')
    })
  }

  function openInvoice(row: SoftLedgerRow) {
    if (!row.invoiceNumber) return
    setInvoicePreview({
      invoiceNumber: row.invoiceNumber,
      supplierId: row.supplierId,
      highlightHints: [row.materialName].filter(Boolean)
    })
  }

  const title = materialScoped
    ? materialName!
    : 'Számla szerinti mozgások'
  const description = materialScoped
    ? 'Számla szerinti mozgások · nem a hivatalos raktárkészlet'
    : 'Közelítő lapdarabszám a számlák és kész rendelések alapján. Nem a hivatalos raktárkészlet.'

  const searchPlaceholder = materialScoped
    ? 'Számla vagy megjegyzés…'
    : 'Anyag, számla vagy megjegyzés…'

  const kpiScopeHint = materialScoped
    ? 'erre az anyagra'
    : 'összes anyag'

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={description}
        actions={
          <div className="flex flex-wrap gap-1.5">
            {materialScoped ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  router.push(
                    `/torzsadatok/alapanyagok/tablas-anyagok/${materialId}`
                  )
                }
              >
                Anyag törzs
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => router.push('/ar-figyelo?tab=soft')}
            >
              Vissza a készlethez
            </Button>
          </div>
        }
      />

      <div className="rounded-md border border-border bg-surface">
        <div className="grid grid-cols-3 divide-x divide-border">
          <div className="px-3 py-2.5">
            <p className="text-hint text-ink-muted">Egyenleg</p>
            <p className="mt-0.5 text-body font-semibold tabular-nums text-ink">
              {fmtQty(summary.softQty)} db
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              {summary.estimatedValueHuf != null
                ? `${fmtValue(summary.estimatedValueHuf)} · ${kpiScopeHint}`
                : kpiScopeHint}
            </p>
          </div>
          <div className="px-3 py-2.5">
            <p className="text-hint text-ink-muted">Beérkezett</p>
            <p className="mt-0.5 text-body font-semibold tabular-nums text-success-ink">
              +{fmtQty(summary.inQty)} db
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{kpiScopeHint}</p>
          </div>
          <div className="px-3 py-2.5">
            <p className="text-hint text-ink-muted">Felhasználva</p>
            <p className="mt-0.5 text-body font-semibold tabular-nums text-danger-ink">
              {summary.outQty > 0 ? `−${fmtQty(summary.outQty)} db` : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-ink-muted">{kpiScopeHint}</p>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            pushParams({ q: search, page: 1 })
          }}
        >
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="Irány"
          >
            {TYPE_FILTERS.map((f) => {
              const active = direction === f.value
              return (
                <button
                  key={f.value}
                  type="button"
                  disabled={pending}
                  onClick={() => pushParams({ direction: f.value, page: 1 })}
                  className={cn(
                    'h-8 rounded-md px-2.5 text-hint font-medium transition-colors',
                    active
                      ? 'bg-ink text-surface'
                      : 'bg-subtle text-ink-secondary hover:bg-border/60 hover:text-ink'
                  )}
                >
                  {f.label}
                </button>
              )
            })}
          </div>

          <div className="relative min-w-[12rem] max-w-md flex-1">
            <label className="sr-only" htmlFor="soft-movements-search">
              Keresés
            </label>
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden
            />
            <Input
              id="soft-movements-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="h-8 pl-8"
              disabled={pending}
            />
          </div>
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            Keresés
          </Button>
        </form>

        {hasFilters ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {materialScoped ? (
              <span className="inline-flex h-7 max-w-full items-center gap-1 rounded-md bg-subtle px-2 text-hint text-ink">
                <span className="truncate">
                  Anyag: <span className="font-medium">{materialName}</span>
                </span>
                <button
                  type="button"
                  className="rounded p-0.5 text-ink-muted hover:bg-border/60 hover:text-ink"
                  aria-label={`Szűrő törlése: ${materialName}`}
                  disabled={pending}
                  onClick={() => pushParams({ material: null, page: 1 })}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ) : null}
            {direction !== 'all' ? (
              <span className="inline-flex h-7 items-center gap-1 rounded-md bg-subtle px-2 text-hint text-ink">
                Irány: {direction === 'in' ? 'Be' : 'Ki'}
                <button
                  type="button"
                  className="rounded p-0.5 text-ink-muted hover:bg-border/60 hover:text-ink"
                  aria-label="Irány szűrő törlése"
                  disabled={pending}
                  onClick={() => pushParams({ direction: 'all', page: 1 })}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ) : null}
            {initialQ.trim() ? (
              <span className="inline-flex h-7 max-w-full items-center gap-1 rounded-md bg-subtle px-2 text-hint text-ink">
                <span className="truncate">Keresés: {initialQ.trim()}</span>
                <button
                  type="button"
                  className="rounded p-0.5 text-ink-muted hover:bg-border/60 hover:text-ink"
                  aria-label="Keresés törlése"
                  disabled={pending}
                  onClick={() => {
                    setSearch('')
                    pushParams({ q: '', page: 1 })
                  }}
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ) : null}
            <button
              type="button"
              className="text-hint text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
              disabled={pending}
              onClick={clearAllFilters}
            >
              Összes szűrő törlése
            </button>
          </div>
        ) : null}

        <p className="text-hint tabular-nums text-ink-muted">
          {total === 0
            ? '0 mozgás'
            : `${total} mozgás · ${fromTo(page, limit, total)}`}
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-md border border-dashed border-border bg-subtle px-4 py-8">
          <ArrowDownUp className="size-5 text-ink-muted" aria-hidden />
          <div>
            <p className="text-body font-medium text-ink">
              {hasFilters
                ? 'Nincs találat ezekkel a szűrőkkel'
                : 'Még nincs számla szerinti mozgás'}
            </p>
            <p className="mt-1 text-body text-ink-secondary">
              {hasFilters
                ? 'Töröld a szűrőket, vagy módosítsd a keresést.'
                : 'Párosíts beszállítói tételt az Ár figyelőben, és a kész megrendelések automatikusan levonódnak.'}
            </p>
          </div>
          {hasFilters ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={clearAllFilters}
            >
              Összes szűrő törlése
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => router.push('/ar-figyelo')}
            >
              Ár figyelőhöz
            </Button>
          )}
        </div>
      ) : (
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Dátum</DataTableHeaderCell>
              {!materialScoped ? (
                <DataTableHeaderCell>Anyag</DataTableHeaderCell>
              ) : null}
              <DataTableHeaderCell align="right">Változás</DataTableHeaderCell>
              <DataTableHeaderCell>Mi történt</DataTableHeaderCell>
              <DataTableHeaderCell>Számla / rendelés</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {rows.map((row) => {
              const isIn = row.direction === 'in'
              return (
                <DataTableRow key={row.id}>
                  <DataTableCell className="tabular-nums text-ink-secondary">
                    {fmtDate(row.createdAt)}
                  </DataTableCell>
                  {!materialScoped ? (
                    <DataTableCell>
                      <Link
                        href={`/torzsadatok/alapanyagok/tablas-anyagok/${row.sheetMaterialId}`}
                        className="font-medium text-ink underline-offset-2 hover:underline"
                      >
                        {row.materialName}
                      </Link>
                    </DataTableCell>
                  ) : null}
                  <DataTableCell align="right">
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        isIn ? 'text-success-ink' : 'text-danger-ink'
                      )}
                    >
                      {isIn ? '+' : '−'}
                      {fmtQty(row.qtySheets)} db
                    </span>
                  </DataTableCell>
                  <DataTableCell>
                    <p className="text-ink">{sourceLabel(row)}</p>
                    {isIn && row.supplierName ? (
                      <p className="mt-0.5 text-[12px] text-ink-muted">
                        {row.supplierName}
                      </p>
                    ) : null}
                  </DataTableCell>
                  <DataTableCell>
                    {!isIn && row.orderNumber && row.quoteId ? (
                      <Link
                        href={`/ajanlatok/${row.quoteId}`}
                        className="font-medium text-ink underline-offset-2 hover:underline"
                      >
                        {row.orderNumber}
                      </Link>
                    ) : row.invoiceNumber ? (
                      <button
                        type="button"
                        className="font-medium text-ink underline-offset-2 hover:underline"
                        onClick={() => openInvoice(row)}
                      >
                        {row.invoiceNumber}
                      </button>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </DataTableCell>
                </DataTableRow>
              )
            })}
          </DataTableBody>
        </DataTable>
      )}

      <InboundInvoicePreviewDialog
        open={invoicePreview}
        onClose={() => setInvoicePreview(null)}
      />

      {total > limit ? (
        <div className="flex justify-end gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1 || pending}
            onClick={() => pushParams({ page: page - 1 })}
          >
            Előző
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={page * limit >= total || pending}
            onClick={() => pushParams({ page: page + 1 })}
          >
            Következő
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function fromTo(page: number, limit: number, total: number): string {
  const from = (page - 1) * limit + 1
  const to = Math.min(page * limit, total)
  return `${from}–${to}`
}
