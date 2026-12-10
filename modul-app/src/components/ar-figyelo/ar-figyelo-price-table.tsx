'use client'

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { Fragment, useState } from 'react'

import { Button } from '@/components/ui/button'
import { humanizeSkipReason } from '@/lib/ar-figyelo/engine'
import type { ArFigyeloProposalRow } from '@/lib/ar-figyelo/queries'
import { PRICE_DELTA_CONFIRM_PCT, type MaterialKind } from '@/lib/ar-figyelo/types'
import { cn } from '@/lib/utils'

import { fmtDate, fmtPrice, kindLabel, unitLabel } from './ar-figyelo-format'

const MATERIAL_HREF: Record<MaterialKind, string> = {
  sheet: '/torzsadatok/alapanyagok/tablas-anyagok',
  linear: '/torzsadatok/alapanyagok/szalas-anyagok',
  accessory: '/torzsadatok/alapanyagok/termekek'
}

/** A mostani törzsárhoz viszonyított változás (nem a javaslatkori pillanatképhez). */
export function liveDelta(row: ArFigyeloProposalRow): {
  base: number | null
  ft: number | null
  pct: number | null
} {
  const base = row.currentPurchaseNet ?? row.oldPriceNet
  const next = row.proposedPriceNet
  if (base == null || next == null) return { base, ft: null, pct: null }
  return {
    base,
    ft: Math.round(next - base),
    pct: base > 0 ? ((next - base) / base) * 100 : null
  }
}

function fmtFt(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('hu-HU')} Ft`
}

function fmtPct(n: number): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('hu-HU', { maximumFractionDigits: 1 })}%`
}

const HISTORY_STATUS: Record<string, string> = {
  accepted: 'frissítve',
  dismissed: 'nem kértük',
  pending: 'döntésre vár',
  other: ''
}

type Props = {
  rows: ArFigyeloProposalRow[]
  pending: boolean
  selected: Set<string>
  allSelected: boolean
  someSelected: boolean
  recalcSell: boolean
  onToggle: (id: string) => void
  onToggleAll: () => void
  onAccept: (row: ArFigyeloProposalRow) => void
  onDismiss: (row: ArFigyeloProposalRow) => void
}

