'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { CustomerMenuSelect } from '@/components/customers/customer-menu-select'
import { StatusBadge } from '@/components/patterns/status-badge'
import {
  billingHasAny,
  type DocumentBillingState
} from '@/components/sales/document-billing-fields'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { UserPlus } from 'lucide-react'
import type { OptiCustomerOption } from '@/lib/customers/queries'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { PosCashNumpad } from '@/components/pos/pos-cash-numpad'
import {
  cancelCardTerminalCharge,
  confirmCardTerminalCharge,
  pollCardTerminalCharge,
  startCardTerminalCharge
} from '@/lib/pos/card-terminal/charge'
import {
  getPosCardTerminalKind,
  setPosCardTerminalKind,
  type PosCardTerminalKind
} from '@/lib/pos/card-terminal/types'
import { getPosTerminalPublicConfigAction } from '@/lib/pos/settings-actions'
import type { PosTerminalPublicConfig } from '@/lib/pos/settings-types'
import type { PosCartLine, PosFeeLine } from '@/lib/pos/session'
import {
  buildPosTenders,
  posChangeDue,
  posPayableDue,
  type PosPayMode,
  type PosTenderLine
} from '@/lib/pos/tender'
import {
  saleLineCartKey,
  saleUnitLabel
} from '@/lib/sales/material-qty'
import { formatMoneyFt } from '@/lib/sales/parse'
import {
  computeSaleTotals,
  hungarianCashRound
} from '@/lib/sales/totals'
import { usePosTouchMode } from '@/lib/pos/touch-mode'
import { cn } from '@/lib/utils'
import Link from 'next/link'

export type PosConfirmResult = {
  payments: Array<{
    paymentMethodId: string
    amount: number
    providerRef?: string | null
  }>
  tenders: PosTenderLine[]
  /** Üres payments (0 Ft) → create_sale p_fulfill_now */
  fulfillNow: boolean
  cardProviderRef: string | null
  cardAuthCode: string | null
  cardTerminalKind: PosCardTerminalKind | null
  noteSuffix: string | null
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: PosPayMode
  lines: PosCartLine[]
  fees: PosFeeLine[]
  globalDiscPct: number
  cashMethodId: string | null
  cardMethodId: string | null
  cashMethodName: string
  cardMethodName: string
  warehouseName: string
  /** Üres = vendég. Részfizetés / hitel csak ha kitöltött. */
  customerId: string
  customerName: string | null
  customerSeed?: OptiCustomerOption[]
  onCustomerChange: (
    customerId: string,
    customer: OptiCustomerOption | null
  ) => void
  /** Badge: számla kiállítás várható (want + kitöltött billing). */
  invoice: boolean
  billing: DocumentBillingState | null
  /** Pult: számla kapcsoló a confirmban (Square Charge). PDA: false. */
  showInvoiceOption?: boolean
  wantInvoice?: boolean
  onWantInvoiceChange?: (want: boolean) => void
  onEditBilling?: () => void
  requireCustomer?: boolean
  onQuickCustomer?: () => void
  overstockCount: number
  /** Készlethiány badge + „készlet csökken” szöveg. */
  showStockUi?: boolean
  registerId?: string | null
  loading?: boolean
  /** PDA: fullscreen, tételek összecsukva, fix alsó gombok (nincs scroll a CTA-hoz). */
  variant?: 'default' | 'pda'
  onConfirm: (result: PosConfirmResult) => void
}

function lineAmounts(line: PosCartLine) {
  const before = Math.round(line.quantity * line.unitPriceGross)
  const disc = Math.round((before * (line.discountPercentage || 0)) / 100)
  return { before, final: Math.max(0, before - disc) }
}

