'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'

import { fmtAmount, fmtDate, fmtFt } from '@/components/price-watch/format'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { getInboundInvoicePreviewAction } from '@/lib/soft-stock/actions'
import type { InboundInvoicePreview } from '@/lib/price-watch/invoice-preview'
import { cn } from '@/lib/utils'

export type InvoicePreviewOpen = {
  invoiceNumber: string
  supplierId?: string | null
  highlightHints?: string[]
}

type Props = {
  open: InvoicePreviewOpen | null
  onClose: () => void
}

function bejovoMonthHref(ymd: string | null): string | null {
  if (!ymd || ymd.length < 7) return null
  const y = ymd.slice(0, 4)
  const m = ymd.slice(5, 7)
  if (!/^\d{4}$/.test(y) || !/^\d{2}$/.test(m)) return null
  return `/penzugy/bejovo?year=${y}&month=${m}`
}

function PartyBlock({
  label,
  party
}: {
  label: string
  party: InboundInvoicePreview['seller']
}) {
  return (
    <div className="min-w-0 space-y-0.5 text-[12.5px] leading-snug">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
        {label}
      </p>
      <p className="font-semibold text-ink">{party.name || '—'}</p>
      {party.addressLines.map((line) => (
        <p key={line} className="text-ink-secondary">
          {line}
        </p>
      ))}
      {party.taxNumber ? (
        <p className="text-ink-secondary">Adószám: {party.taxNumber}</p>
      ) : null}
      {party.euVatNumber ? (
        <p className="text-ink-secondary">EU adószám: {party.euVatNumber}</p>
      ) : null}
      {party.bankAccount ? (
        <p className="text-ink-secondary">Bankszámla: {party.bankAccount}</p>
      ) : null}
    </div>
  )
}

function MetaCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="tabular-nums text-ink">{value}</p>
    </div>
  )
}

/** NAV invoiceOperation → emberi címke; ismeretlen → null (ne mutasd). */
function invoiceOperationLabel(raw: string | null): string | null {
  if (!raw) return null
  const key = raw.trim().toUpperCase()
  if (key === 'CREATE') return 'Új számla'
  if (key === 'MODIFY') return 'Módosítás'
  if (key === 'STORNO' || key === 'CANCEL') return 'Sztornó'
  return null
}

