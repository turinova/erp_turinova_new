'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  Archive,
  ArrowLeft,
  Download,
  ExternalLink,
  Pencil,
  Undo2,
  UserPlus
} from 'lucide-react'
import { toast } from 'sonner'

import { InvoiceIssueDialog } from '@/components/invoicing/invoice-issue-dialog'
import { SourceInvoicesSection } from '@/components/invoicing/source-invoices-section'
import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import { CancelSaleDialog } from '@/components/sales/cancel-sale-dialog'
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow
} from '@/components/patterns/data-table'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { StatusBadge } from '@/components/patterns/status-badge'
import { SaleAssignCustomerDialog } from '@/components/sales/sale-assign-customer-dialog'
import { SaleBillingEditDialog } from '@/components/sales/sale-billing-edit-dialog'
import { SaleEditPaymentDialog } from '@/components/sales/sale-edit-payment-dialog'
import { SaleNoteCard } from '@/components/sales/sale-note-card'
import { SalePaymentsSection } from '@/components/sales/sale-payments-section'
import { SaleRecordPaymentDialog } from '@/components/sales/sale-record-payment-dialog'
import { SaleReturnDialog } from '@/components/sales/sale-return-dialog'
import { SaleTotalsBreakdown } from '@/components/sales/sale-totals-breakdown'
import { SaleVoidPaymentDialog } from '@/components/sales/sale-void-payment-dialog'
import type { OptiCustomerOption } from '@/lib/customers/queries'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  resolveInvoiceKindOptions,
  saleInvoiceCtaLabel,
  stornoTargetIds
} from '@/lib/invoicing/invoice-rules'
import {
  type InvoiceIssueKind,
  type InvoiceListItem
} from '@/lib/invoicing/types'
import type { PaymentMethodOption } from '@/lib/payment-methods/queries'
import {
  archiveSaleAction,
  fulfillSaleAction,
  unarchiveSaleAction
} from '@/lib/sales/actions'
import { canArchiveSale, canUnarchiveSale } from '@/lib/sales/archive'
import {
  canCancelSale,
  SALE_CANCEL_REASON_LABEL,
  type SaleCancelReason
} from '@/lib/sales/cancel'
import { salePaymentRemaining } from '@/lib/sales/payment-edit'
import type { SalePaymentRow } from '@/lib/sales/queries'
import {
  canStartSaleReturn,
  formatMoneyFt,
  SALE_CHANNEL_LABEL,
  SALE_PAYMENT_STATUS_LABEL,
  SALE_STATUS_LABEL,
  salePaymentTone,
  saleStatusTone,
  type SalePaymentStatus,
  type SaleStatus
} from '@/lib/sales/parse'
import type {
  SaleCustomerSnapshot,
  SaleDetail,
  SaleItemRow
} from '@/lib/sales/queries'
import type { SaleTotalsResult } from '@/lib/sales/totals'
import { cn } from '@/lib/utils'

function formatQty(n: number) {
  if (Number.isInteger(n)) return String(n)
  return n.toLocaleString('hu-HU', { maximumFractionDigits: 3 })
}

function formatDateTime(iso: string | null) {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('hu-HU')
  } catch {
    return '—'
  }
}

function totalsFromDetail(detail: SaleDetail): SaleTotalsResult {
  const itemsGross = detail.items
    .filter((i) => i.item_kind === 'product' || i.item_kind === 'sheet_material' || i.item_kind === 'linear_material')
    .reduce((s, i) => s + i.total_gross, 0)
  const feesGross = detail.items
    .filter((i) => i.item_kind === 'fee')
    .reduce((s, i) => s + i.total_gross, 0)
  const subtotalGross = itemsGross + feesGross
  const due = detail.total_gross + detail.cash_rounding_amount

  return {
    itemsGross,
    feesGross,
    subtotalGross,
    globalDiscountAmount: detail.discount_amount,
    globalDiscountPercent: detail.discount_percentage,
    subtotalNet: detail.subtotal_net,
    subtotalVat: detail.total_vat,
    totalGross: detail.total_gross,
    totalNet: detail.subtotal_net,
    totalVat: detail.total_vat,
    cashRoundingAmount: detail.cash_rounding_amount,
    due
  }
}

function lineBeforeGross(it: SaleItemRow) {
  return Math.round(it.quantity * it.unit_price_gross)
}