export function PosConfirmDialog({
  open,
  onOpenChange,
  mode,
  lines,
  fees,
  globalDiscPct,
  cashMethodId,
  cardMethodId,
  cardMethodName,
  warehouseName,
  customerId,
  customerName,
  customerSeed = [],
  onCustomerChange,
  invoice,
  billing,
  showInvoiceOption = false,
  wantInvoice = false,
  onWantInvoiceChange,
  onEditBilling,
  requireCustomer = false,
  onQuickCustomer,
  overstockCount,
  showStockUi = false,
  registerId = null,
  loading = false,
  variant = 'default',
  onConfirm
}: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const cashReceivedRef = useRef<HTMLInputElement>(null)
  const { touch } = usePosTouchMode()
  const pda = variant === 'pda'
  const touchUi = touch || pda
  const canAdjustPaid = Boolean(customerId)
  const [linesOpen, setLinesOpen] = useState(false)

  const baseTotals = useMemo(
    () =>
      computeSaleTotals({
        lines: lines.map((l) => ({
          quantity: l.quantity,
          unitPriceGross: l.unitPriceGross,
          discountPercentage: l.discountPercentage,
          taxPercent: l.taxPercent
        })),
        fees: fees.map((f) => ({
          unitPriceGross: f.unitPriceGross,
          taxPercent: f.taxRatePercent
        })),
        globalDiscountPercent: globalDiscPct,
        applyCashRound: false
      }),
    [lines, fees, globalDiscPct]
  )

  const { due, cashRoundingAmount } = posPayableDue(baseTotals, mode)

  const [cashPart, setCashPart] = useState(0)
  const [cashReceived, setCashReceived] = useState(0)
  /** KP / kártya: mennyit fizetett (0 = hitel). */
  const [paidAmount, setPaidAmount] = useState(0)
  const [step, setStep] = useState<'review' | 'terminal'>('review')
  const [terminalKind, setTerminalKind] =
    useState<PosCardTerminalKind>('manual')
  const [authCode, setAuthCode] = useState('')
  const [terminalBusy, setTerminalBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [teyaConfig, setTeyaConfig] = useState<PosTerminalPublicConfig | null>(
    null
  )
  const [teyaPaymentId, setTeyaPaymentId] = useState<string | null>(null)
  const [teyaStatus, setTeyaStatus] = useState<string | null>(null)
  const pollStopRef = useRef(false)

  useEffect(() => {
    if (!open) return
    setStep('review')
    setLinesOpen(false)
    setLocalError(null)
    setAuthCode('')
    setTerminalBusy(false)
    setTeyaPaymentId(null)
    setTeyaStatus(null)
    pollStopRef.current = false
    void getPosTerminalPublicConfigAction().then((cfg) => {
      setTeyaConfig(cfg)
      if (cfg.teyaReady) {
        setTerminalKind('teya')
      } else {
        const stored = getPosCardTerminalKind()
        setTerminalKind(stored === 'teya' ? 'manual' : stored)
      }
    })
    if (mode === 'split') {
      const half = Math.floor(due / 2)
      setCashPart(half > 0 ? hungarianCashRound(half) || half : 0)
      setPaidAmount(due)
    } else {
      setCashPart(mode === 'cash' ? due : 0)
      setPaidAmount(due)
    }
    setCashReceived(mode === 'cash' || mode === 'split' ? due : 0)
    const id = window.setTimeout(() => {
      if (pda) {
        cancelRef.current?.focus()
        return
      }
      if (mode === 'cash' || mode === 'split') {
        cashReceivedRef.current?.focus()
        cashReceivedRef.current?.select()
      } else {
        cancelRef.current?.focus()
      }
    }, 0)
    return () => {
      window.clearTimeout(id)
      pollStopRef.current = true
    }
  }, [open, mode, due, pda])

  /** Vendég → mindig teljes; vevő törléskor is reset. */
  useEffect(() => {
    if (!open) return
    if (!canAdjustPaid && mode !== 'split') {
      setPaidAmount(due)
      if (mode === 'cash') setCashReceived(due)
    }
  }, [open, canAdjustPaid, due, mode])

  async function runTeyaPoll(paymentRequestId: string) {
    pollStopRef.current = false
    setTeyaPaymentId(paymentRequestId)
    for (let i = 0; i < 90; i++) {
      if (pollStopRef.current) return
      const polled = await pollCardTerminalCharge(paymentRequestId)
      if (!polled.ok) {
        setLocalError(polled.message)
        setTerminalBusy(false)
        return
      }
      setTeyaStatus(polled.status)
      if (polled.done) {
        setTerminalBusy(false)
        if (polled.status === 'SUCCESSFUL') {
          setPosCardTerminalKind('teya')
          submitSale({
            providerRef: polled.providerRef,
            authCode: polled.authCode,
            kind: 'teya'
          })
          return
        }
        if (polled.status === 'CANCELLED') {
          setLocalError('A terminálfizetés megszakadt.')
          return
        }
        setLocalError('A terminálfizetés sikertelen.')
        return
      }
      await new Promise((r) => window.setTimeout(r, 1500))
    }
    setTerminalBusy(false)
    setLocalError('Időtúllépés — ellenőrizd a terminált, majd próbáld újra.')
  }

  async function launchTerminal(kind: PosCardTerminalKind) {
    setLocalError(null)
    setTerminalBusy(true)
    setTeyaStatus(null)
    const outcome = await startCardTerminalCharge({
      amountHuf: cardTender,
      orderRef: `pos-${Date.now()}`,
      kind,
      registerId
    })
    if (outcome.mode === 'error') {
      setLocalError(outcome.message)
      setTerminalBusy(false)
      return
    }
    if (outcome.mode === 'teya') {
      await runTeyaPoll(outcome.paymentRequestId)
      return
    }
    setTerminalBusy(false)
  }

  const tendersBuild = buildPosTenders({
    mode,
    due,
    cashMethodId,
    cardMethodId,
    cashAmount: mode === 'split' ? cashPart : undefined,
    paidAmount: mode === 'split' ? undefined : paidAmount,
    allowPartial: canAdjustPaid
  })

  const tenders = tendersBuild.ok ? tendersBuild.tenders : []
  const cashTender = tenders.find((t) => t.kind === 'cash')?.amount ?? 0
  const cardTender = tenders.find((t) => t.kind === 'card')?.amount ?? 0
  const paidSum = tenders.reduce((s, t) => s + t.amount, 0)
  const isCredit = paidSum === 0
  const isPartial = paidSum > 0 && paidSum < due
  const change = posChangeDue(cashTender, cashReceived)
  const cashOk =
    cashTender <= 0 || Math.round(cashReceived) >= Math.round(cashTender)

  const modeLabel =
    mode === 'cash' ? 'Készpénz' : mode === 'card' ? 'Kártya' : 'Vegyes'

  function validateReview(): string | null {
    if (requireCustomer && !customerId) {
      return 'Ügyfél kötelező ehhez a pulthoz.'
    }
    if (wantInvoice && !(billing && billingHasAny(billing))) {
      return 'Számlát kérnél — töltsd ki a számlázási adatokat.'
    }
    if (!tendersBuild.ok) return tendersBuild.message
    if (!cashOk) {
      return `A kapott összeg legyen legalább ${formatMoneyFt(cashTender)} Ft.`
    }
    const sum = tenders.reduce((s, t) => s + t.amount, 0)
    if (mode === 'split' && Math.abs(sum - due) > 0) {
      return 'A fizetések összege nem egyezik a fizetendővel.'
    }
    if (sum > due + 1) {
      return 'A fizetett összeg meghaladja a fizetendőt.'
    }
    if (!canAdjustPaid && mode !== 'split' && sum < due - 1) {
      return (
        'Vendégnél csak teljes fizetés engedélyezett. Részfizetéshez vagy hitelhez válassz vevőt.' +
        ` (fizetendő: ${due} Ft, megadva: ${sum} Ft)`
      )
    }
    return null
  }

  function goNext() {
    const err = validateReview()
    if (err) {
      setLocalError(err)
      return
    }
    setLocalError(null)
    // Kártya = készpénz flow amíg Teya terminál nincs bekötve (nincs második lépés).
    submitSale(null)
  }

  function submitSale(card: {
    providerRef: string | null
    authCode: string | null
    kind: PosCardTerminalKind
  } | null) {
    // Vendég: mindig a aktuális due-val építünk (ne stale paidAmount).
    const submitTendersBuild =
      !canAdjustPaid && mode !== 'split'
        ? buildPosTenders({
            mode,
            due,
            cashMethodId,
            cardMethodId,
            paidAmount: due,
            allowPartial: false
          })
        : tendersBuild
    if (!submitTendersBuild.ok) {
      setLocalError(submitTendersBuild.message)
      return
    }
    const submitTenders = submitTendersBuild.tenders
    const noteParts: string[] = []
    if (card?.kind === 'teya') {
      noteParts.push(
        card.authCode
          ? `Teya auth: ${card.authCode}`
          : 'Teya: sikeres terminálfizetés'
      )
    } else if (card?.kind === 'manual') {
      noteParts.push(
        card.authCode
          ? `Terminál auth: ${card.authCode}`
          : 'Külső terminál: kezelő által megerősítve'
      )
    }
    onConfirm({
      payments: submitTenders.map((t) => ({
        paymentMethodId: t.paymentMethodId,
        amount: t.amount,
        providerRef:
          t.kind === 'card' ? (card?.providerRef ?? null) : null
      })),
      tenders: submitTenders,
      fulfillNow: submitTenders.length === 0,
      cardProviderRef: card?.providerRef ?? null,
      cardAuthCode: card?.authCode ?? null,
      cardTerminalKind: card?.kind ?? null,
      noteSuffix: noteParts.length ? noteParts.join(' · ') : null
    })
  }

  function finishTerminal() {
    if (terminalKind === 'teya' && teyaPaymentId && teyaStatus === 'SUCCESSFUL') {
      // már auto-submit pollból
      return
    }
    const result = confirmCardTerminalCharge({
      kind: terminalKind,
      amountHuf: cardTender,
      authCode
    })
    if (!result.ok) {
      setLocalError(result.message)
      return
    }
    setPosCardTerminalKind(terminalKind)
    submitSale({
      providerRef: result.providerRef,
      authCode: result.authCode,
      kind: result.kind
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (loading || terminalBusy) return
        onOpenChange(next)
      }}
    >
      <DialogContent
        className={cn(
          'flex flex-col gap-0 overflow-hidden p-0',
          pda
            ? [
                'left-0 top-0 h-[100dvh] max-h-[100dvh] w-full max-w-none',
                'translate-x-0 translate-y-0 rounded-none border-0',
                'pt-[env(safe-area-inset-top,0px)]'
              ]
            : [
                'max-h-[92vh]',
                touch
                  ? 'w-[min(96vw,1100px)] max-w-6xl sm:max-w-6xl'
                  : 'max-w-5xl'
              ]
        )}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader
          className={cn(
            'shrink-0 border-b border-border px-4 pr-10',
            pda ? 'py-2' : 'py-2.5'
          )}
        >
          <DialogTitle>
            {step === 'terminal' ? 'Kártyaterminál' : 'Eladás megerősítése'}
          </DialogTitle>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {!pda ? (
              <StatusBadge
                tone={invoice ? 'info' : 'neutral'}
                variant={invoice ? 'solid' : 'outline'}
              >
                {invoice ? 'Számla' : 'Eladás'}
              </StatusBadge>
            ) : null}
            <StatusBadge
              tone={mode === 'cash' ? 'success' : 'info'}
              variant="solid"
            >
              {modeLabel}
            </StatusBadge>
            <StatusBadge
              tone={customerId ? 'info' : 'neutral'}
              variant={customerId ? 'soft' : 'outline'}
            >
              {customerName ?? (customerId ? 'Vevő' : 'Vendég')}
            </StatusBadge>
            {!pda ? (
              <StatusBadge tone="neutral" variant="outline">
                {warehouseName}
              </StatusBadge>
            ) : null}
            {showStockUi && overstockCount > 0 ? (
              <StatusBadge tone="warning" variant="solid">
                {overstockCount} készlethiányos
              </StatusBadge>
            ) : null}
          </div>
          {!pda && (!invoice || showStockUi) ? (
            <p className="mt-1 text-hint text-ink-muted">
              {invoice
                ? 'A készlet azonnal csökken.'
                : 'Nem adóügyi nyugta — a hivatalos nyugtát a pénztárgépen állítsd ki.'}
            </p>
          ) : null}
        </DialogHeader>

        {step === 'review' ? (
          <>
            {pda ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-subtle/30">
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-y-contain px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setLinesOpen((v) => !v)}
                    className="flex w-full items-center justify-between rounded-md border border-border bg-surface px-3 py-2.5 text-left active:bg-subtle"
                  >
                    <span className="text-[14px] font-medium text-ink">
                      {lines.length + fees.length} tétel ·{' '}
                      <span className="tabular-nums">
                        {formatMoneyFt(due)} Ft
                      </span>
                    </span>
                    <span className="text-hint text-ink-muted">
                      {linesOpen ? 'Bezár' : 'Részletek'}
                    </span>
                  </button>
                  {linesOpen ? (
                    <ul className="space-y-1.5 rounded-md border border-border bg-surface p-2">
                      {lines.map((line) => {
                        const { final } = lineAmounts(line)
                        const hasDisc = (line.discountPercentage || 0) > 0
                        return (
                          <li
                            key={saleLineCartKey(line)}
                            className="flex items-start justify-between gap-2 px-1 py-1 text-[13px]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="break-words font-medium leading-snug text-ink">
                                {line.quantity}× {line.name}
                              </p>
                              {hasDisc ? (
                                <p className="mt-0.5 text-[11px] text-warning-ink">
                                  −{line.discountPercentage}%
                                </p>
                              ) : null}
                            </div>
                            <span className="shrink-0 tabular-nums text-ink">
                              {formatMoneyFt(final)} Ft
                            </span>
                          </li>
                        )
                      })}
                      {fees.map((fee) => (
                        <li
                          key={fee.key}
                          className="flex items-start justify-between gap-2 px-1 py-1 text-[13px]"
                        >
                          <span className="min-w-0 flex-1 break-words font-medium leading-snug text-ink">
                            {fee.name}
                          </span>
                          <span className="shrink-0 tabular-nums text-ink">
                            {formatMoneyFt(Math.round(fee.unitPriceGross))} Ft
                          </span>
                        </li>
                      ))}
                      {mode === 'cash' && cashRoundingAmount !== 0 ? (
                        <li className="flex justify-between gap-2 border-t border-border px-1 pt-2 text-hint text-ink-secondary">
                          <span>KP kerekítés</span>
                          <span className="tabular-nums">
                            {cashRoundingAmount > 0 ? '+' : ''}
                            {formatMoneyFt(cashRoundingAmount)} Ft
                          </span>
                        </li>
                      ) : null}
                    </ul>
                  ) : null}

                  <div>
                    <p className="text-[12px] font-medium uppercase tracking-wide text-ink-muted">
                      Fizetendő
                    </p>
                    <p className="mt-0.5 text-[36px] font-semibold tabular-nums leading-none tracking-tight text-ink">
                      {formatMoneyFt(due)}{' '}
                      <span className="text-[18px] font-medium text-ink-secondary">
                        Ft
                      </span>
                    </p>
                  </div>

                  <div className="relative space-y-1">
                    <span className="text-[13px] font-medium text-ink">
                      Vevő
                    </span>
                    <CustomerMenuSelect
                      id="pos-confirm-customer-pda"
                      value={customerId}
                      seed={customerSeed}
                      allowEmpty
                      emptyLabel="Vendég"
                      portal={false}
                      placeholder="Ügyfél keresése…"
                      onChange={onCustomerChange}
                    />
                    {!canAdjustPaid && mode !== 'split' ? (
                      <p className="text-hint text-ink-muted">
                        Vendég: a teljes összeg megy be. Részfizetéshez válassz
                        vevőt.
                      </p>
                    ) : null}
                  </div>

                  {canAdjustPaid && mode !== 'split' ? (
                    <div className="space-y-2">
                      <p className="text-[13px] font-medium text-ink">
                        Mennyit fizet most?
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { label: 'Teljes', value: due },
                            { label: 'Fél', value: Math.round(due / 2) },
                            { label: '0 Ft', value: 0 }
                          ] as const
                        ).map((tile) => {
                          const active = paidAmount === tile.value
                          return (
                            <button
                              key={tile.label}
                              type="button"
                              onClick={() => {
                                setPaidAmount(tile.value)
                                if (mode === 'cash') setCashReceived(tile.value)
                              }}
                              className={cn(
                                'flex h-14 flex-col items-center justify-center rounded-md border text-[15px] font-medium',
                                active
                                  ? 'border-ink bg-ink text-surface'
                                  : 'border-border bg-surface text-ink active:bg-subtle'
                              )}
                            >
                              {tile.label}
                              {tile.value > 0 && tile.label !== 'Teljes' ? (
                                <span
                                  className={cn(
                                    'text-[11px] tabular-nums font-normal',
                                    active
                                      ? 'text-surface/80'
                                      : 'text-ink-muted'
                                  )}
                                >
                                  {formatMoneyFt(tile.value)}
                                </span>
                              ) : null}
                            </button>
                          )
                        })}
                      </div>
                      {isCredit ? (
                        <p className="rounded-md border border-warning/40 bg-warning-soft px-2.5 py-2 text-hint text-warning-ink">
                          Hitelre átadás — fizetetlen eladás, áru kimegy.
                        </p>
                      ) : isPartial ? (
                        <p className="rounded-md border border-border bg-surface px-2.5 py-2 text-hint text-ink-secondary">
                          Részfizetés · hátralék{' '}
                          <span className="font-semibold tabular-nums text-ink">
                            {formatMoneyFt(due - paidSum)} Ft
                          </span>
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {cashTender > 0 ? (
                    <div className="space-y-2 rounded-md border border-border bg-surface p-3">
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-hint text-ink-secondary">
                            Kapott KP
                          </span>
                          <Input
                            ref={cashReceivedRef}
                            type="number"
                            inputMode="numeric"
                            min={cashTender}
                            className="h-12 text-[20px] tabular-nums"
                            value={cashReceived || ''}
                            onChange={(e) =>
                              setCashReceived(
                                Math.max(
                                  0,
                                  Math.round(Number(e.target.value) || 0)
                                )
                              )
                            }
                          />
                        </label>
                        <div className="flex flex-col justify-end">
                          <span className="text-hint text-ink-secondary">
                            Visszajáró
                          </span>
                          <p
                            className={cn(
                              'text-[28px] font-semibold tabular-nums tracking-tight',
                              cashOk ? 'text-success-ink' : 'text-danger-ink'
                            )}
                          >
                            {cashOk ? `${formatMoneyFt(change)} Ft` : '—'}
                          </p>
                        </div>
                      </div>
                      <PosCashNumpad
                        value={cashReceived}
                        onChange={setCashReceived}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-11"
                          onClick={() => setCashReceived(cashTender)}
                        >
                          Pontos összeg
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-11"
                          onClick={() => setCashReceived(0)}
                        >
                          Törlés
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {cardTender > 0 ? (
                    <p className="rounded-md border border-border bg-surface px-3 py-2.5 text-body text-ink-secondary">
                      Kártya ·{' '}
                      <span className="font-semibold tabular-nums text-ink">
                        {formatMoneyFt(cardTender)} Ft
                      </span>
                      <span className="mt-0.5 block text-hint text-ink-muted">
                        Terminál külön; itt csak az eladás rögzül.
                      </span>
                    </p>
                  ) : null}

                  {localError ? (
                    <p className="text-body text-danger-ink" role="alert">
                      {localError}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[1fr_1.15fr]">
              {/* Bal: tételek + kompakt összesítő */}
              <div className="flex min-h-0 min-w-0 flex-col border-b border-border md:border-b-0 md:border-r">
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
                  {invoice && billing ? (
                    <div className="mb-3 rounded-md border border-border bg-subtle/40 px-3 py-2.5">
                      <p className="mb-1 text-[12px] font-medium text-ink-secondary">
                        Számlázási adatok
                      </p>
                      <div className="space-y-0.5 text-body leading-relaxed text-ink">
                        {billing.billingName ? (
                          <p className="font-semibold">{billing.billingName}</p>
                        ) : null}
                        <p className="text-ink-secondary">
                          {[billing.billingPostalCode, billing.billingCity]
                            .filter(Boolean)
                            .join(' ')}
                        </p>
                        {billing.billingTaxNumber ? (
                          <p className="tabular-nums text-ink-secondary">
                            Adószám: {billing.billingTaxNumber}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <table className="w-full border-collapse text-body">
                    <thead>
                      <tr className="border-b border-border text-left text-label text-ink-secondary">
                        <th className="pb-2 pr-2 font-medium">Tétel</th>
                        <th className="w-14 pb-2 text-center font-medium">
                          Qty
                        </th>
                        <th className="w-[6.5rem] pb-2 text-right font-medium">
                          Bruttó
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => {
                        const { before, final } = lineAmounts(line)
                        const hasDisc = line.discountPercentage > 0
                        const over =
                          line.onHand != null &&
                          line.quantity > line.onHand + 0.0001
                        return (
                          <tr
                            key={saleLineCartKey(line)}
                            className={cn(
                              'border-b border-border last:border-0',
                              over && 'bg-warning-soft/60'
                            )}
                          >
                            <td className="py-2 pr-2 align-top">
                              <div className="font-semibold text-ink">
                                {line.name}
                              </div>
                              <div className="mt-0.5 text-hint text-ink-secondary">
                                {line.sku}
                              </div>
                            </td>
                            <td className="py-2 text-center tabular-nums text-ink">
                              {line.quantity}{' '}
                              {saleUnitLabel(line.kind, line.unitShortform)}
                            </td>
                            <td className="py-2 text-right tabular-nums">
                              {hasDisc ? (
                                <div className="flex flex-col items-end leading-tight">
                                  <span className="text-[12px] text-ink-muted line-through">
                                    {formatMoneyFt(before)} Ft
                                  </span>
                                  <span className="font-semibold text-warning-ink">
                                    {formatMoneyFt(final)} Ft
                                  </span>
                                </div>
                              ) : (
                                <span className="font-semibold text-ink">
                                  {formatMoneyFt(final)} Ft
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                      {fees.map((fee) => (
                        <tr
                          key={fee.key}
                          className="border-b border-border bg-subtle/40 last:border-0"
                        >
                          <td className="py-2 pr-2 font-semibold text-ink">
                            {fee.name}
                          </td>
                          <td className="py-2 text-center text-ink-muted">—</td>
                          <td className="py-2 text-right font-semibold tabular-nums text-ink">
                            {formatMoneyFt(Math.round(fee.unitPriceGross))} Ft
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="shrink-0 space-y-1 border-t border-border bg-subtle/40 px-4 py-2.5">
                  <SummaryRow
                    label="Nettó"
                    value={`${formatMoneyFt(baseTotals.totalNet)} Ft`}
                  />
                  <SummaryRow
                    label="ÁFA"
                    value={`${formatMoneyFt(baseTotals.totalVat)} Ft`}
                  />
                  {mode === 'cash' && cashRoundingAmount !== 0 ? (
                    <SummaryRow
                      label="KP kerekítés"
                      value={`${cashRoundingAmount > 0 ? '+' : ''}${formatMoneyFt(cashRoundingAmount)} Ft`}
                    />
                  ) : null}
                </div>
              </div>

              {/* Jobb: fizetés — eladó-first */}
              <div className="flex min-h-0 min-w-0 flex-col bg-subtle/30">
                {/* Vevő a scrollon kívül: Dialog + MenuSelect portal={false} */}
                <div className="relative z-20 shrink-0 space-y-3 overflow-visible px-4 pb-3 pt-4">
                  <div>
                    <p className="text-[12px] font-medium uppercase tracking-wide text-ink-muted">
                      Fizetendő
                    </p>
                    <p className="mt-0.5 text-[36px] font-semibold tabular-nums leading-none tracking-tight text-ink md:text-[40px]">
                      {formatMoneyFt(due)}{' '}
                      <span className="text-[20px] font-medium text-ink-secondary">
                        Ft
                      </span>
                    </p>
                    <p className="mt-1.5 text-hint text-ink-secondary">
                      {modeLabel}
                    </p>
                  </div>
                  <div className="relative space-y-1.5">
                    <span className="text-[13px] font-medium text-ink">
                      Vevő
                    </span>
                    <CustomerMenuSelect
                      id="pos-confirm-customer"
                      value={customerId}
                      seed={customerSeed}
                      allowEmpty
                      emptyLabel="Vendég"
                      portal={false}
                      placeholder="Ügyfél keresése…"
                      onChange={onCustomerChange}
                    />
                    {onQuickCustomer ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className={cn(
                          'w-full gap-1.5',
                          touchUi ? 'h-11' : 'h-9'
                        )}
                        onClick={onQuickCustomer}
                      >
                        <UserPlus className="size-3.5" aria-hidden />
                        Új ügyfél…
                      </Button>
                    ) : null}
                    {!canAdjustPaid && mode !== 'split' ? (
                      <p className="text-hint text-ink-muted">
                        Vendég: a teljes összeg megy be. Részfizetéshez válassz
                        vevőt.
                      </p>
                    ) : null}
                    {showInvoiceOption ? (
                      <div className="space-y-2 border-t border-border pt-3">
                        <Switch
                          id="pos-confirm-invoice"
                          checked={wantInvoice}
                          label="Számlát kérek"
                          description="Online számla az eladáshoz (nem AEE nyugta)."
                          onCheckedChange={(checked) => {
                            onWantInvoiceChange?.(checked)
                            if (checked) onEditBilling?.()
                          }}
                        />
                        {wantInvoice ? (
                          <Button
                            type="button"
                            variant="secondary"
                            className={cn(
                              'w-full',
                              touchUi ? 'h-11' : 'h-9'
                            )}
                            onClick={() => onEditBilling?.()}
                          >
                            {billing && billingHasAny(billing)
                              ? 'Számlázási adatok szerkesztése'
                              : 'Számlázási adatok…'}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
                  {mode === 'split' ? (
                    <label className="block space-y-1.5">
                      <span className="text-[13px] font-medium text-ink">
                        Mennyit fizet készpénzzel?
                      </span>
                      <Input
                        type="number"
                        min={1}
                        max={Math.max(0, due - 1)}
                        className={cn(
                          'tabular-nums',
                          touchUi ? 'h-12 text-[20px]' : 'h-11 text-[16px]'
                        )}
                        value={cashPart || ''}
                        onChange={(e) =>
                          setCashPart(
                            Math.max(0, Math.round(Number(e.target.value) || 0))
                          )
                        }
                      />
                      <p className="text-hint text-ink-muted">
                        Kártya rész:{' '}
                        <span className="font-medium tabular-nums text-ink">
                          {formatMoneyFt(Math.max(0, due - cashPart))} Ft
                        </span>
                      </p>
                    </label>
                  ) : canAdjustPaid ? (
                    <div className="space-y-2">
                      <p className="text-[13px] font-medium text-ink">
                        Mennyit fizet most?
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { label: 'Teljes', value: due },
                            { label: 'Fél', value: Math.round(due / 2) },
                            { label: '0 Ft', value: 0 }
                          ] as const
                        ).map((tile) => {
                          const active = paidAmount === tile.value
                          return (
                            <button
                              key={tile.label}
                              type="button"
                              onClick={() => {
                                setPaidAmount(tile.value)
                                if (mode === 'cash') setCashReceived(tile.value)
                              }}
                              className={cn(
                                'flex h-12 flex-col items-center justify-center rounded-md border text-[13px] font-medium transition-colors',
                                touchUi && 'h-14 text-[15px]',
                                active
                                  ? 'border-ink bg-ink text-surface'
                                  : 'border-border bg-surface text-ink hover:border-border-strong hover:bg-subtle'
                              )}
                            >
                              {tile.label}
                              {tile.value > 0 && tile.label !== 'Teljes' ? (
                                <span
                                  className={cn(
                                    'text-[11px] tabular-nums font-normal',
                                    active ? 'text-surface/80' : 'text-ink-muted'
                                  )}
                                >
                                  {formatMoneyFt(tile.value)}
                                </span>
                              ) : null}
                            </button>
                          )
                        })}
                      </div>
                      <label className="block space-y-1">
                        <span className="text-hint text-ink-secondary">
                          Pontos összeg (Ft)
                        </span>
                        <Input
                          type="number"
                          min={0}
                          max={due}
                          className={cn(
                            'tabular-nums',
                            touchUi ? 'h-12 text-[20px]' : 'h-11 text-[16px]'
                          )}
                          value={paidAmount}
                          onChange={(e) => {
                            const n = Math.round(Number(e.target.value) || 0)
                            setPaidAmount(Math.max(0, Math.min(due, n)))
                            if (mode === 'cash') {
                              setCashReceived(Math.max(0, Math.min(due, n)))
                            }
                          }}
                        />
                      </label>
                      {isCredit ? (
                        <p className="rounded-md border border-warning/40 bg-warning-soft px-2.5 py-2 text-hint text-warning-ink">
                          Hitelre átadás — fizetetlen eladás, áru kimegy.
                        </p>
                      ) : isPartial ? (
                        <p className="rounded-md border border-border bg-surface px-2.5 py-2 text-hint text-ink-secondary">
                          Részfizetés · hátralék{' '}
                          <span className="font-semibold tabular-nums text-ink">
                            {formatMoneyFt(due - paidSum)} Ft
                          </span>
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {cashTender > 0 ? (
                    <div className="space-y-2 rounded-md border border-border bg-surface p-3">
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1">
                          <span className="text-hint text-ink-secondary">
                            Kapott KP
                          </span>
                          <Input
                            ref={cashReceivedRef}
                            type="number"
                            inputMode="numeric"
                            min={cashTender}
                            className={cn(
                              'tabular-nums',
                              touchUi ? 'h-12 text-[20px]' : 'h-11 text-[16px]'
                            )}
                            value={cashReceived || ''}
                            onChange={(e) =>
                              setCashReceived(
                                Math.max(
                                  0,
                                  Math.round(Number(e.target.value) || 0)
                                )
                              )
                            }
                          />
                        </label>
                        <div className="flex flex-col justify-end">
                          <span className="text-hint text-ink-secondary">
                            Visszajáró
                          </span>
                          <p
                            className={cn(
                              'font-semibold tabular-nums tracking-tight',
                              touchUi ? 'text-[28px]' : 'text-[24px]',
                              cashOk ? 'text-success-ink' : 'text-danger-ink'
                            )}
                          >
                            {cashOk ? `${formatMoneyFt(change)} Ft` : '—'}
                          </p>
                        </div>
                      </div>
                      {touchUi ? (
                        <PosCashNumpad
                          value={cashReceived}
                          onChange={setCashReceived}
                        />
                      ) : null}
                      {touchUi ? (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            className="h-11"
                            onClick={() => setCashReceived(cashTender)}
                          >
                            Pontos összeg
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            className="h-11"
                            onClick={() => setCashReceived(0)}
                          >
                            Törlés
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {cardTender > 0 ? (
                    <p className="rounded-md border border-border bg-surface px-3 py-2.5 text-body text-ink-secondary">
                      Kártya ·{' '}
                      <span className="font-semibold tabular-nums text-ink">
                        {formatMoneyFt(cardTender)} Ft
                      </span>
                      {cardMethodName ? (
                        <span className="text-hint text-ink-muted">
                          {' '}
                          ({cardMethodName})
                        </span>
                      ) : null}
                      <span className="mt-0.5 block text-hint text-ink-muted">
                        A terminálfizetést külön indítsd; itt csak az eladás
                        rögzül.
                      </span>
                    </p>
                  ) : null}

                  {localError ? (
                    <p className="text-body text-danger-ink" role="alert">
                      {localError}
                    </p>
                  ) : null}
                </div>
              </div>
            </div>
            )}

            <DialogFooter
              className={cn(
                'shrink-0 border-t px-4 sm:justify-end',
                pda
                  ? '!flex-row gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-3'
                  : 'py-3',
                mode === 'card'
                  ? 'border-[#c9cc3a]/60 bg-[#e0e34e]'
                  : 'border-border bg-surface'
              )}
            >
              <Button
                ref={cancelRef}
                type="button"
                variant="secondary"
                className={cn(
                  touchUi || pda ? 'h-12 min-w-[5.5rem]' : 'h-11',
                  pda && 'flex-1',
                  mode === 'card' &&
                    'border-ink/20 bg-white text-ink hover:bg-white hover:text-ink'
                )}
                disabled={loading}
                onClick={() => onOpenChange(false)}
              >
                Mégse
              </Button>
              <Button
                type="button"
                className={cn(
                  touchUi || pda
                    ? 'h-12 min-w-[10rem] text-[15px]'
                    : 'h-11 min-w-[12rem]',
                  pda && 'flex-[2]'
                )}
                loading={loading}
                onClick={() => goNext()}
              >
                {isCredit
                  ? 'Hitelre átadás'
                  : pda
                    ? `Rögzítés · ${formatMoneyFt(paidSum || due)} Ft`
                    : `Eladás rögzítése · ${formatMoneyFt(paidSum || due)} Ft`}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
              <p className="text-[28px] font-semibold tabular-nums tracking-tight text-ink">
                {formatMoneyFt(cardTender)} Ft
              </p>
              <p className="text-body text-ink-secondary">
                {terminalKind === 'teya'
                  ? 'Az összeg a Teya terminálra megy. Sikeres fizetés után az eladás automatikusan rögzül.'
                  : 'Indítsd a kártyaterminálon ezt az összeget. Sikeres fizetés után erősítsd meg — csak ezután rögzül az eladás.'}
              </p>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={terminalKind === 'teya' ? 'primary' : 'secondary'}
                  disabled={!teyaConfig?.teyaReady || terminalBusy}
                  onClick={() => {
                    setTerminalKind('teya')
                    void launchTerminal('teya')
                  }}
                >
                  Teya
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={terminalKind === 'manual' ? 'primary' : 'secondary'}
                  disabled={terminalBusy}
                  onClick={() => setTerminalKind('manual')}
                >
                  Kézi terminál
                </Button>
              </div>

              {!teyaConfig?.teyaReady ? (
                <p className="text-hint text-ink-muted">
                  Teya nincs bekötve.{' '}
                  <Link
                    href="/pos?beallitasok=1"
                    className="underline underline-offset-2"
                  >
                    POS beállítások
                  </Link>
                </p>
              ) : (
                <p className="text-hint text-ink-muted">
                  {terminalKind === 'teya'
                    ? `Teya POSLink · státusz: ${teyaStatus ?? 'indítás…'}`
                    : 'Külső banki terminál: írd be az összeget a gépen, majd erősítsd meg itt.'}
                </p>
              )}

              {terminalKind === 'manual' ? (
                <label className="block space-y-1">
                  <span className="text-hint text-ink-secondary">
                    Auth / bizonylat kód (opcionális)
                  </span>
                  <Input
                    className="h-11"
                    value={authCode}
                    placeholder="pl. engedélykód"
                    onChange={(e) => setAuthCode(e.target.value)}
                  />
                </label>
              ) : null}

              {localError ? (
                <p className="text-body text-danger-ink" role="alert">
                  {localError}
                </p>
              ) : null}
            </div>

            <DialogFooter
              className={cn(
                'shrink-0 border-t border-[#c9cc3a]/60 bg-[#e0e34e] px-4 sm:justify-end',
                pda
                  ? '!flex-row gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-3'
                  : 'py-3'
              )}
            >
              <Button
                type="button"
                variant="secondary"
                className={cn(
                  'border-ink/20 bg-white text-ink hover:bg-white hover:text-ink',
                  pda ? 'h-12 flex-1' : 'h-11'
                )}
                disabled={loading}
                onClick={() => {
                  pollStopRef.current = true
                  if (teyaPaymentId) {
                    void cancelCardTerminalCharge(teyaPaymentId)
                  }
                  setTerminalBusy(false)
                  setStep('review')
                  setLocalError(null)
                }}
              >
                Vissza
              </Button>
              {terminalKind === 'teya' ? (
                <Button
                  type="button"
                  variant="secondary"
                  className={pda ? 'h-12 flex-[2]' : 'h-11'}
                  disabled={loading || terminalBusy}
                  onClick={() => void launchTerminal('teya')}
                >
                  Újra
                </Button>
              ) : (
                <Button
                  type="button"
                  className={pda ? 'h-12 flex-[2] text-[15px]' : 'h-11 min-w-[10rem]'}
                  loading={loading || terminalBusy}
                  onClick={finishTerminal}
                >
                  {pda ? 'Sikeres — rögzítés' : 'Sikeres — eladás rögzítése'}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function SummaryRow({
  label,
  value,
  tone
}: {
  label: string
  value: string
  tone?: 'warning'
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-body">
      <span
        className={cn(
          tone === 'warning' ? 'text-warning-ink' : 'text-ink-secondary'
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          'tabular-nums font-medium',
          tone === 'warning' ? 'text-warning-ink' : 'text-ink'
        )}
      >
        {value}
      </span>
    </div>
  )
}