export function InboundInvoicePreviewDialog({ open, onClose }: Props) {
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<InboundInvoicePreview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setPreview(null)
      setError(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setPreview(null)
    void getInboundInvoicePreviewAction({
      invoiceNumber: open.invoiceNumber,
      supplierId: open.supplierId,
      highlightHints: open.highlightHints
    }).then((res) => {
      if (cancelled) return
      setLoading(false)
      if (!res.ok) {
        setError(res.message)
        return
      }
      setPreview(res.preview)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  async function copyNumber() {
    const n = open?.invoiceNumber
    if (!n) return
    try {
      await navigator.clipboard.writeText(n)
      toast.success('Számlaszám másolva.')
    } catch {
      toast.error('Nem sikerült másolni.')
    }
  }

  const monthHref = bejovoMonthHref(preview?.header.issueDate ?? null)
  const operationLabel = invoiceOperationLabel(
    preview?.header.invoiceOperation ?? null
  )

  return (
    <Dialog open={Boolean(open)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl gap-0 overflow-hidden p-0 sm:rounded-lg">
        <DialogHeader className="border-b border-border px-4 py-3 pr-10">
          <DialogTitle className="text-[15px]">Számla</DialogTitle>
          <DialogDescription className="text-[12.5px]">
            A számla adatai a rendszerben · tájékoztató nézet
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[min(70vh,720px)] overflow-y-auto px-4 py-3">
          {loading ? (
            <div className="space-y-3 py-6">
              <div className="h-4 w-1/3 animate-pulse rounded bg-subtle" />
              <div className="h-24 animate-pulse rounded bg-subtle" />
              <div className="h-40 animate-pulse rounded bg-subtle" />
            </div>
          ) : error ? (
            <div className="space-y-2 py-6 text-center">
              <p className="text-[13.5px] text-ink">{error}</p>
              {open?.invoiceNumber ? (
                <p className="text-[12.5px] text-ink-muted">
                  Számla: {open.invoiceNumber}
                </p>
              ) : null}
            </div>
          ) : preview ? (
            <div className="rounded-md border border-border bg-surface p-4 shadow-sm">
              {/* Fejléc: eladó + SZÁMLA */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <PartyBlock label="Számlakibocsátó" party={preview.seller} />
                <div className="text-right">
                  <p className="text-[22px] font-semibold tracking-wide text-ink">
                    SZÁMLA
                  </p>
                  <p className="mt-1 text-[13px] text-ink">
                    Sorszám:{' '}
                    <span className="font-semibold tabular-nums">
                      {preview.header.invoiceNumber}
                    </span>
                  </p>
                  {preview.header.originalInvoiceNumber ? (
                    <p className="text-[12px] text-ink-muted">
                      Eredeti számla: {preview.header.originalInvoiceNumber}
                    </p>
                  ) : null}
                  {operationLabel ? (
                    <p className="text-[12px] text-ink-muted">{operationLabel}</p>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 border-t border-border pt-3">
                <PartyBlock label="Vevő" party={preview.buyer} />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 sm:grid-cols-4">
                <MetaCell
                  label="Fizetési mód"
                  value={preview.header.paymentMethod || '—'}
                />
                <MetaCell
                  label="Teljesítés"
                  value={fmtDate(preview.header.deliveryDate)}
                />
                <MetaCell
                  label="Kiállítás"
                  value={fmtDate(preview.header.issueDate)}
                />
                <MetaCell
                  label="Fizetési határidő"
                  value={fmtDate(preview.header.paymentDate)}
                />
              </div>

              {preview.warnings.length > 0 ? (
                <ul className="mt-3 space-y-0.5 rounded-md bg-subtle px-2.5 py-2 text-[11.5px] text-ink-secondary">
                  {preview.warnings.map((w) => (
                    <li key={w}>· {w}</li>
                  ))}
                </ul>
              ) : null}

              {/* Tételek */}
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] text-ink-muted">
                      <th className="py-1.5 pr-2 font-medium">#</th>
                      <th className="py-1.5 pr-2 font-medium">Megnevezés</th>
                      <th className="py-1.5 pr-2 text-right font-medium">
                        Menny.
                      </th>
                      <th className="py-1.5 pr-2 font-medium">Egység</th>
                      <th className="py-1.5 pr-2 text-right font-medium">
                        Egységár
                      </th>
                      <th className="py-1.5 pr-2 text-right font-medium">
                        Nettó
                      </th>
                      <th className="py-1.5 pr-2 text-right font-medium">ÁFA</th>
                      <th className="py-1.5 pr-2 text-right font-medium">
                        ÁFA ért.
                      </th>
                      <th className="py-1.5 text-right font-medium">Bruttó</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.lines.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="py-6 text-center text-ink-muted"
                        >
                          Nincs tétel
                        </td>
                      </tr>
                    ) : (
                      preview.lines.map((line) => (
                        <tr
                          key={line.lineIndex}
                          className={cn(
                            'border-b border-border/70 align-top',
                            line.highlighted && 'bg-primary/5'
                          )}
                        >
                          <td className="py-1.5 pr-2 tabular-nums text-ink-muted">
                            {line.lineIndex}
                          </td>
                          <td className="py-1.5 pr-2 text-ink">
                            <span
                              className={cn(
                                line.highlighted && 'font-medium'
                              )}
                            >
                              {line.description || '—'}
                            </span>
                            {line.productCode ? (
                              <span className="mt-0.5 block text-[11px] text-ink-muted">
                                {line.productCode}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">
                            {line.qty != null
                              ? line.qty.toLocaleString('hu-HU', {
                                  maximumFractionDigits: 4
                                })
                              : '—'}
                          </td>
                          <td className="py-1.5 pr-2 text-ink-secondary">
                            {line.unit || '—'}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">
                            {line.unitPriceNet != null
                              ? fmtAmount(line.unitPriceNet)
                              : '—'}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">
                            {line.lineNet != null
                              ? fmtAmount(line.lineNet)
                              : '—'}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums text-ink-secondary">
                            {line.vatPercent != null
                              ? `${line.vatPercent}%`
                              : '—'}
                          </td>
                          <td className="py-1.5 pr-2 text-right tabular-nums">
                            {line.lineVat != null
                              ? fmtAmount(line.lineVat)
                              : '—'}
                          </td>
                          <td className="py-1.5 text-right tabular-nums font-medium">
                            {line.lineGross != null
                              ? fmtAmount(line.lineGross)
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Összesen */}
              <div className="mt-3 flex flex-col items-end gap-1 border-t border-border pt-3 text-[13px]">
                <div className="flex w-full max-w-xs justify-between gap-6">
                  <span className="text-ink-muted">Nettó összesen</span>
                  <span className="tabular-nums text-ink">
                    {fmtFt(preview.totals.net)}
                  </span>
                </div>
                <div className="flex w-full max-w-xs justify-between gap-6">
                  <span className="text-ink-muted">ÁFA összesen</span>
                  <span className="tabular-nums text-ink">
                    {fmtFt(preview.totals.vat)}
                  </span>
                </div>
                <div className="flex w-full max-w-xs justify-between gap-6 text-[15px] font-semibold">
                  <span className="text-ink">Fizetendő</span>
                  <span className="tabular-nums text-ink">
                    {fmtFt(preview.totals.gross)}
                    {preview.header.currency &&
                    preview.header.currency !== 'HUF'
                      ? ` ${preview.header.currency}`
                      : ''}
                  </span>
                </div>
              </div>

              <p className="mt-4 text-center text-[11px] text-ink-muted">
                Tájékoztató nézet — a beszállítói számla alapján
              </p>
            </div>
          ) : null}
        </div>

        <DialogFooter className="border-t border-border px-4 py-2.5 sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {monthHref ? (
              <Link
                href={monthHref}
                className="text-[13px] font-medium text-ink underline-offset-2 hover:underline"
              >
                Bejövő számlák (ez a hónap)
              </Link>
            ) : (
              <span />
            )}
            {open?.invoiceNumber ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void copyNumber()}
              >
                <Copy className="size-3.5" />
                Számlaszám másolása
              </Button>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            autoFocus
            onClick={onClose}
          >
            Bezárás
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