/** Fehér tartalomkártya — surface, nem subtle. */
function InfoCard({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-md border border-border bg-surface p-3">
      <h3 className="mb-1.5 text-body font-semibold text-ink">{title}</h3>
      <div className="space-y-0.5 text-body leading-relaxed text-ink-secondary">
        {children}
      </div>
    </div>
  )
}

function hasBilling(c: SaleCustomerSnapshot) {
  return Boolean(
    c.billing_name ||
      c.billing_city ||
      c.billing_street ||
      c.billing_tax_number ||
      c.billing_postal_code
  )
}

function contactHint(c: SaleCustomerSnapshot) {
  return c.mobile || c.email || c.billing_city || null
}

type Props = {
  detail: SaleDetail
  paymentMethods: PaymentMethodOption[]
  canWrite: boolean
  invoices?: InvoiceListItem[]
  hasAgentKey?: boolean
  customerSeed?: OptiCustomerOption[]
  canInvoice?: boolean
  showStockUi?: boolean
}

export function SaleDetailClient({
  detail,
  paymentMethods,
  canWrite,
  invoices = [],
  hasAgentKey = false,
  customerSeed = [],
  canInvoice = true,
  showStockUi = true
}: Props) {
  const router = useRouter()
  const searchParams = useSearchParams()
  /** POS visszáru belépő — replace után is megmarad. */
  const [fromPos] = useState(() => searchParams.get('from') === 'pos')
  const salePath = fromPos
    ? `/ertekesitesek/${detail.id}?from=pos`
    : `/ertekesitesek/${detail.id}`
  const [returnOpen, setReturnOpen] = useState(false)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [billingOpen, setBillingOpen] = useState(false)
  const [assignCustomerOpen, setAssignCustomerOpen] = useState(false)
  const [editPayment, setEditPayment] = useState<SalePaymentRow | null>(null)
  const [voidPayment, setVoidPayment] = useState<SalePaymentRow | null>(null)
  const [openInvoiceAfterBilling, setOpenInvoiceAfterBilling] = useState(false)
  const [preferredKind, setPreferredKind] = useState<InvoiceIssueKind | null>(
    null
  )
  const [fulfillOpen, setFulfillOpen] = useState(false)
  const [fulfillPending, startFulfill] = useTransition()
  const [openInvoiceAfterFulfill, setOpenInvoiceAfterFulfill] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [unarchiveOpen, setUnarchiveOpen] = useState(false)
  const [archivePending, setArchivePending] = useState(false)

  const stornoOfIds = useMemo(() => stornoTargetIds(invoices), [invoices])

  const hasProforma = invoices.some(
    (i) => i.invoice_type === 'dijbekero' && !stornoOfIds.has(i.id)
  )
  const hasFinalInvoice = invoices.some(
    (i) => i.invoice_type === 'szamla' && !stornoOfIds.has(i.id)
  )
  const finalInvoice = useMemo(
    () =>
      invoices.find(
        (i) => i.invoice_type === 'szamla' && !stornoOfIds.has(i.id)
      ) ?? null,
    [invoices, stornoOfIds]
  )
  const customer = detail.customer
  const billingFilled = hasBilling(customer)
  const canEditBilling =
    canWrite &&
    detail.status !== 'cancelled' &&
    !detail.archived_at &&
    !hasFinalInvoice
  const canAssignCustomer = canEditBilling

  const isConfirmed = detail.status === 'confirmed'
  const canFulfill =
    canWrite && isConfirmed && !hasFinalInvoice && !detail.archived_at

  const isUnpaidLike =
    detail.payment_status === 'unpaid' || detail.payment_status === 'partial'
  const needsProformaCta =
    canInvoice &&
    canWrite &&
    detail.status !== 'cancelled' &&
    !detail.archived_at &&
    isUnpaidLike &&
    !hasProforma &&
    !hasFinalInvoice

  /** Végszámla csak fulfilled + paid után (HU teljesítés). */
  const canRecordPayment =
    canWrite &&
    detail.status !== 'cancelled' &&
    detail.status !== 'returned' &&
    !detail.archived_at &&
    !hasFinalInvoice &&
    (detail.payment_status === 'unpaid' || detail.payment_status === 'partial')

  const invoiceKind = useMemo(
    () => resolveInvoiceKindOptions(detail, invoices),
    [detail, invoices]
  )
  const invoiceCtaLabel = useMemo(
    () => saleInvoiceCtaLabel(detail, invoices),
    [detail, invoices]
  )
  const canIssueInvoiceDoc =
    canInvoice &&
    canWrite &&
    detail.status !== 'cancelled' &&
    !detail.archived_at &&
    Boolean(hasAgentKey) &&
    billingFilled &&
    invoiceKind.options.length > 0

  /** Certainty-first: egy következő workflow lépés (POS paid+fulfilled → null). */
  type NextStep = 'fulfill' | 'proforma' | 'pay' | 'final' | null
  const nextStep: NextStep = needsProformaCta
    ? 'proforma'
    : canRecordPayment && (hasProforma || !canInvoice)
      ? 'pay'
      : canFulfill
        ? 'fulfill'
        : canInvoice &&
            detail.payment_status === 'paid' &&
            !isConfirmed &&
            !hasFinalInvoice &&
            invoiceKind.options.some((o) => o.value === 'normal')
          ? 'final'
          : null

  function openInvoiceFlow(kind: InvoiceIssueKind | null) {
    if (!billingFilled) {
      setPreferredKind(kind)
      setOpenInvoiceAfterBilling(true)
      setBillingOpen(true)
      return
    }
    setPreferredKind(kind)
    setInvoiceOpen(true)
  }

  const canReturn =
    showStockUi &&
    canWrite &&
    !detail.archived_at &&
    canStartSaleReturn(detail.status as SaleStatus) &&
    detail.items.some((it) => {
      const rem = it.quantity - (detail.returnedQtyByItemId[it.id] ?? 0)
      return rem > 0.0001
    })

  const cancelGate = useMemo(
    () =>
      canCancelSale({
        status: detail.status as SaleStatus,
        archivedAt: detail.archived_at,
        hasActiveFinalInvoice: hasFinalInvoice
      }),
    [detail.status, detail.archived_at, hasFinalInvoice]
  )
  const archiveGate = useMemo(
    () =>
      canArchiveSale({
        status: detail.status as SaleStatus,
        archivedAt: detail.archived_at
      }),
    [detail.status, detail.archived_at]
  )
  const unarchiveGate = useMemo(
    () => canUnarchiveSale({ archivedAt: detail.archived_at }),
    [detail.archived_at]
  )
  const canCancel = canWrite && cancelGate.ok
  const canArchive = canWrite && archiveGate.ok
  const canUnarchive = canWrite && unarchiveGate.ok

  useEffect(() => {
    if (searchParams.get('return') === '1' && canReturn) {
      setReturnOpen(true)
      router.replace(salePath, { scroll: false })
      return
    }
    if (searchParams.get('fulfill') === '1' && canFulfill) {
      setFulfillOpen(true)
      if (hasProforma && detail.payment_status === 'paid') {
        setOpenInvoiceAfterFulfill(true)
      }
      router.replace(salePath, { scroll: false })
      return
    }
    const issue = searchParams.get('issue')
    if (
      canInvoice &&
      issue &&
      canWrite &&
      detail.status !== 'cancelled'
    ) {
      // Végszámla csak ha már teljesítve
      if (issue === 'normal' && isConfirmed) {
        setFulfillOpen(true)
        setOpenInvoiceAfterFulfill(true)
        router.replace(salePath, { scroll: false })
        return
      }
      const kind: InvoiceIssueKind | null =
        issue === 'proforma'
          ? 'proforma'
          : issue === 'normal'
            ? 'normal'
            : null
      setPreferredKind(kind)
      if (!billingFilled) {
        setOpenInvoiceAfterBilling(true)
        setBillingOpen(true)
      } else {
        setInvoiceOpen(true)
      }
      router.replace(salePath, { scroll: false })
    }
  }, [
    searchParams,
    canReturn,
    canFulfill,
    canWrite,
    canInvoice,
    detail.id,
    detail.status,
    detail.payment_status,
    billingFilled,
    hasProforma,
    isConfirmed,
    router,
    salePath
  ])

  useEffect(() => {
    if (!openInvoiceAfterBilling || !billingFilled || billingOpen) return
    setOpenInvoiceAfterBilling(false)
    setInvoiceOpen(true)
  }, [openInvoiceAfterBilling, billingFilled, billingOpen])

  const totals = totalsFromDetail(detail)
  const paymentTone = salePaymentTone(
    detail.payment_status as SalePaymentStatus
  )
  const primaryPay = detail.payments.find((p) => p.kind === 'payment')
  const isGuest = !customer.id && !customer.name
  const customerHref = customer.id ? `/ugyfelek/${customer.id}` : null
  const secondary = contactHint(customer)

  const metaParts = [
    detail.warehouse_name,
    SALE_CHANNEL_LABEL[detail.channel] ?? detail.channel,
    detail.created_by_label ? `Eladó: ${detail.created_by_label}` : null,
    formatDateTime(detail.fulfilled_at ?? detail.created_at),
    primaryPay?.payment_method_name
  ].filter(Boolean)

  return (
    <div className="space-y-4">
      {fromPos ? (
        <div className="sticky top-0 z-20 -mx-1 border-b border-border bg-surface/95 px-1 py-2 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
          <Button
            type="button"
            variant="secondary"
            className="h-11"
            onClick={() => router.push('/pos')}
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Vissza a pultra
          </Button>
        </div>
      ) : null}
      <PageHeader
        title={detail.sale_number}
        description={metaParts.join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={paymentTone} variant="solid">
              {SALE_PAYMENT_STATUS_LABEL[
                detail.payment_status as SalePaymentStatus
              ] ?? detail.payment_status}
            </StatusBadge>
            <StatusBadge
              tone={saleStatusTone(detail.status as SaleStatus)}
              variant="soft"
            >
              {SALE_STATUS_LABEL[detail.status as SaleStatus] ?? detail.status}
            </StatusBadge>
            {detail.archived_at ? (
              <StatusBadge tone="neutral" variant="soft">
                Archívum
              </StatusBadge>
            ) : null}
            {detail.pos_shift_id ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  router.push(`/ertekesitesek/muszakok/${detail.pos_shift_id}`)
                }
              >
                Műszak
              </Button>
            ) : null}
            {hasFinalInvoice && finalInvoice ? (
              <a
                href={`/api/invoices/${finalInvoice.id}/pdf`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: 'secondary' })}
              >
                <Download className="size-3.5" aria-hidden />
                Számla PDF
              </a>
            ) : null}
            {canReturn ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setReturnOpen(true)}
              >
                <Undo2 className="size-3.5" aria-hidden />
                Visszáru indítása
              </Button>
            ) : null}
            {canCancel ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCancelOpen(true)}
              >
                Eladást lemond
              </Button>
            ) : null}
            {canArchive ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setArchiveOpen(true)}
              >
                <Archive className="size-3.5" aria-hidden />
                Archívumba
              </Button>
            ) : null}
            {canUnarchive ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setUnarchiveOpen(true)}
              >
                Archívumból vissza
              </Button>
            ) : null}
          </div>
        }
      />

      {detail.status === 'cancelled' ? (
        <div className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-body text-danger-ink">
          <p className="font-medium">Lemondva</p>
          <p className="mt-0.5 text-hint">
            {[
              detail.cancelled_at
                ? formatDateTime(detail.cancelled_at)
                : null,
              detail.cancelled_by_label,
              detail.cancel_reason
                ? SALE_CANCEL_REASON_LABEL[
                    detail.cancel_reason as SaleCancelReason
                  ] ?? detail.cancel_reason
                : null,
              detail.cancel_note
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      ) : null}

      {detail.archived_at ? (
        <div className="rounded-md border border-border bg-subtle px-3 py-2.5 text-body text-ink-secondary">
          Archívumban
          {` · ${formatDateTime(detail.archived_at)}`}
          {detail.archived_by_label
            ? ` · ${detail.archived_by_label}`
            : ''}
        </div>
      ) : null}

      {nextStep === 'proforma' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/35 bg-warning-soft px-3 py-2.5">
          <p className="text-body text-warning-ink">
            {isConfirmed
              ? billingFilled
                ? 'Átadásra vár · fizetetlen — állíts ki díjbekérőt. A készlet még nem csökkent.'
                : 'Átadásra vár · fizetetlen — töltsd ki a számlázást, majd díjbekérő.'
              : billingFilled
                ? 'Fizetetlen eladás — még nincs díjbekérő.'
                : 'Fizetetlen eladás — előbb töltsd ki a számlázási adatokat, aztán díjbekérő.'}
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => openInvoiceFlow('proforma')}
          >
            {billingFilled
              ? 'Díjbekérő kiállítása'
              : 'Számlázás kitöltése'}
          </Button>
        </div>
      ) : null}

      {nextStep === 'pay' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-subtle px-3 py-2.5">
          <p className="text-body text-ink-secondary">
            {canInvoice && hasProforma
              ? `Van díjbekérő — ha megérkezett az utalás, rögzítsd a fizetést${
                  isConfirmed
                    ? ', majd add át az árut'
                    : ', majd állíts ki végszámlát'
                }. Előlegszámla a Bizonylatoknál.`
              : isConfirmed
                ? 'Fizetetlen eladás — rögzítsd a fizetést, majd add át az árut.'
                : 'Fizetetlen eladás — rögzítsd a fizetést.'}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setPayOpen(true)}
          >
            Fizetés rögzítése
          </Button>
        </div>
      ) : null}

      {nextStep === 'fulfill' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/35 bg-warning-soft px-3 py-2.5">
          <p className="text-body text-warning-ink">
            Fizetés megérkezett — add át az árut
            {showStockUi ? '. A készlet ekkor csökken' : ''}
            {canInvoice && hasProforma ? ', utána jön a végszámla' : ''}.
          </p>
          <Button type="button" size="sm" onClick={() => setFulfillOpen(true)}>
            Áru átadása
          </Button>
        </div>
      ) : null}

      {nextStep === 'final' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-subtle px-3 py-2.5">
          <p className="text-body text-ink-secondary">
            Áru átadva és fizetve — állítsd ki a bizonylatot.
          </p>
          <Button
            type="button"
            size="sm"
            onClick={() => openInvoiceFlow(invoiceKind.defaultKind)}
          >
            {invoiceCtaLabel}
          </Button>
        </div>
      ) : null}

      {detail.customer_special_order_id && detail.cso_order_number ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-subtle px-3 py-2.5">
          <p className="text-body text-ink-secondary">
            Ügyfélrendelés-átadásból:{' '}
            <Link
              href={`/ugyfelrendelesek/${detail.customer_special_order_id}`}
              className="font-medium text-ink underline-offset-2 hover:underline"
            >
              {detail.cso_order_number}
            </Link>
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              router.push(
                `/ugyfelrendelesek/${detail.customer_special_order_id}`
              )
            }
          >
            Rendelés megnyitása
          </Button>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <InfoCard title="Ügyfél">
          {isGuest ? (
            <p className="font-medium text-ink">Vendég</p>
          ) : (
            <>
              {customerHref ? (
                <Link
                  href={customerHref}
                  className="font-medium text-ink underline-offset-2 hover:underline"
                >
                  {customer.name}
                </Link>
              ) : (
                <p className="font-medium text-ink">{customer.name}</p>
              )}
              {secondary ? (
                <p>{secondary}</p>
              ) : (
                <p className="text-hint text-ink-muted">Nincs kontakt</p>
              )}
              {customer.mobile && customer.email ? (
                <p className="text-hint">{customer.email}</p>
              ) : null}
              {customerHref ? (
                <div className="pt-2">
                  <Link
                    href={customerHref}
                    className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-hint font-medium text-ink-secondary no-underline hover:bg-subtle hover:text-ink"
                  >
                    <ExternalLink className="size-3.5" aria-hidden />
                    Ügyfél megnyitása
                  </Link>
                </div>
              ) : null}
            </>
          )}
          {canAssignCustomer ? (
            <div className="pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setAssignCustomerOpen(true)}
              >
                <UserPlus className="size-3.5" aria-hidden />
                {isGuest ? 'Ügyfél hozzárendelése' : 'Ügyfél csere'}
              </Button>
            </div>
          ) : hasFinalInvoice ? (
            <p className="pt-1 text-hint text-ink-muted">
              Aktív számla mellett nem módosítható.
            </p>
          ) : null}
        </InfoCard>

        <InfoCard title="Számlázási adatok">
          {hasBilling(customer) ? (
            <>
              {customer.billing_name ? (
                <p className="font-medium text-ink">{customer.billing_name}</p>
              ) : null}
              <p>
                {[customer.billing_postal_code, customer.billing_city]
                  .filter(Boolean)
                  .join(' ')}
              </p>
              <p>
                {[customer.billing_street, customer.billing_house_number]
                  .filter(Boolean)
                  .join(' ')}
              </p>
              {customer.billing_country ? (
                <p>{customer.billing_country}</p>
              ) : null}
              {customer.billing_tax_number ? (
                <p>Adószám: {customer.billing_tax_number}</p>
              ) : null}
              <p className="pt-1 text-hint text-ink-muted">
                Az eladáson rögzítve — nem az élő ügyféltörzs.
              </p>
            </>
          ) : (
            <p className="text-hint text-ink-muted">
              Nincs számlázási adat ezen az eladáson
              {isGuest ? ' (vendég).' : '.'}
            </p>
          )}
          {canEditBilling ? (
            <div className="pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setOpenInvoiceAfterBilling(false)
                  setBillingOpen(true)
                }}
              >
                <Pencil className="size-3.5" aria-hidden />
                {billingFilled ? 'Szerkesztés' : 'Kitöltés'}
              </Button>
            </div>
          ) : hasFinalInvoice ? (
            <p className="pt-1 text-hint text-ink-muted">
              Aktív számla mellett nem módosítható.
            </p>
          ) : null}
        </InfoCard>
      </div>

      <SaleNoteCard
        salesOrderId={detail.id}
        note={detail.note}
        canWrite={canWrite}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-md border border-border bg-surface">
            <DataTable>
              <DataTableHead>
                <DataTableRow>
                  <DataTableHeaderCell>Tétel</DataTableHeaderCell>
                  <DataTableHeaderCell align="right">Qty</DataTableHeaderCell>
                  <DataTableHeaderCell align="right">
                    Bruttó egységár
                  </DataTableHeaderCell>
                  <DataTableHeaderCell align="right">Kedv.</DataTableHeaderCell>
                  <DataTableHeaderCell align="right">
                    Bruttó összeg
                  </DataTableHeaderCell>
                </DataTableRow>
              </DataTableHead>
              <DataTableBody>
                {detail.items.map((it) => {
                  const isFee = it.item_kind === 'fee'
                  const before = lineBeforeGross(it)
                  const hasDisc =
                    it.discount_amount > 0 || it.discount_percentage > 0
                  const returned = detail.returnedQtyByItemId[it.id] ?? 0
                  return (
                    <DataTableRow key={it.id}>
                      <DataTableCell>
                        {it.accessory_id ? (
                          <Link
                            href={`/torzsadatok/alapanyagok/termekek/${it.accessory_id}`}
                            className="font-medium text-ink underline-offset-2 hover:underline"
                          >
                            {it.name_snapshot}
                          </Link>
                        ) : (
                          <span className="font-medium text-ink">
                            {it.name_snapshot}
                          </span>
                        )}
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {isFee ? (
                            <span className="text-hint text-ink-muted">Díj</span>
                          ) : it.sku_snapshot ? (
                            <span className="text-hint text-ink-secondary">
                              {it.sku_snapshot}
                            </span>
                          ) : null}
                          {hasDisc ? (
                            <StatusBadge tone="warning" variant="soft">
                              {it.discount_percentage > 0
                                ? `−${it.discount_percentage}%`
                                : `−${formatMoneyFt(it.discount_amount)} Ft`}
                            </StatusBadge>
                          ) : null}
                          {returned > 0 ? (
                            <StatusBadge tone="warning" variant="outline">
                              Vissza: {formatQty(returned)}
                            </StatusBadge>
                          ) : null}
                        </div>
                      </DataTableCell>
                      <DataTableCell align="right" className="tabular-nums">
                        {formatQty(it.quantity)} {it.unit_shortform}
                      </DataTableCell>
                      <DataTableCell align="right" className="tabular-nums">
                        {formatMoneyFt(it.unit_price_gross)}
                      </DataTableCell>
                      <DataTableCell
                        align="right"
                        className={cn(
                          'tabular-nums',
                          hasDisc
                            ? 'font-medium text-warning-ink'
                            : 'text-ink-secondary'
                        )}
                      >
                        {hasDisc
                          ? it.discount_percentage > 0
                            ? `${it.discount_percentage}%`
                            : `−${formatMoneyFt(it.discount_amount)}`
                          : '—'}
                      </DataTableCell>
                      <DataTableCell align="right" className="tabular-nums">
                        {hasDisc ? (
                          <div className="flex flex-col items-end leading-tight">
                            <span className="text-[12px] text-ink-muted line-through">
                              {formatMoneyFt(before)}
                            </span>
                            <span className="font-semibold text-warning-ink">
                              {formatMoneyFt(it.total_gross)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-semibold text-ink">
                            {formatMoneyFt(it.total_gross)}
                          </span>
                        )}
                      </DataTableCell>
                    </DataTableRow>
                  )
                })}
              </DataTableBody>
            </DataTable>
          </div>

          {detail.returns.length > 0 ? (
            <div className="rounded-md border border-border bg-surface p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h3 className="text-body font-semibold text-ink">Visszáruk</h3>
                <StatusBadge tone="warning" variant="soft">
                  Visszáru
                </StatusBadge>
              </div>
              <ul className="divide-y divide-border rounded-md border border-border">
                {detail.returns.map((ret) => (
                  <li
                    key={ret.id}
                    className="border-l-2 border-l-warning px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold text-ink">
                        {ret.return_number}
                      </span>
                      <span className="font-semibold tabular-nums text-warning-ink">
                        −{formatMoneyFt(ret.refund_amount)} Ft
                      </span>
                    </div>
                    <p className="mt-0.5 text-hint text-ink-secondary">
                      {formatDateTime(ret.created_at)}
                      {ret.reason ? ` · ${ret.reason}` : ''}
                    </p>
                    <ul className="mt-2 space-y-1">
                      {ret.items.map((it) => (
                        <li
                          key={it.id}
                          className="flex flex-wrap items-center gap-1.5 text-body text-ink-secondary"
                        >
                          {it.item_kind === 'product' ? (
                            <StatusBadge
                              tone={it.restock ? 'success' : 'neutral'}
                              variant="outline"
                            >
                              {it.restock ? 'Készletbe' : 'Nem került készletbe'}
                            </StatusBadge>
                          ) : (
                            <StatusBadge tone="neutral" variant="outline">
                              Díj
                            </StatusBadge>
                          )}
                          <span>
                            {it.name_snapshot} × {formatQty(it.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <aside className="space-y-3 rounded-md border border-border bg-surface p-3">
          <SaleTotalsBreakdown
            totals={totals}
            dueTone={paymentTone === 'neutral' ? undefined : paymentTone}
          />
          <div className="space-y-1.5">
            <a
              href="#fizetesek"
              className="block rounded-md border border-border px-2.5 py-2 text-hint text-ink-secondary underline-offset-2 hover:bg-subtle hover:text-ink hover:underline"
            >
              <span className="font-medium text-ink">
                {SALE_PAYMENT_STATUS_LABEL[
                  detail.payment_status as SalePaymentStatus
                ] ?? detail.payment_status}
              </span>
              {salePaymentRemaining(detail) > 0 ? (
                <span className="mt-0.5 block tabular-nums">
                  Hátralék {formatMoneyFt(salePaymentRemaining(detail))} Ft →
                </span>
              ) : (
                <span className="mt-0.5 block">Befizetések →</span>
              )}
            </a>
            {canInvoice && canWrite && detail.status !== 'cancelled' ? (
              <a
                href="#bizonylatok"
                className="block rounded-md border border-border px-2.5 py-2 text-hint text-ink-secondary underline-offset-2 hover:bg-subtle hover:text-ink hover:underline"
              >
                Bizonylatok →
              </a>
            ) : null}
          </div>
        </aside>
      </div>

      <SalePaymentsSection
        detail={detail}
        canWrite={canWrite}
        hasFinalInvoice={hasFinalInvoice}
        canRecordPayment={canRecordPayment}
        onRecordPayment={() => setPayOpen(true)}
        onEditPayment={setEditPayment}
        onVoidPayment={setVoidPayment}
      />

      {canInvoice ? (
        <SourceInvoicesSection
          invoices={invoices}
          canWrite={canWrite}
          hasAgentKey={hasAgentKey}
          listHref="/szamlak"
          listLinkLabel="Összes számla"
          hint="Díjbekérő, előleg, számla — ezen az eladáson"
          showEmptyCta={canIssueInvoiceDoc}
          showHeaderCta={canIssueInvoiceDoc}
          emptyCtaLabel={invoiceCtaLabel}
          onEmptyCta={() => openInvoiceFlow(invoiceKind.defaultKind)}
        />
      ) : null}

      {showStockUi ? (
        <p className="text-hint text-ink-secondary">
          <Link
            href="/keszlet/mozgasok?sourceType=sale"
            className="underline-offset-2 hover:underline"
          >
            Kapcsolódó készletmozgások
          </Link>
          {' · '}
          <Link
            href="/keszlet/mozgasok?sourceType=sale_return"
            className="underline-offset-2 hover:underline"
          >
            Visszáru mozgások
          </Link>
        </p>
      ) : null}

      {canReturn ? (
        <SaleReturnDialog
          open={returnOpen}
          onOpenChange={setReturnOpen}
          detail={detail}
          paymentMethods={paymentMethods}
        />
      ) : null}

      {canEditBilling ? (
        <SaleBillingEditDialog
          open={billingOpen}
          onOpenChange={(open) => {
            setBillingOpen(open)
            if (!open && !billingFilled) setOpenInvoiceAfterBilling(false)
          }}
          detail={detail}
        />
      ) : null}

      {canAssignCustomer ? (
        <SaleAssignCustomerDialog
          open={assignCustomerOpen}
          onOpenChange={setAssignCustomerOpen}
          salesOrderId={detail.id}
          saleNumber={detail.sale_number}
          isReplace={!isGuest}
          seed={customerSeed}
        />
      ) : null}

      {canInvoice && canWrite ? (
        <InvoiceIssueDialog
          open={invoiceOpen}
          onOpenChange={(open) => {
            setInvoiceOpen(open)
            if (!open) setPreferredKind(null)
          }}
          detail={detail}
          hasAgentKey={hasAgentKey}
          invoices={invoices}
          preferredKind={preferredKind}
        />
      ) : null}

      {canRecordPayment ? (
        <SaleRecordPaymentDialog
          open={payOpen}
          onOpenChange={setPayOpen}
          detail={detail}
          paymentMethods={paymentMethods}
          hasProforma={hasProforma && !hasFinalInvoice}
          hasFinalInvoice={hasFinalInvoice}
          afterPayNavigate={
            isConfirmed
              ? 'fulfill'
              : hasProforma && !hasFinalInvoice
                ? 'final'
                : null
          }
        />
      ) : null}

      <SaleEditPaymentDialog
        open={Boolean(editPayment)}
        onOpenChange={(open) => {
          if (!open) setEditPayment(null)
        }}
        detail={detail}
        payment={editPayment}
        paymentMethods={paymentMethods}
      />

      <SaleVoidPaymentDialog
        open={Boolean(voidPayment)}
        onOpenChange={(open) => {
          if (!open) setVoidPayment(null)
        }}
        payment={voidPayment}
        saleNumber={detail.sale_number}
      />

      <ConfirmDialog
        open={fulfillOpen}
        onOpenChange={(open) => {
          if (!open && !fulfillPending) {
            setFulfillOpen(false)
            if (!openInvoiceAfterFulfill) setOpenInvoiceAfterFulfill(false)
          }
        }}
        title="Áru átadása"
        description={`${detail.sale_number} —${
          showStockUi ? ' a készlet most csökken. ' : ' '
        }Ez után az eladás „Teljesítve” lesz.`}
        confirmLabel="Áru átadása"
        cancelLabel="Mégse"
        variant="primary"
        loading={fulfillPending}
        onConfirm={() => {
          startFulfill(async () => {
            const result = await fulfillSaleAction(detail.id)
            if (!result.ok) {
              toast.error(result.message)
              return
            }
            toast.success(
              showStockUi ? 'Áru átadva — készlet csökkent.' : 'Áru átadva.'
            )
            setFulfillOpen(false)
            const wantInvoice =
              canInvoice &&
              (openInvoiceAfterFulfill ||
                (hasProforma && detail.payment_status === 'paid'))
            setOpenInvoiceAfterFulfill(false)
            if (wantInvoice) {
              router.push(`/ertekesitesek/${detail.id}?issue=normal`)
            }
            router.refresh()
          })
        }}
      />

      {canCancel ? (
        <CancelSaleDialog
          open={cancelOpen}
          onOpenChange={setCancelOpen}
          saleId={detail.id}
          saleNumber={detail.sale_number}
          customerName={detail.customer_name}
          totalGross={detail.total_gross}
          hasPayments={detail.payments.length > 0}
          linkedCso={Boolean(detail.customer_special_order_id)}
          onSuccess={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="Archívumba helyezés"
        description={`${detail.sale_number} eltűnik a normál listából és a KPI-kból. Készlet / fizetés nem változik. Bármikor visszahozható.`}
        confirmLabel="Archívumba"
        variant="primary"
        loading={archivePending}
        onConfirm={() => {
          setArchivePending(true)
          void archiveSaleAction(detail.id).then((result) => {
            setArchivePending(false)
            if (!result.ok) {
              toast.error(result.message)
              return
            }
            toast.success(`${result.saleNumber} archiválva.`)
            setArchiveOpen(false)
            router.refresh()
          })
        }}
      />

      <ConfirmDialog
        open={unarchiveOpen}
        onOpenChange={setUnarchiveOpen}
        title="Archívumból vissza"
        description={`${detail.sale_number} újra megjelenik a normál listában.`}
        confirmLabel="Archívumból vissza"
        variant="primary"
        loading={archivePending}
        onConfirm={() => {
          setArchivePending(true)
          void unarchiveSaleAction(detail.id).then((result) => {
            setArchivePending(false)
            if (!result.ok) {
              toast.error(result.message)
              return
            }
            toast.success(`${result.saleNumber} visszakerült.`)
            setUnarchiveOpen(false)
            router.refresh()
          })
        }}
      />

    </div>
  )
}