export function ArFigyeloPriceTable({
  rows,
  pending,
  selected,
  allSelected,
  someSelected,
  recalcSell,
  onToggle,
  onToggleAll,
  onAccept,
  onDismiss
}: Props) {
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const toggleOpen = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="overflow-x-auto rounded-md border border-border bg-surface">
      <table className="w-full min-w-[980px] border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border bg-subtle/40 text-ink-secondary">
            <th className="w-9 px-2 py-2">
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
            <th className="px-3 py-2 font-medium">Termék</th>
            <th className="px-3 py-2 font-medium">Beszállító · számla</th>
            <th className="px-3 py-2 text-right font-medium">Beszállító új ára</th>
            <th className="px-3 py-2 text-right font-medium">Mi beszerzési árunk</th>
            <th className="px-3 py-2 text-right font-medium">Változás</th>
            <th className="px-3 py-2 text-right font-medium">Eladási árunk</th>
            <th className="px-3 py-2">
              <span className="sr-only">Műveletek</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const d = liveDelta(row)
            const up = d.ft != null && d.ft > 0
            const down = d.ft != null && d.ft < 0
            const big = d.pct != null && Math.abs(d.pct) >= PRICE_DELTA_CONFIRM_PCT
            const isOpen = open.has(row.id)
            const isSel = selected.has(row.id)
            const newSell =
              recalcSell &&
              row.marginFactor != null &&
              row.marginFactor > 0 &&
              row.proposedPriceNet != null
                ? Math.round(row.proposedPriceNet * row.marginFactor)
                : null
            const name = row.materialName ?? row.lineDescription ?? 'Anyag'
            return (
              <Fragment key={row.id}>
                <tr
                  className={cn(
                    'border-b border-border',
                    isOpen && 'border-b-0',
                    isSel && 'bg-subtle/40'
                  )}
                >
                  <td className="w-9 px-2 py-2.5 align-top">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-3.5"
                      checked={isSel}
                      aria-label={`${name} kijelölése`}
                      onChange={() => onToggle(row.id)}
                    />
                  </td>
                  <td className="max-w-[18rem] px-3 py-2.5 align-top">
                    <div className="flex items-start gap-1">
                      <button
                        type="button"
                        className="mt-0.5 rounded p-0.5 text-ink-muted hover:bg-subtle hover:text-ink"
                        aria-expanded={isOpen}
                        aria-label={isOpen ? 'Részletek elrejtése' : 'Részletek'}
                        onClick={() => toggleOpen(row.id)}
                      >
                        {isOpen ? (
                          <ChevronDown className="size-3.5" aria-hidden />
                        ) : (
                          <ChevronRight className="size-3.5" aria-hidden />
                        )}
                      </button>
                      <div className="min-w-0">
                        {row.materialKind && row.materialId ? (
                          <Link
                            href={`${MATERIAL_HREF[row.materialKind]}/${row.materialId}`}
                            className="font-medium text-ink hover:underline"
                          >
                            {name}
                          </Link>
                        ) : (
                          <span className="font-medium text-ink">{name}</span>
                        )}
                        <div className="text-hint text-ink-muted">{kindLabel(row.materialKind)}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="text-ink">{row.supplierName ?? '—'}</div>
                    <div className="text-hint tabular-nums text-ink-muted">
                      {fmtDate(row.invoiceIssueDate)} · {row.invoiceNumber}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right align-top tabular-nums">
                    <span className="font-medium text-ink">
                      {fmtPrice(row.proposedPriceNet, row.priceUnit)}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right align-top tabular-nums text-ink">
                    {d.base == null ? (
                      <span className="text-ink-muted">nincs megadva</span>
                    ) : (
                      fmtPrice(d.base, row.priceUnit)
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top tabular-nums">
                    {d.ft == null ? (
                      <span className="text-ink-muted">új ár</span>
                    ) : (
                      <div
                        className={cn(
                          'inline-flex flex-col items-end',
                          up && 'text-danger-ink',
                          down && 'text-success'
                        )}
                      >
                        <span className="inline-flex items-center gap-0.5 font-medium">
                          {up ? (
                            <ArrowUp className="size-3.5" aria-hidden />
                          ) : down ? (
                            <ArrowDown className="size-3.5" aria-hidden />
                          ) : null}
                          {d.pct != null ? fmtPct(d.pct) : ''}
                          <span className="sr-only">{up ? ' drágább' : down ? ' olcsóbb' : ''}</span>
                        </span>
                        <span className="text-hint">{fmtFt(d.ft)}</span>
                      </div>
                    )}
                    {big ? <div className="text-hint font-medium text-ink">nagy változás</div> : null}
                  </td>
                  <td className="px-3 py-2.5 text-right align-top tabular-nums text-ink">
                    {row.currentSellNet != null ? fmtPrice(row.currentSellNet, row.priceUnit) : '—'}
                    {newSell != null && newSell !== row.currentSellNet ? (
                      <div className="text-hint text-ink-muted">
                        utána: {fmtPrice(newSell, row.priceUnit)}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 align-top">
                    <div className="flex justify-end gap-1.5 whitespace-nowrap">
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => onDismiss(row)}>
                        Marad a régi
                      </Button>
                      <Button size="sm" variant="secondary" disabled={pending} onClick={() => onAccept(row)}>
                        Frissítem
                      </Button>
                    </div>
                  </td>
                </tr>
                {isOpen ? (
                  <tr className={cn('border-b border-border', isSel && 'bg-subtle/40')}>
                    <td />
                    <td colSpan={7} className="px-3 pb-3 pt-0">
                      <div className="grid gap-3 rounded-md border border-border bg-subtle/30 p-3 text-[13px] sm:grid-cols-2">
                        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                          <dt className="text-ink-secondary">Számlán így szerepel</dt>
                          <dd className="text-ink">„{row.lineDescription ?? '—'}”</dd>
                          <dt className="text-ink-secondary">Mennyiség</dt>
                          <dd className="tabular-nums text-ink">
                            {row.invoiceQty != null
                              ? `${row.invoiceQty.toLocaleString('hu-HU')} ${row.invoiceUom ?? ''}`
                              : '—'}
                          </dd>
                          <dt className="text-ink-secondary">Egységár a számlán</dt>
                          <dd className="tabular-nums text-ink">
                            {row.invoiceUnitPrice != null
                              ? `${row.invoiceUnitPrice.toLocaleString('hu-HU')} Ft / ${row.invoiceUom ?? 'egység'}`
                              : '—'}
                          </dd>
                          <dt className="text-ink-secondary">Sor nettó</dt>
                          <dd className="tabular-nums text-ink">
                            {row.invoiceLineNet != null
                              ? `${row.invoiceLineNet.toLocaleString('hu-HU')} Ft`
                              : '—'}
                          </dd>
                          <dt className="text-ink-secondary">Átszámolva</dt>
                          <dd className="text-ink">{unitLabel(row.priceUnit)} egységre</dd>
                          {row.skipReason ? (
                            <>
                              <dt className="text-ink-secondary">Megjegyzés</dt>
                              <dd className="text-ink">{humanizeSkipReason(row.skipReason)}</dd>
                            </>
                          ) : null}
                        </dl>
                        <div>
                          <div className="mb-1 text-ink-secondary">Korábbi árak erre a termékre</div>
                          {row.priceHistory && row.priceHistory.length > 0 ? (
                            <ul className="space-y-0.5">
                              {row.priceHistory.map((h, i) => (
                                <li key={i} className="flex justify-between gap-3 tabular-nums">
                                  <span className="text-ink-secondary">
                                    {fmtDate(h.date)} · {h.supplierName ?? '—'}
                                    {HISTORY_STATUS[h.status] ? ` · ${HISTORY_STATUS[h.status]}` : ''}
                                  </span>
                                  <span className="text-ink">{fmtPrice(h.price, row.priceUnit)}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-ink-muted">Még nincs korábbi számla erre a termékre.</p>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
