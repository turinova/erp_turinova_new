'use client'

import { useRouter } from 'next/navigation'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomDayDetail } from '@/lib/nav/types'
import { formatMoneyFt } from '@/lib/sales/parse'

type Props = {
  detail: ForgalomDayDetail | null
  closeHref: string
}

function timeLabel(dts: string): string {
  try {
    return new Date(dts).toLocaleTimeString('hu-HU', {
      timeZone: 'Europe/Budapest',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return '—'
  }
}

function payLabel(method: string): string {
  if (method === 'CASH') return 'KP'
  if (method === 'CARD') return 'Kártya'
  if (method === 'TRANSFER') return 'Átutalás'
  return method || '—'
}

export function ForgalomDayDialog({ detail, closeHref }: Props) {
  const router = useRouter()
  const open = detail != null

  function close() {
    router.push(closeHref, { scroll: false })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        {detail ? (
          <>
            <DialogHeader>
              <DialogTitle>Nap zárás · {detail.day}</DialogTitle>
              <DialogDescription>
                Bejött {compactFt(detail.dayRevenueGross)} · KP{' '}
                {compactFt(detail.payCash)} · Kártya{' '}
                {compactFt(detail.payCard)}
              </DialogDescription>
            </DialogHeader>

            <section className="space-y-2">
              <h3 className="text-body font-semibold text-ink">Pénztárgép</h3>
              {detail.receipts.length === 0 ? (
                <p className="text-hint text-ink-muted">Nincs nyugta ezen a napon.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full min-w-[28rem] text-left text-[12.5px]">
                    <thead className="border-b border-border bg-subtle text-ink-secondary">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">Idő</th>
                        <th className="px-2 py-1.5 font-medium">#</th>
                        <th className="px-2 py-1.5 text-right font-medium">
                          Bruttó
                        </th>
                        <th className="px-2 py-1.5 text-right font-medium">KP</th>
                        <th className="px-2 py-1.5 text-right font-medium">
                          Kártya
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {detail.receipts.map((r, i) => (
                        <tr
                          key={`${r.dts}-${r.receiptNo}-${i}`}
                          className={
                            r.cnc !== '0' ? 'text-ink-muted line-through' : ''
                          }
                        >
                          <td className="whitespace-nowrap px-2 py-1 tabular-nums">
                            {timeLabel(r.dts)}
                          </td>
                          <td className="px-2 py-1 font-mono text-[11.5px]">
                            {r.receiptNo || '—'}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">
                            {formatMoneyFt(r.sumGross)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">
                            {formatMoneyFt(r.payCash)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">
                            {formatMoneyFt(r.payCard)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-body font-semibold text-ink">
                Azonnal fizetett számlák
              </h3>
              {detail.paidInvoices.length === 0 ? (
                <p className="text-hint text-ink-muted">
                  Nincs készpénzes / kártyás számla.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full min-w-[24rem] text-left text-[12.5px]">
                    <thead className="border-b border-border bg-subtle text-ink-secondary">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">#</th>
                        <th className="px-2 py-1.5 text-right font-medium">
                          Bruttó
                        </th>
                        <th className="px-2 py-1.5 text-right font-medium">
                          Fizetés
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {detail.paidInvoices.map((inv, i) => (
                        <tr key={`${inv.invoiceNumber}-${i}`}>
                          <td className="px-2 py-1 font-mono text-[11.5px]">
                            {inv.invoiceNumber || '—'}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">
                            {formatMoneyFt(inv.gross)}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right">
                            {payLabel(inv.paymentMethod)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="text-body font-semibold text-ink">
                Átutalás (később jön)
              </h3>
              <p className="text-hint text-ink-muted">
                Nem része a Bejött pénznek — az Árbevétel nézetben viszont igen.
                Banki jóváírás később.
              </p>
              {detail.transferInvoices.length === 0 ? (
                <p className="text-hint text-ink-muted">Nincs átutalásos számla.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full min-w-[24rem] text-left text-[12.5px]">
                    <thead className="border-b border-border bg-subtle text-ink-secondary">
                      <tr>
                        <th className="px-2 py-1.5 font-medium">#</th>
                        <th className="px-2 py-1.5 text-right font-medium">
                          Bruttó
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {detail.transferInvoices.map((inv, i) => (
                        <tr key={`${inv.invoiceNumber}-t-${i}`}>
                          <td className="px-2 py-1 font-mono text-[11.5px]">
                            {inv.invoiceNumber || '—'}
                          </td>
                          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums">
                            {formatMoneyFt(inv.gross)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
