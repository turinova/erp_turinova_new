'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import {
  CheckCircle2,
  CreditCard,
  Factory,
  FileDown,
  FileText,
  FolderKanban,
  Handshake,
  Map as MapIcon,
  MessageSquare,
  Pencil,
  ScanSearch,
  Send,
  ShoppingCart
} from 'lucide-react'
import { toast } from 'sonner'

import { HandoverDialog } from '@/components/orders/handover-dialog'
import { QuoteReadySmsDialog } from '@/components/orders/quote-ready-sms-dialog'
import { AddPaymentDialog } from '@/components/quotes/add-payment-dialog'
import { AssignProductionDialog } from '@/components/quotes/assign-production-dialog'
import { clearGepreTorlesPendingAction } from '@/lib/quotes/cutting-plan-actions'
import { CancelQuoteDialog } from '@/components/quotes/cancel-quote-dialog'
import { CreateOrderDialog } from '@/components/quotes/create-order-dialog'
import { ReopenQuoteDialog } from '@/components/quotes/reopen-quote-dialog'
import { QuoteBarcodeDisplay } from '@/components/quotes/quote-barcode-display'
import { QuoteBillingEditDialog } from '@/components/quotes/quote-billing-edit-dialog'
import { QuoteEditPaymentDialog } from '@/components/quotes/quote-edit-payment-dialog'
import { QuoteFeesBlock } from '@/components/quotes/quote-fees-block'
import { QuoteAccessoriesBlock } from '@/components/quotes/quote-accessories-block'
import { QuoteInvoiceIssueDialog } from '@/components/quotes/quote-invoice-issue-dialog'
import { QuoteKioskInfoCard } from '@/components/quotes/quote-kiosk-info-card'
import { QuotePaymentsSection } from '@/components/quotes/quote-payments-section'
import { QuoteStatusStepper } from '@/components/quotes/quote-status-stepper'
import { AutoProformaStatusItem } from '@/components/quotes/auto-proforma-status'
import { PartnerSubmitDialog } from '@/components/quotes/partner-submit-dialog'
import { QuoteVoidPaymentDialog } from '@/components/quotes/quote-void-payment-dialog'
import { SourceInvoicesSection } from '@/components/invoicing/source-invoices-section'
import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import {
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow
} from '@/components/patterns/data-table'
import {
  DueAmountBar as SharedDueAmountBar,
  DueAmountCard as SharedDueAmountCard
} from '@/components/patterns/due-amount'
import { StatusBadge } from '@/components/patterns/status-badge'
import { staffLeftoverLabel } from '@/lib/kiosk/leftover'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  PARTNER_OPTI_PATH,
  PARTNER_ORDERS_PATH,
  PARTNER_QUOTES_PATH,
  PARTNER_SETTINGS_PATH
} from '@/lib/auth/surface'
import { usePartnerHref } from '@/lib/auth/use-partner-href'
import type { TenantCompanyRow } from '@/lib/company/queries'
import {
  materialVatPercent,
  summaryInvoiceNetByName
} from '@/lib/invoicing/quote-invoice-lines'
import { splitGross } from '@/lib/money/vat-split'
import { formatReadySmsInfoLine } from '@/lib/order-status/record-open'
import { partnerAutoProformaCopy } from '@/lib/partner/auto-proforma-rules'
import { panthelyLabel } from '@/lib/opti/panel-draft'
import { szogShapeSummaryLabel } from '@/lib/opti/szogvagas-preview'
import { buildQuotePdfFilename } from '@/lib/quotes/pdf-filename'
import {
  formatQuotePrice
} from '@/lib/opti/quote-calculations'
import { isCardPaymentMethod } from '@/lib/payment-methods/kinds'
import type { PaymentMethodOption } from '@/lib/payment-methods/queries'
import type { ProductionMachineOption } from '@/lib/production-machines/queries'
import {
  archiveQuoteAction,
  softDeleteQuote,
  unarchiveQuoteAction,
  updateQuoteComment,
  updateQuoteProjectName
} from '@/lib/quotes/actions'
import { canSoftDeleteQuote } from '@/lib/quotes/soft-delete-rules'
import {
  loadPaymentMethodsAction,
  loadProductionMachinesAction,
  loadQuoteExportTargetsAction
} from '@/lib/quotes/detail-lazy-actions'
import {
  softDeletePartnerQuote,
  submitPartnerQuote,
  updatePartnerQuoteComment,
  updatePartnerQuoteProjectName
} from '@/lib/quotes/partner-actions'
import {
  PROJECT_NAME_MAX_LENGTH
} from '@/lib/quotes/project-name'
import {
  exportFormatLabel,
  type QuoteExportTarget
} from '@/lib/quotes/export/types'
import {
  PAYMENT_STATUS_LABEL,
  paymentStatusTone,
  quoteOverpaidGross,
  quoteRemainingGross
} from '@/lib/quotes/payment-labels'
import {
  partnerQuoteStatusLabel,
  partnerQuoteStatusTone
} from '@/lib/quotes/partner-status-labels'
import {
  markQuoteReady,
  sendQuoteReadySmsStandalone
} from '@/lib/quotes/production-actions'
import {
  canCancelQuote,
  QUOTE_CANCEL_REASON_LABEL,
  type QuoteCancelReason
} from '@/lib/quotes/cancel'
import {
  canArchiveQuote,
  canReopenFinishedQuote,
  canUnarchiveQuote,
  QUOTE_REOPEN_REASON_LABEL,
  type QuoteReopenReason
} from '@/lib/quotes/reopen'
import {
  QUOTE_STATUS_LABEL,
  quoteStatusTone
} from '@/lib/quotes/status-labels'
import {
  isQuoteEditableInOpti,
  type QuoteDetail,
  type QuotePaymentRow
} from '@/lib/quotes/queries'
import { previewQuoteReadySms } from '@/lib/scanner/actions'
import type { QuoteReadySmsCandidate } from '@/lib/sms/types'
import {
  activeDocs,
  quoteInvoiceCtaLabel,
  resolveQuoteInvoiceKindOptions
} from '@/lib/invoicing/invoice-rules'
import { quoteHasBilling } from '@/lib/invoicing/quote-invoice-lines'
import type { InvoiceIssueKind, InvoiceListItem } from '@/lib/invoicing/types'
import { cn } from '@/lib/utils'

type QuoteDetailClientProps = {
  quote: QuoteDetail
  company: TenantCompanyRow | null
  canWrite: boolean
  /** Staff: aktív díjtípusok a „Díj hozzáadása” dialógushoz. Partner: []. */
  feeTypes?: import('@/lib/fee-types/queries').FeeTypeListItem[]
  /** Partner portal — ugyanaz a dokumentum layout, más műveletek */
  surface?: 'staff' | 'partner'
  /** Staff: quote_ready_sms add-on — Kész dialógus */
  hasSmsAddon?: boolean
  /** Staff: meglévő bizonylatok */
  invoices?: InvoiceListItem[]
  hasAgentKey?: boolean
  /** Staff: utolsó sikeres gépre kiküldés (szabásterv). */
  gepreKuldve?: import('@/lib/quotes/cutting-plan-types').QuoteGepreKuldveInfo | null
  /** Staff: régi gép fájljai nem törölhetők. */
  gepreTorlesPending?: import('@/lib/quotes/cutting-plan-types').QuoteGepreTorlesPending | null
}

function toastAfterReady(
  orderNumber: string,
  sms: { status: string; error?: string } | null | undefined
) {
  if (!sms) {
    toast.success(`${orderNumber} készre állítva.`)
    return
  }
  if (sms.status === 'sent') {
    toast.success(`${orderNumber} készre állítva + SMS elküldve.`)
    return
  }
  if (sms.status === 'failed') {
    toast.warning(
      `${orderNumber} készre állítva, SMS sikertelen${sms.error ? `: ${sms.error}` : '.'}`
    )
    return
  }
  toast.success(`${orderNumber} készre állítva.`)
}

function InfoCard({
  title,
  children,
  className
}: {
  title: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'rounded-md border border-border bg-subtle/50 p-3',
        className
      )}
    >
      <h3 className="mb-1.5 text-body font-semibold text-ink">{title}</h3>
      <div className="text-body leading-relaxed text-ink-secondary">
        {children}
      </div>
    </div>
  )
}

export function QuoteDetailClient({
  quote,
  company,
  canWrite,
  feeTypes = [],
  surface = 'staff',
  hasSmsAddon = false,
  invoices = [],
  hasAgentKey = false,
  gepreKuldve = null,
  gepreTorlesPending = null
}: QuoteDetailClientProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const partnerHref = usePartnerHref()
  const isPartner = surface === 'partner'
  const [torlesPending, setTorlesPending] = useState(gepreTorlesPending)
  const [torlesDismissBusy, setTorlesDismissBusy] = useState(false)

  useEffect(() => {
    setTorlesPending(gepreTorlesPending)
  }, [gepreTorlesPending])
  const isPartnerDraft =
    isPartner && quote.source === 'portal' && quote.portal_submitted_at == null
  const isPartnerSubmitted =
    isPartner && quote.source === 'portal' && quote.portal_submitted_at != null

  useEffect(() => {
    if (!isPartnerDraft) return
    if (searchParams.get('submit') !== '1') return
    setSubmitOpen(true)
  }, [isPartnerDraft, searchParams])
  const listHref = isPartner
    ? partnerHref(
        isPartnerSubmitted ? PARTNER_ORDERS_PATH : PARTNER_QUOTES_PATH
      )
    : '/ajanlatok'
  const optiHref = isPartner
    ? `${partnerHref(PARTNER_OPTI_PATH)}?quote_id=${quote.id}`
    : `/opti?quote_id=${quote.id}`

  const [commentOpen, setCommentOpen] = useState(false)
  const [commentDraft, setCommentDraft] = useState(quote.comment ?? '')
  const [projectOpen, setProjectOpen] = useState(false)
  const [projectDraft, setProjectDraft] = useState(quote.project_name ?? '')
  const [pending, startTransition] = useTransition()
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false)
  const [isExportingExcel, setIsExportingExcel] = useState(false)
  const [excelPickerOpen, setExcelPickerOpen] = useState(false)
  const [orderDialogOpen, setOrderDialogOpen] = useState(false)
  const [addPaymentOpen, setAddPaymentOpen] = useState(false)
  const [editPayment, setEditPayment] = useState<QuotePaymentRow | null>(null)
  const [voidPayment, setVoidPayment] = useState<QuotePaymentRow | null>(null)
  const [productionDialogOpen, setProductionDialogOpen] = useState(false)
  const [handoverOpen, setHandoverOpen] = useState(false)
  const [smsDialogOpen, setSmsDialogOpen] = useState(false)
  const [smsDialogMode, setSmsDialogMode] = useState<'mark-ready' | 'sms-only'>(
    'mark-ready'
  )
  const [smsCandidates, setSmsCandidates] = useState<QuoteReadySmsCandidate[]>(
    []
  )
  const [smsPreviewLoading, setSmsPreviewLoading] = useState(false)
  const [billingOpen, setBillingOpen] = useState(false)
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [invoicePreferredKind, setInvoicePreferredKind] =
    useState<InvoiceIssueKind | null>(null)
  const [selectedEquipmentId, setSelectedEquipmentId] = useState('')
  const [submitOpen, setSubmitOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [unarchiveOpen, setUnarchiveOpen] = useState(false)
  const [archivePending, setArchivePending] = useState(false)

  const [exportTargets, setExportTargets] = useState<QuoteExportTarget[]>([])
  const [exportTargetsLoaded, setExportTargetsLoaded] = useState(false)
  const [exportTargetsLoading, setExportTargetsLoading] = useState(false)
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodOption[]>(
    []
  )
  const [productionMachines, setProductionMachines] = useState<
    ProductionMachineOption[]
  >([])
  const [dialogOptionsLoading, setDialogOptionsLoading] = useState(false)

  const aliveExportTargets = exportTargets.filter((t) => !t.isDeleted)
  const orphanExportTargets = exportTargets.filter((t) => t.isDeleted)
  const orphanPanelCount = orphanExportTargets.reduce(
    (sum, t) => sum + t.panelCount,
    0
  )

  async function ensureExportTargets(): Promise<QuoteExportTarget[] | null> {
    if (exportTargetsLoaded) return exportTargets
    setExportTargetsLoading(true)
    try {
      const result = await loadQuoteExportTargetsAction(quote.id)
      if (!result.ok) {
        toast.error(result.message)
        return null
      }
      setExportTargets(result.targets)
      setExportTargetsLoaded(true)
      return result.targets
    } finally {
      setExportTargetsLoading(false)
    }
  }

  async function ensurePaymentMethods(): Promise<PaymentMethodOption[] | null> {
    if (paymentMethods.length > 0) return paymentMethods
    setDialogOptionsLoading(true)
    try {
      const result = await loadPaymentMethodsAction()
      if (!result.ok) {
        toast.error(result.message)
        return null
      }
      setPaymentMethods(result.methods)
      return result.methods
    } finally {
      setDialogOptionsLoading(false)
    }
  }

  async function ensureProductionMachines(): Promise<
    ProductionMachineOption[] | null
  > {
    if (productionMachines.length > 0) return productionMachines
    setDialogOptionsLoading(true)
    try {
      const result = await loadProductionMachinesAction()
      if (!result.ok) {
        toast.error(result.message)
        return null
      }
      setProductionMachines(result.machines)
      return result.machines
    } finally {
      setDialogOptionsLoading(false)
    }
  }

  const canEditInOpti = isPartner
    ? isPartnerDraft
    : canWrite && isQuoteEditableInOpti(quote.status)

  const canEditComment = isPartner ? isPartnerDraft : canWrite
  const canEditProjectName = canEditComment
  const canEditFees =
    !isPartner &&
    canWrite &&
    (quote.status === 'draft' || quote.status === 'ordered')
  const amountDue = quote.final_total_gross
  const remainingGross = quoteRemainingGross(amountDue, quote.total_paid)
  const overpaidGross = quoteOverpaidGross(amountDue, quote.total_paid)
  const hasRecordedPayments = quote.total_paid > 0

  const { hasFinal: hasFinalInvoice, hasProforma, hasAdvance } = useMemo(
    () => activeDocs(invoices),
    [invoices]
  )
  const hasActiveProformaOrAdvance = hasProforma || hasAdvance
  const cancelGate = useMemo(
    () =>
      canCancelQuote({
        status: quote.status,
        orderNumber: quote.order_number,
        hasActiveFinalInvoice: hasFinalInvoice
      }),
    [quote.status, quote.order_number, hasFinalInvoice]
  )
  const reopenGate = useMemo(
    () =>
      canReopenFinishedQuote({
        status: quote.status,
        orderNumber: quote.order_number,
        archivedAt: quote.archived_at,
        hasActiveFinalInvoice: hasFinalInvoice
      }),
    [
      quote.status,
      quote.order_number,
      quote.archived_at,
      hasFinalInvoice
    ]
  )
  const archiveGate = useMemo(
    () =>
      canArchiveQuote({
        status: quote.status,
        orderNumber: quote.order_number,
        archivedAt: quote.archived_at,
        source: quote.source,
        portalSubmittedAt: quote.portal_submitted_at
      }),
    [
      quote.status,
      quote.order_number,
      quote.archived_at,
      quote.source,
      quote.portal_submitted_at
    ]
  )
  const unarchiveGate = useMemo(
    () =>
      canUnarchiveQuote({
        archivedAt: quote.archived_at
      }),
    [quote.archived_at]
  )
  const showCancelOrderSection =
    !isPartner &&
    canWrite &&
    Boolean(quote.order_number) &&
    (quote.status === 'ordered' ||
      quote.status === 'in_production' ||
      quote.status === 'ready')
  const canCancelOrder = showCancelOrderSection && cancelGate.ok
  const showFinishedOpsSection =
    !isPartner &&
    canWrite &&
    Boolean(quote.order_number) &&
    (quote.status === 'finished' ||
      quote.status === 'cancelled' ||
      Boolean(quote.archived_at))
  const canReopenOrder =
    showFinishedOpsSection &&
    quote.status === 'finished' &&
    reopenGate.ok
  const canArchiveOrder = showFinishedOpsSection && archiveGate.ok
  const canUnarchiveOrder = showFinishedOpsSection && unarchiveGate.ok
  /** Beküldött portal ajánlat — még nincs megrendelésszám. */
  const canArchivePortalSubmitted =
    !isPartner && canWrite && !quote.order_number && archiveGate.ok
  const canUnarchivePortalSubmitted =
    !isPartner && canWrite && !quote.order_number && unarchiveGate.ok
  const archiveDisplayNumber =
    quote.order_number?.trim() || quote.quote_number

  const hasOrderNumber = Boolean(quote.order_number)
  const invoiceKindOpts = useMemo(
    () => ({ hasOrderNumber }),
    [hasOrderNumber]
  )
  const invoiceKindOptions = useMemo(
    () =>
      resolveQuoteInvoiceKindOptions(
        quote.payment_status,
        invoices,
        invoiceKindOpts
      ),
    [quote.payment_status, invoices, invoiceKindOpts]
  )
  const invoiceCta = useMemo(
    () => ({
      label: quoteInvoiceCtaLabel(
        quote.payment_status,
        invoices,
        invoiceKindOpts
      ),
      preferredKind: invoiceKindOptions.defaultKind as InvoiceIssueKind,
      canIssue: invoiceKindOptions.options.length > 0
    }),
    [quote.payment_status, invoices, invoiceKindOptions, invoiceKindOpts]
  )

  const canAddPayment =
    !isPartner &&
    canWrite &&
    Boolean(quote.order_number) &&
    quote.status !== 'draft' &&
    quote.status !== 'cancelled' &&
    quote.payment_status !== 'paid' &&
    !hasFinalInvoice

  const canAssignProduction =
    !isPartner &&
    canWrite &&
    Boolean(quote.order_number) &&
    (quote.status === 'ordered' || quote.status === 'in_production')

  const canMarkReady =
    !isPartner && canWrite && quote.status === 'in_production'

  const canHandover =
    !isPartner &&
    canWrite &&
    quote.status === 'ready' &&
    Boolean(quote.order_number)

  /** Kész/lezárt + SMS add-on → secondary gomb (első / újraküldés). Nincs nested ⋯. */
  const canManageReadySms =
    !isPartner &&
    canWrite &&
    hasSmsAddon &&
    Boolean(quote.order_number) &&
    (quote.status === 'ready' || quote.status === 'finished')
  const smsAlreadySent = Boolean(quote.ready_notification_sent_at)
  const showReadySmsAction = canManageReadySms

  const hasInvoiceBilling = quoteHasBilling(quote)
  /** Díjbekérő ajánlaton is; előleg/számla csak megrendelésen (kind options). */
  const canManageInvoicing =
    !isPartner && canWrite && quote.status !== 'cancelled'
  const canEditBilling = canManageInvoicing && !hasFinalInvoice
  const canIssueInvoice =
    canManageInvoicing &&
    hasInvoiceBilling &&
    Boolean(hasAgentKey) &&
    invoiceCta.canIssue
  /** Partner beküldés / díjbekérő ajánlaton: order nélkül is látszik. */
  const showInvoicesSection =
    !isPartner &&
    (hasOrderNumber ||
      invoices.length > 0 ||
      Boolean(quote.portal_submitted_at) ||
      canIssueInvoice ||
      canManageInvoicing)
  const showFinanceJump =
    !isPartner &&
    (canAddPayment ||
      hasRecordedPayments ||
      canManageInvoicing ||
      quote.payments.length > 0 ||
      quote.payment_events.length > 0)
  const staffCanSoftDelete =
    !isPartner &&
    canWrite &&
    canSoftDeleteQuote({
      status: quote.status,
      orderNumber: quote.order_number,
      portalSubmittedAt: quote.portal_submitted_at,
      hasActiveInvoice: hasProforma || hasAdvance || hasFinalInvoice,
      hasPayments:
        quote.payments.length > 0 || quote.payment_events.length > 0
    })
  const partnerCanPayCard =
    isPartnerSubmitted &&
    quote.payment_status !== 'paid' &&
    remainingGross > 0 &&
    isCardPaymentMethod({
      kind: null,
      name: quote.preferred_payment_method_name
    })

  /** Egy primary / képernyő — státusz szerinti fő következő lépés. */
  const primaryAction:
    | 'order'
    | 'production'
    | 'ready'
    | 'handover'
    | 'opti'
    | 'submit'
    | 'pay'
    | 'pdf'
    | null = isPartner
    ? isPartnerDraft
      ? 'submit'
      : partnerCanPayCard
        ? 'pay'
        : 'pdf'
    : canWrite && quote.status === 'draft'
      ? 'order'
      : canWrite && quote.status === 'ordered'
        ? 'production'
        : canMarkReady
          ? 'ready'
          : canHandover
            ? 'handover'
            : canEditInOpti
              ? 'opti'
              : quote.status === 'finished'
                ? 'pdf'
                : null

  const projectTitle = quote.project_name?.trim() || null
  const staffDocTitle = quote.order_number
    ? `Megrendelés: ${quote.order_number}`
    : `Árajánlat: ${quote.quote_number}`
  const partnerDocTitle = isPartnerDraft
    ? `Ajánlatom: ${quote.quote_number}`
    : `Rendelésem: ${quote.order_number ?? quote.quote_number}`
  const docTitle = isPartner ? partnerDocTitle : staffDocTitle
  const docMetaParts = [
    !isPartner && quote.order_number
      ? `Megrendelés ${quote.order_number}`
      : null,
    !isPartner
      ? quote.order_number
        ? `Árajánlat ${quote.quote_number}`
        : null
      : isPartnerDraft
        ? `Ajánlat ${quote.quote_number}`
        : quote.order_number
          ? `Rendelés ${quote.order_number}`
          : `Ajánlat ${quote.quote_number}`
  ].filter(Boolean) as string[]

  const statusLabel = isPartner
    ? isPartnerDraft
      ? 'Piszkozat'
      : partnerQuoteStatusLabel(quote.status)
    : (QUOTE_STATUS_LABEL[quote.status] ?? quote.status)
  const statusTone = isPartner
    ? isPartnerDraft
      ? 'neutral'
      : partnerQuoteStatusTone(quote.status)
    : quoteStatusTone(quote.status)
  const showPartnerPayment = isPartnerSubmitted
  const showStaffPayment = !isPartner && quote.status !== 'draft'
  const partnerProformaCopy = isPartner
    ? partnerAutoProformaCopy(
        quote.auto_proforma_status,
        quote.auto_proforma_note
      )
    : null

  const hasBilling =
    Boolean(quote.customer.billing_name) ||
    Boolean(quote.customer.billing_city) ||
    Boolean(quote.customer.billing_street) ||
    Boolean(quote.customer.billing_tax_number)

  async function downloadExcel(
    equipmentId: string,
    targetsOverride?: QuoteExportTarget[]
  ) {
    const pool = targetsOverride ?? exportTargets
    const alive = pool.filter((t) => !t.isDeleted)
    const orphans = pool.filter((t) => t.isDeleted)
    const orphanCount = orphans.reduce((sum, t) => sum + t.panelCount, 0)
    const target = alive.find((t) => t.equipmentId === equipmentId)
    if (!target) {
      toast.error(
        orphanCount > 0
          ? 'A panelek törölt berendezéshez kötöttek — kösd át az anyagot élő gépre.'
          : 'Válassz berendezést az exporthoz.'
      )
      return
    }
    if (target.missingMachineCodeCount > 0) {
      toast.message('Hiányzó gépkód', {
        description: `${target.missingMachineCodeCount} panelnél nincs anyag gépkód — ellenőrizd a törzsadatot.`
      })
    }

    setIsExportingExcel(true)
    try {
      const response = await fetch(
        `/api/ajanlatok/${quote.id}/export-excel?equipment_id=${encodeURIComponent(equipmentId)}`
      )
      if (!response.ok) {
        const errorData = (await response.json().catch(() => ({
          error: 'Ismeretlen hiba'
        }))) as { error?: string }
        throw new Error(errorData.error || 'Excel generálás sikertelen')
      }

      const blob = await response.blob()
      const contentDisposition = response.headers.get('Content-Disposition')
      const filenameMatch = contentDisposition?.match(/filename="(.+)"/)
      const filename =
        filenameMatch?.[1] ?? `quote_${quote.quote_number}.xlsx`

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)

      toast.success(`Excel letöltve: ${filename}`)
      setExcelPickerOpen(false)
    } catch (error) {
      console.error('Error exporting Excel:', error)
      toast.error(
        'Hiba az Excel export során: ' +
          (error instanceof Error ? error.message : 'Ismeretlen hiba')
      )
    } finally {
      setIsExportingExcel(false)
    }
  }

  async function handleExcelClick() {
    const targets = await ensureExportTargets()
    if (!targets) return
    const alive = targets.filter((t) => !t.isDeleted)
    if (alive.length === 0) {
      toast.error('Nincs exportálható panel (vagy a berendezés törölve).')
      return
    }
    if (alive.length === 1) {
      void downloadExcel(alive[0].equipmentId, targets)
      return
    }
    setSelectedEquipmentId(alive[0]?.equipmentId ?? '')
    setExcelPickerOpen(true)
  }

  async function openOrderDialog() {
    const methods = await ensurePaymentMethods()
    if (!methods) return
    setOrderDialogOpen(true)
  }

  async function openPaymentDialog() {
    const methods = await ensurePaymentMethods()
    if (!methods) return
    setAddPaymentOpen(true)
  }

  /** Turinova: szabástérkép egygombos pipeline. */
  function openTurinovaGyartasba() {
    router.push(`/ajanlatok/${quote.id}/szabas-terkep?gyartasba=1`)
  }

  /** Korpusz / átütemezés: klasszikus dialógus. */
  async function openProductionDialog() {
    const machines = await ensureProductionMachines()
    if (!machines) return
    setProductionDialogOpen(true)
  }

  async function openHandoverDialog() {
    const methods = await ensurePaymentMethods()
    if (!methods) return
    setHandoverOpen(true)
  }

  function runMarkReady(sendSms?: boolean) {
    startTransition(async () => {
      const result = await markQuoteReady(
        quote.id,
        sendSms === undefined ? undefined : { sendSms }
      )
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toastAfterReady(
        quote.order_number ?? quote.quote_number,
        result.sms
      )
      setSmsDialogOpen(false)
      router.refresh()
    })
  }

  function handleMarkReady() {
    if (!hasSmsAddon) {
      runMarkReady()
      return
    }
    startTransition(async () => {
      setSmsPreviewLoading(true)
      const preview = await previewQuoteReadySms([quote.id])
      setSmsPreviewLoading(false)
      if (!preview.ok) {
        toast.error(preview.message)
        return
      }
      if (!preview.hasAddon) {
        runMarkReady()
        return
      }
      setSmsDialogMode('mark-ready')
      setSmsCandidates(preview.candidates)
      setSmsDialogOpen(true)
    })
  }

  function openReadySmsDialog(force: boolean) {
    setSmsPreviewLoading(true)
    setSmsDialogMode('sms-only')
    setSmsDialogOpen(true)
    startTransition(async () => {
      const preview = await previewQuoteReadySms([quote.id], { force })
      setSmsPreviewLoading(false)
      if (!preview.ok) {
        toast.error(preview.message)
        setSmsDialogOpen(false)
        return
      }
      if (!preview.hasAddon) {
        toast.error('Nincs SMS add-on.')
        setSmsDialogOpen(false)
        return
      }
      setSmsCandidates(preview.candidates)
    })
  }

  function confirmStandaloneSms(smsQuoteIds: string[]) {
    if (!smsQuoteIds.includes(quote.id)) {
      setSmsDialogOpen(false)
      return
    }
    startTransition(async () => {
      const result = await sendQuoteReadySmsStandalone({
        quoteId: quote.id,
        force: smsAlreadySent
      })
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(
        smsAlreadySent ? 'SMS újraküldve.' : 'SMS elküldve.'
      )
      setSmsDialogOpen(false)
      router.refresh()
    })
  }

  function handleSaveComment() {
    startTransition(async () => {
      const result = isPartner
        ? await updatePartnerQuoteComment(quote.id, commentDraft)
        : await updateQuoteComment(quote.id, commentDraft)
      if (!result?.ok) {
        toast.error(result?.message ?? 'Nem sikerült menteni a megjegyzést.')
        return
      }
      toast.success('Megjegyzés mentve.')
      setCommentOpen(false)
      router.refresh()
    })
  }

  function handleSaveProjectName() {
    startTransition(async () => {
      const result = isPartner
        ? await updatePartnerQuoteProjectName(quote.id, projectDraft)
        : await updateQuoteProjectName(quote.id, projectDraft)
      if (!result?.ok) {
        toast.error(result?.message ?? 'Nem sikerült menteni a projekt nevét.')
        return
      }
      toast.success('Projekt neve mentve.')
      setProjectOpen(false)
      router.refresh()
    })
  }

  function handlePartnerSubmit(paymentMethodId: string) {
    startTransition(async () => {
      const result = await submitPartnerQuote({
        quoteId: quote.id,
        paymentMethodId
      })
      if (!result?.ok) {
        if (result?.code === 'price_changed') {
          setSubmitOpen(false)
          toast.error(result.message, {
            duration: 15000,
            action: {
              label: 'Ajánlat megnyitása',
              onClick: () => router.push(optiHref)
            }
          })
          return
        }
        if (result?.code === 'billing_incomplete') {
          setSubmitOpen(false)
          toast.error(result.message, {
            duration: 15000,
            action: {
              label: 'Beállítások',
              onClick: () =>
                router.push(
                  `${partnerHref(PARTNER_SETTINGS_PATH)}?return=${encodeURIComponent(
                    `${partnerHref(PARTNER_QUOTES_PATH)}/${quote.id}?submit=1`
                  )}#szamlazas`
                )
            }
          })
          return
        }
        toast.error(result?.message ?? 'Nem sikerült beküldeni.')
        return
      }
      toast.success(
        result.payWithCard
          ? `Beküldve: ${result.quoteNumber}. Most jöhet a kártyás fizetés.`
          : result.autoProforma
            ? `Beküldve: ${result.quoteNumber}. A díjbekérőt e-mailben küldjük.`
            : `Beküldve: ${result.quoteNumber}`
      )
      setSubmitOpen(false)
      if (result.payWithCard) {
        router.push(
          `${partnerHref(PARTNER_ORDERS_PATH)}/${quote.id}/fizetes`
        )
      } else {
        router.push(`${partnerHref(PARTNER_ORDERS_PATH)}/${quote.id}`)
      }
      router.refresh()
    })
  }

  function handlePartnerDelete() {
    startTransition(async () => {
      const result = await softDeletePartnerQuote(quote.id)
      if (!result?.ok) {
        toast.error(result?.message ?? 'Nem sikerült törölni.')
        return
      }
      toast.success('Ajánlat törölve.')
      setDeleteOpen(false)
      router.push(partnerHref(PARTNER_QUOTES_PATH))
      router.refresh()
    })
  }

  function handleStaffDelete() {
    startTransition(async () => {
      const result = await softDeleteQuote(quote.id)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(`„${quote.quote_number}” törölve.`)
      setDeleteOpen(false)
      router.push('/ajanlatok')
      router.refresh()
    })
  }

  async function handleGeneratePdf() {
    setIsGeneratingPdf(true)
    try {
      const response = await fetch(`/api/ajanlatok/${quote.id}/pdf`)
      if (!response.ok) {
        const errorData = (await response.json().catch(() => ({
          error: 'Ismeretlen hiba'
        }))) as { error?: string }
        throw new Error(errorData.error || 'Hiba történt a PDF generálása során')
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      const cd = response.headers.get('Content-Disposition')
      const fromHeader = cd?.match(/filename="([^"]+)"/)?.[1]
      link.download =
        fromHeader ||
        buildQuotePdfFilename({
          projectName: quote.project_name,
          customerName:
            quote.customer.billing_name || quote.customer.name,
          quoteNumber: quote.quote_number,
          orderNumber: quote.order_number,
          createdAt: quote.created_at
        })
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(url)

      toast.success('PDF sikeresen generálva és letöltve')
    } catch (error) {
      console.error('Error generating PDF:', error)
      toast.error(
        'Hiba történt a PDF generálása során: ' +
          (error instanceof Error ? error.message : 'Ismeretlen hiba')
      )
    } finally {
      setIsGeneratingPdf(false)
    }
  }

  return (
    <div className="space-y-4 pb-20 lg:pb-0">
      <div className="space-y-2">
        <div className="space-y-1">
          <Link
            href={listHref}
            className="inline-block text-body text-ink-secondary underline-offset-2 hover:text-ink hover:underline"
          >
            ← Lista
          </Link>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1
              className="min-w-0 break-words text-h1 font-semibold text-ink"
              title={projectTitle ?? docTitle}
            >
              {projectTitle ?? docTitle}
            </h1>
            <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
            {showPartnerPayment || showStaffPayment ? (
              <StatusBadge tone={paymentStatusTone(quote.payment_status)}>
                {PAYMENT_STATUS_LABEL[quote.payment_status]}
              </StatusBadge>
            ) : null}
            {!isPartner &&
            quote.source === 'portal' &&
            quote.portal_submitted_at ? (
              <StatusBadge tone="warning">Online</StatusBadge>
            ) : null}
            {!isPartner && quote.source === 'kiosk' ? (
              <StatusBadge tone="info">Kiosk</StatusBadge>
            ) : null}
          </div>
          {projectTitle ? (
            <p className="text-body text-ink">
              {docMetaParts.length > 0
                ? docMetaParts.join(' · ')
                : docTitle}
            </p>
          ) : !isPartner && quote.order_number ? (
            <p className="text-body text-ink">
              Árajánlat {quote.quote_number}
            </p>
          ) : null}
        </div>
        {!isPartner ? (
          <QuoteStatusStepper status={quote.status} />
        ) : null}
        {!isPartner && quote.kiosk ? (
          <QuoteKioskInfoCard
            kiosk={quote.kiosk}
            customerId={quote.customer.id}
            customerName={quote.customer.name}
          />
        ) : null}
        {quote.archived_at ? (
          <div
            className="max-w-xl rounded-md border border-border bg-subtle px-3 py-2 text-body text-ink-secondary"
            role="status"
          >
            <p className="font-medium text-ink">
              {isPartner ? 'A cég archívumba tette' : 'Archívumban'}
              {` · ${new Date(quote.archived_at).toLocaleString('hu-HU')}`}
              {!isPartner && quote.archived_by_label
                ? ` · ${quote.archived_by_label}`
                : ''}
            </p>
            {isPartner ? (
              <p className="mt-0.5 text-hint text-ink-secondary">
                Az ajánlat továbbra is elérhető a zárt / összes listában.
                {quote.auto_proforma_status === 'issued'
                  ? ' Ha kaptál díjbekérőt, az érvényben marad, amíg a cég másképp nem jelez.'
                  : ''}
              </p>
            ) : hasActiveProformaOrAdvance ? (
              <p className="mt-0.5 text-hint text-warning-ink">
                Van aktív díjbekérő / előleg — az archívum nem sztornózza. Ha kell,
                sztornózd kézzel.
              </p>
            ) : null}
          </div>
        ) : null}
        {!isPartner && quote.status === 'cancelled' ? (
          <div
            className="max-w-xl rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-body text-danger-ink"
            role="status"
          >
            <p className="font-medium">
              Lemondva
              {quote.cancelled_at
                ? ` · ${new Date(quote.cancelled_at).toLocaleString('hu-HU')}`
                : ''}
              {quote.cancelled_by_label
                ? ` · ${quote.cancelled_by_label}`
                : ''}
            </p>
            {quote.cancel_reason ? (
              <p className="mt-0.5">
                Ok:{' '}
                {QUOTE_CANCEL_REASON_LABEL[
                  quote.cancel_reason as QuoteCancelReason
                ] ?? quote.cancel_reason}
                {quote.cancel_note ? ` — ${quote.cancel_note}` : ''}
              </p>
            ) : null}
          </div>
        ) : null}
        {!isPartner &&
        quote.status === 'ready' &&
        quote.reopened_at ? (
          <div
            className="max-w-xl rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-body text-warning-ink"
            role="status"
          >
            <p className="font-medium">
              Újranyitva
              {` · ${new Date(quote.reopened_at).toLocaleString('hu-HU')}`}
              {quote.reopened_by_label
                ? ` · ${quote.reopened_by_label}`
                : ''}
            </p>
            {quote.reopen_reason ? (
              <p className="mt-0.5">
                Ok:{' '}
                {QUOTE_REOPEN_REASON_LABEL[
                  quote.reopen_reason as QuoteReopenReason
                ] ?? quote.reopen_reason}
                {quote.reopen_note ? ` — ${quote.reopen_note}` : ''}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: document */}
        <div className="space-y-3 lg:col-span-9">
          {exportTargetsLoaded && orphanPanelCount > 0 && !isPartner ? (
            <p
              className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-body text-warning-ink"
              role="status"
            >
              {orphanPanelCount} panel törölt berendezéshez kötött. Nyisd meg a
              táblás anyagot, válassz élő gépet (pl. Korpus), majd mentsd —
              utána az Excel export újra elérhető.
            </p>
          ) : null}
          <section className="space-y-3 rounded-lg border border-border bg-surface p-3 sm:p-4">
            <div
              className={
                !isPartner && quote.barcode
                  ? 'grid gap-3 sm:grid-cols-[1fr_auto] sm:items-stretch'
                  : undefined
              }
            >
              <InfoCard title="Cégadatok">
                {company ? (
                  <>
                    <p className="font-medium text-ink">{company.name}</p>
                    <p>
                      {[company.postal_code, company.city]
                        .filter(Boolean)
                        .join(' ')}
                      {company.address ? `, ${company.address}` : ''}
                    </p>
                    {company.tax_number ? (
                      <p>Adószám: {company.tax_number}</p>
                    ) : null}
                    {company.company_registration_number ? (
                      <p>
                        Cégjegyzékszám: {company.company_registration_number}
                      </p>
                    ) : null}
                    {company.email ? <p>E-mail: {company.email}</p> : null}
                    {company.phone_number ? (
                      <p>Tel: {company.phone_number}</p>
                    ) : null}
                  </>
                ) : (
                  <p>
                    {isPartner
                      ? 'A kapcsolt cégnek nincs megadott cégadata.'
                      : 'Nincs cégadat. Állítsd be: Beállítások → Cégadatok.'}
                  </p>
                )}
              </InfoCard>
              {!isPartner && quote.barcode ? (
                <QuoteBarcodeDisplay barcode={quote.barcode} />
              ) : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <InfoCard title="Ügyfél adatok">
                {quote.customer.id ? (
                  <Link
                    href={`/ugyfelek/${quote.customer.id}`}
                    className="font-medium text-ink no-underline hover:underline"
                  >
                    {quote.customer.name}
                  </Link>
                ) : (
                  <p className="font-medium text-ink">{quote.customer.name}</p>
                )}
                {quote.customer.email ? <p>{quote.customer.email}</p> : null}
                {quote.customer.mobile ? <p>{quote.customer.mobile}</p> : null}
              </InfoCard>

              <InfoCard title="Számlázási adatok">
                {hasBilling ? (
                  <>
                    {quote.customer.billing_name ? (
                      <p className="font-medium text-ink">
                        {quote.customer.billing_name}
                      </p>
                    ) : null}
                    <p>
                      {[
                        quote.customer.billing_postal_code,
                        quote.customer.billing_city
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                    <p>
                      {[
                        quote.customer.billing_street,
                        quote.customer.billing_house_number
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </p>
                    {quote.customer.billing_country ? (
                      <p>{quote.customer.billing_country}</p>
                    ) : null}
                    {quote.customer.billing_tax_number ? (
                      <p>Adószám: {quote.customer.billing_tax_number}</p>
                    ) : null}
                    {quote.customer.billing_company_reg_number ? (
                      <p>
                        Cégjegyzékszám:{' '}
                        {quote.customer.billing_company_reg_number}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p>Nincs számlázási adat megadva.</p>
                )}
                {canEditBilling ? (
                  <div className="pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setBillingOpen(true)}
                    >
                      <Pencil className="size-3.5" aria-hidden />
                      {hasInvoiceBilling ? 'Szerkesztés' : 'Kitöltés'}
                    </Button>
                  </div>
                ) : !isPartner && hasFinalInvoice ? (
                  <p className="pt-1 text-hint text-ink-muted">
                    Aktív számla mellett nem módosítható.
                  </p>
                ) : null}
              </InfoCard>
            </div>

            <div className="border-t border-border pt-3">
              <h2 className="mb-3 text-center text-h3 font-semibold text-ink">
                Árajánlat összesítése
              </h2>

              {/* 1) Anyagok — main struktúra */}
              <div className="mb-3 overflow-hidden rounded-md border border-border bg-subtle/40">
                <DataTable className="rounded-none border-0">
                  <DataTableHead>
                    <DataTableRow>
                      <DataTableHeaderCell>Anyag</DataTableHeaderCell>
                      <DataTableHeaderCell className="text-center">
                        Hull. szorzó
                      </DataTableHeaderCell>
                      <DataTableHeaderCell className="text-right">
                        Mennyiség
                      </DataTableHeaderCell>
                      <DataTableHeaderCell className="text-right">
                        Nettó ár
                      </DataTableHeaderCell>
                      <DataTableHeaderCell className="text-right">
                        Bruttó ár
                      </DataTableHeaderCell>
                    </DataTableRow>
                  </DataTableHead>
                  <DataTableBody>
                    {quote.material_lines.length === 0 ? (
                      <DataTableRow>
                        <DataTableCell
                          colSpan={5}
                          className="text-center text-ink-secondary"
                        >
                          Nincs árazási adat.
                        </DataTableCell>
                      </DataTableRow>
                    ) : (
                      quote.material_lines.map((line) => {
                        const boardsUsed = line.boards_charged || 0
                        const chargedSqm = line.charged_sqm || 0
                        const wasteMulti = line.waste_multi || 1
                        const displaySqm = chargedSqm / wasteMulti
                        const leftoverLabel = staffLeftoverLabel(
                          line.pricing_method,
                          boardsUsed
                        )
                        // Forrásigazság: DB snapshot Ft — ne unit×qty újraszámolás
                        // (Számlázz / PDF / összesítő ugyanazt a sort követi).

                        return (
                          <DataTableRow key={line.id}>
                            <DataTableCell className="text-ink">
                              <div className="flex flex-wrap items-center gap-2">
                                <span>{line.material_name}</span>
                                {leftoverLabel ? (
                                  <StatusBadge tone="success" variant="soft">
                                    {leftoverLabel}
                                  </StatusBadge>
                                ) : null}
                              </div>
                            </DataTableCell>
                            <DataTableCell className="text-center">
                              <span className="inline-flex rounded border border-border bg-surface px-1.5 py-0.5 text-hint font-medium tabular-nums text-ink">
                                {wasteMulti.toFixed(2)}x
                              </span>
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {displaySqm.toFixed(2)} m² / {boardsUsed} db
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                splitGross(
                                  line.material_gross,
                                  materialVatPercent(line)
                                ).net,
                                quote.currency
                              )}
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                Math.round(line.material_gross),
                                quote.currency
                              )}
                            </DataTableCell>
                          </DataTableRow>
                        )
                      })
                    )}
                  </DataTableBody>
                </DataTable>
              </div>

              {/* 2) Szolgáltatások — szabás + élzárás + megmunkálás */}
              <div className="mb-3 overflow-hidden rounded-md border border-border bg-subtle/40">
                <DataTable className="rounded-none border-0">
                  <DataTableHead>
                    <DataTableRow>
                      <DataTableHeaderCell>Szolgáltatás</DataTableHeaderCell>
                      <DataTableHeaderCell className="text-right">
                        Mennyiség
                      </DataTableHeaderCell>
                      <DataTableHeaderCell className="text-right">
                        Nettó ár
                      </DataTableHeaderCell>
                      <DataTableHeaderCell className="text-right">
                        Bruttó ár
                      </DataTableHeaderCell>
                    </DataTableRow>
                  </DataTableHead>
                  <DataTableBody>
                    {(() => {
                      const invoiceNet = summaryInvoiceNetByName(quote)
                      const totalCuttingGross = quote.material_lines.reduce(
                        (s, l) => s + l.cutting_gross,
                        0
                      )
                      const totalCuttingNet = quote.material_lines.reduce(
                        (s, l) => s + l.cutting_net,
                        0
                      )
                      const totalCuttingLength = quote.material_lines.reduce(
                        (s, l) => s + l.cutting_length_m,
                        0
                      )
                      let totalEdgeLength = 0
                      let totalEdgeNet = 0
                      let totalEdgeGross = 0
                      for (const line of quote.material_lines) {
                        if (line.edge_gross > 0) {
                          totalEdgeGross += line.edge_gross
                          totalEdgeNet += line.edge_net
                          totalEdgeLength += line.edge_length_m
                        }
                      }

                      const serviceAgg = new Map<
                        string,
                        {
                          label: string
                          quantity: number
                          unit: string
                          net: number
                          gross: number
                        }
                      >()
                      for (const line of quote.material_lines) {
                        for (const svc of line.services ?? []) {
                          const key = svc.service_type
                          const label =
                            svc.service_type === 'duplungolas'
                              ? 'Duplungolás'
                              : svc.service_type === 'szogvagas'
                                ? 'Szögvágás'
                                : 'Pánthelyfúrás'
                          const existing = serviceAgg.get(key)
                          if (existing) {
                            existing.quantity += svc.quantity
                            existing.net += svc.net_price
                            existing.gross += svc.gross_price
                          } else {
                            serviceAgg.set(key, {
                              label,
                              quantity: svc.quantity,
                              unit: svc.unit,
                              net: svc.net_price,
                              gross: svc.gross_price
                            })
                          }
                        }
                      }

                      const rows: React.ReactNode[] = []

                      if (totalCuttingGross > 0 || totalCuttingNet > 0) {
                        rows.push(
                          <DataTableRow key="cutting">
                            <DataTableCell className="text-ink">
                              Szabás díj
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {totalCuttingLength.toFixed(2)} m
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                invoiceNet.get('Szabás díj') ??
                                  Math.round(totalCuttingNet),
                                quote.currency
                              )}
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                Math.round(totalCuttingGross),
                                quote.currency
                              )}
                            </DataTableCell>
                          </DataTableRow>
                        )
                      }

                      if (totalEdgeGross > 0 || totalEdgeNet > 0) {
                        rows.push(
                          <DataTableRow key="edge">
                            <DataTableCell className="text-ink">
                              Élzárás
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {totalEdgeLength.toFixed(2)} m
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                invoiceNet.get('Élzárás') ??
                                  Math.round(totalEdgeNet),
                                quote.currency
                              )}
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                Math.round(totalEdgeGross),
                                quote.currency
                              )}
                            </DataTableCell>
                          </DataTableRow>
                        )
                      }

                      for (const [key, svc] of serviceAgg) {
                        const qtyLabel =
                          svc.unit === 'm²'
                            ? `${svc.quantity.toFixed(3)} m²`
                            : `${Math.round(svc.quantity)} db`
                        rows.push(
                          <DataTableRow key={`svc-${key}`}>
                            <DataTableCell className="text-ink">
                              {svc.label}
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {qtyLabel}
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                invoiceNet.get(svc.label) ?? Math.round(svc.net),
                                quote.currency
                              )}
                            </DataTableCell>
                            <DataTableCell className="text-right tabular-nums text-ink">
                              {formatQuotePrice(
                                Math.round(svc.gross),
                                quote.currency
                              )}
                            </DataTableCell>
                          </DataTableRow>
                        )
                      }

                      if (rows.length === 0) {
                        return (
                          <DataTableRow>
                            <DataTableCell
                              colSpan={4}
                              className="text-center text-ink-secondary"
                            >
                              Nincs szolgáltatási adat.
                            </DataTableCell>
                          </DataTableRow>
                        )
                      }
                      return rows
                    })()}
                  </DataTableBody>
                </DataTable>
              </div>

              <QuoteAccessoriesBlock
                quoteId={quote.id}
                currency={quote.currency}
                accessories={quote.accessories}
                canEdit={canEditFees}
                hasRecordedPayments={hasRecordedPayments}
              />

              <QuoteFeesBlock
                quoteId={quote.id}
                currency={quote.currency}
                fees={quote.fees}
                feeTypes={feeTypes}
                canEdit={canEditFees}
                hasRecordedPayments={hasRecordedPayments}
              />

              {/* 3) Összesítők — részletek muted; fizetendő tipóhierarchia (nem soft szín) */}
              <div className="mb-2 space-y-1 rounded-md border border-border bg-subtle/60 px-3 py-2.5">
                <div className="flex justify-between text-body text-ink-secondary">
                  <span>Lapszabászat</span>
                  <span className="tabular-nums text-ink">
                    {formatQuotePrice(
                      Math.round(quote.total_gross),
                      quote.currency
                    )}
                  </span>
                </div>
                {quote.accessories_total_gross !== 0 ? (
                  <div className="flex justify-between text-body text-ink-secondary">
                    <span>Termékek</span>
                    <span className="tabular-nums text-ink">
                      {formatQuotePrice(
                        Math.round(quote.accessories_total_gross),
                        quote.currency
                      )}
                    </span>
                  </div>
                ) : null}
                {quote.fees_total_gross !== 0 ? (
                  <div className="flex justify-between text-body text-ink-secondary">
                    <span>
                      {quote.fees_total_gross < 0
                        ? 'Díjak / jóváírások'
                        : 'Egyéb díjak'}
                    </span>
                    <span className="tabular-nums text-ink">
                      {formatQuotePrice(
                        Math.round(quote.fees_total_gross),
                        quote.currency
                      )}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="rounded-md border border-border-strong bg-surface px-3 py-3">
                <div className="flex items-end justify-between gap-3 pt-0.5">
                  <div className="min-w-0">
                    <p className="text-[12px] font-medium text-ink-secondary">
                      Fizetendő (bruttó)
                    </p>
                    {remainingGross > 0 ? (
                      <p className="mt-0.5 text-hint tabular-nums text-warning-ink">
                        Hátralék{' '}
                        {formatQuotePrice(remainingGross, quote.currency)}
                      </p>
                    ) : hasRecordedPayments ? (
                      <p className="mt-0.5 text-hint font-medium text-success-ink">
                        Kifizetve
                      </p>
                    ) : null}
                  </div>
                  <p className="shrink-0 text-[26px] font-bold leading-none tracking-tight tabular-nums text-success-ink sm:text-[32px]">
                    {formatQuotePrice(amountDue, quote.currency)}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {quote.comment ? (
            <section className="rounded-lg border border-border bg-surface p-3">
              <h2 className="mb-1 text-h3 text-ink">Megjegyzés</h2>
              <p className="whitespace-pre-wrap text-body text-ink-secondary">
                {quote.comment}
              </p>
            </section>
          ) : null}

          {quote.edge_summary.length > 0 ? (
            <section className="overflow-hidden rounded-lg border border-border bg-surface">
              <header className="border-b border-border bg-subtle px-3 py-2">
                <h2 className="text-h3 text-ink">Élzáró összesítő</h2>
              </header>
              <DataTable>
                <DataTableHead>
                  <DataTableRow>
                    <DataTableHeaderCell>Anyag</DataTableHeaderCell>
                    <DataTableHeaderCell>Élzáró</DataTableHeaderCell>
                    <DataTableHeaderCell className="text-right">
                      Hossz (m)
                    </DataTableHeaderCell>
                  </DataTableRow>
                </DataTableHead>
                <DataTableBody>
                  {quote.edge_summary.map((row, i) => (
                    <DataTableRow
                      key={`${row.material_name}-${row.edge_name}-${i}`}
                    >
                      <DataTableCell className="text-ink">
                        {row.material_name}
                      </DataTableCell>
                      <DataTableCell className="text-ink">
                        {row.edge_name}
                      </DataTableCell>
                      <DataTableCell className="text-right tabular-nums text-ink">
                        {row.length_m.toFixed(2)}
                      </DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            </section>
          ) : null}

          <section className="overflow-hidden rounded-lg border border-border bg-surface">
            <header className="border-b border-border bg-subtle px-3 py-2">
              <h2 className="text-h3 text-ink">Szabásjegyzék</h2>
            </header>
            <div className="overflow-x-auto">
              <DataTable>
                <DataTableHead>
                  <DataTableRow>
                    <DataTableHeaderCell>Anyag</DataTableHeaderCell>
                    <DataTableHeaderCell className="text-right">
                      Hosszúság
                    </DataTableHeaderCell>
                    <DataTableHeaderCell className="text-right">
                      Szélesség
                    </DataTableHeaderCell>
                    <DataTableHeaderCell className="text-right">
                      Darab
                    </DataTableHeaderCell>
                    <DataTableHeaderCell>Jelölés</DataTableHeaderCell>
                    <DataTableHeaderCell>Hosszú felső</DataTableHeaderCell>
                    <DataTableHeaderCell>Hosszú alsó</DataTableHeaderCell>
                    <DataTableHeaderCell>Széles bal</DataTableHeaderCell>
                    <DataTableHeaderCell>Széles jobb</DataTableHeaderCell>
                    <DataTableHeaderCell>Ferde</DataTableHeaderCell>
                    <DataTableHeaderCell className="text-center">
                      Egyéb
                    </DataTableHeaderCell>
                  </DataTableRow>
                </DataTableHead>
                <DataTableBody>
                  {quote.panels.map((panel) => (
                    <DataTableRow key={panel.id}>
                      <DataTableCell className="text-ink">
                        <span className="font-medium">
                          {panel.material_machine_code || panel.material_name}
                        </span>
                        {panel.material_machine_code ? (
                          <span className="mt-0.5 block text-hint text-ink-secondary">
                            {panel.material_name}
                          </span>
                        ) : null}
                      </DataTableCell>
                      <DataTableCell className="text-right tabular-nums text-ink">
                        {panel.grain_mm}
                      </DataTableCell>
                      <DataTableCell className="text-right tabular-nums text-ink">
                        {panel.cross_mm}
                      </DataTableCell>
                      <DataTableCell className="text-right tabular-nums text-ink">
                        {panel.quantity}
                      </DataTableCell>
                      <DataTableCell className="text-ink-secondary">
                        {panel.label || '—'}
                      </DataTableCell>
                      <DataTableCell className="tabular-nums text-ink">
                        {panel.edge_a_code || ''}
                      </DataTableCell>
                      <DataTableCell className="tabular-nums text-ink">
                        {panel.edge_c_code || ''}
                      </DataTableCell>
                      <DataTableCell className="tabular-nums text-ink">
                        {panel.edge_d_code || ''}
                      </DataTableCell>
                      <DataTableCell className="tabular-nums text-ink">
                        {panel.edge_b_code || ''}
                      </DataTableCell>
                      <DataTableCell className="tabular-nums text-ink">
                        {panel.edge_ferde_code || ''}
                      </DataTableCell>
                      <DataTableCell className="text-center text-ink-secondary">
                        {panel.duplungolas ||
                        panel.szogvagas ||
                        panel.panthelyfuras_quantity > 0
                          ? [
                              panel.duplungolas ? 'Duplung' : null,
                              panel.szogvagas
                                ? szogShapeSummaryLabel({
                                    szogvagas: panel.szogvagas,
                                    grainMm: panel.grain_mm,
                                    crossMm: panel.cross_mm,
                                    szogCorners: panel.szogvagas_corners,
                                    szogKind: panel.szog_kind,
                                    szogTrapShortMm: panel.szog_trap_short_mm,
                                    szogTrapAxis: panel.szog_trap_axis
                                  }) ?? 'Szög'
                                : null,
                              panel.panthelyfuras_quantity > 0
                                ? panthelyLabel({
                                    quantity: panel.panthelyfuras_quantity,
                                    oldal: panel.panthelyfuras_oldal,
                                    grainMm: panel.grain_mm,
                                    crossMm: panel.cross_mm,
                                    withMm: true
                                  })
                                : null
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : '—'}
                      </DataTableCell>
                    </DataTableRow>
                  ))}
                </DataTableBody>
              </DataTable>
            </div>
          </section>
        </div>

        {/* Right: due amount (sticky) + actions */}
        <aside className="lg:col-span-3">
          <div className="space-y-3 lg:sticky lg:top-14">
            <DueAmountCard
              className="hidden lg:block"
              amountDue={amountDue}
              remainingGross={remainingGross}
              hasRecordedPayments={hasRecordedPayments}
              currency={quote.currency}
            />

            <section className="rounded-lg border border-border-strong bg-surface p-3 shadow-sm">
              <h2 className="mb-3 text-h3 text-ink">Műveletek</h2>
              <div className="flex flex-col gap-3">
                {isPartner ? (
                  <>
                    {isPartnerDraft ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Beküldés
                        </p>
                        <Button
                          type="button"
                          variant="primary"
                          className="w-full justify-start"
                          onClick={() => setSubmitOpen(true)}
                        >
                          <Send className="size-3.5" aria-hidden />
                          Beküldés a cégnek
                        </Button>
                      </div>
                    ) : null}

                    {partnerCanPayCard ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Fizetés
                        </p>
                        <Button
                          type="button"
                          variant="primary"
                          className="w-full justify-start"
                          onClick={() =>
                            router.push(
                              `${partnerHref(PARTNER_ORDERS_PATH)}/${quote.id}/fizetes`
                            )
                          }
                        >
                          <CreditCard className="size-3.5" aria-hidden />
                          Fizetés bankkártyával
                        </Button>
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <p className="text-label font-semibold text-ink-secondary">
                        Szerkesztés
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        disabled={!canEditInOpti}
                        title={
                          isPartnerSubmitted
                            ? 'A beküldött ajánlatot már nem szerkesztheted'
                            : 'Panelek szerkesztése Optiban'
                        }
                        onClick={() => router.push(optiHref)}
                      >
                        <ScanSearch className="size-3.5" aria-hidden />
                        Opti szerkesztés
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        disabled={!canEditComment}
                        title={
                          isPartnerSubmitted
                            ? 'Beküldés után a megjegyzés nem szerkeszthető'
                            : undefined
                        }
                        onClick={() => {
                          setCommentDraft(quote.comment ?? '')
                          setCommentOpen(true)
                        }}
                      >
                        <MessageSquare className="size-3.5" aria-hidden />
                        {quote.comment
                          ? 'Megjegyzés szerkesztése'
                          : 'Megjegyzés'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        disabled={!canEditProjectName}
                        title={
                          isPartnerSubmitted
                            ? 'Beküldés után a projekt neve nem szerkeszthető'
                            : undefined
                        }
                        onClick={() => {
                          setProjectDraft(quote.project_name ?? '')
                          setProjectOpen(true)
                        }}
                      >
                        <FolderKanban className="size-3.5" aria-hidden />
                        {quote.project_name
                          ? 'Projekt neve szerkesztése'
                          : 'Projekt neve'}
                      </Button>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-label font-semibold text-ink-secondary">
                        Dokumentumok
                      </p>
                      <Button
                        type="button"
                        variant={
                          primaryAction === 'pdf' ? 'primary' : 'secondary'
                        }
                        className="w-full justify-start"
                        disabled={isGeneratingPdf}
                        loading={isGeneratingPdf}
                        onClick={handleGeneratePdf}
                      >
                        <FileText className="size-3.5" aria-hidden />
                        {isGeneratingPdf
                          ? 'PDF generálása…'
                          : 'PDF generálás'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        onClick={() =>
                          router.push(
                            isPartner
                              ? partnerHref(
                                  `/ajanlatok/${quote.id}/szabas-terkep`
                                )
                              : `/ajanlatok/${quote.id}/szabas-terkep`
                          )
                        }
                      >
                        <MapIcon className="size-3.5" aria-hidden />
                        Szabás térkép
                      </Button>
                    </div>

                    {isPartnerDraft ? (
                      <div className="space-y-1.5 border-t border-border pt-3">
                        <Button
                          type="button"
                          variant="danger"
                          className="w-full"
                          onClick={() => setDeleteOpen(true)}
                        >
                          Ajánlat törlése
                        </Button>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <>
                    {primaryAction === 'order' ||
                    primaryAction === 'production' ||
                    primaryAction === 'ready' ||
                    primaryAction === 'handover' ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Következő lépés
                        </p>
                        {primaryAction === 'order' ? (
                          <Button
                            type="button"
                            variant="primary"
                            className="w-full justify-start"
                            disabled={!canWrite || dialogOptionsLoading}
                            loading={dialogOptionsLoading}
                            onClick={() => void openOrderDialog()}
                          >
                            <ShoppingCart className="size-3.5" aria-hidden />
                            Megrendelés létrehozása
                          </Button>
                        ) : primaryAction === 'production' ? (
                          <>
                            <Button
                              type="button"
                              variant="primary"
                              className="w-full justify-start"
                              onClick={() => openTurinovaGyartasba()}
                            >
                              <Factory className="size-3.5" aria-hidden />
                              Gyártásba adás
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              className="w-full justify-start"
                              disabled={dialogOptionsLoading}
                              loading={dialogOptionsLoading}
                              onClick={() => void openProductionDialog()}
                            >
                              Korpusz vonalkóddal
                            </Button>
                          </>
                        ) : primaryAction === 'ready' ? (
                          <Button
                            type="button"
                            variant="primary"
                            className="w-full justify-start"
                            disabled={pending}
                            loading={pending}
                            onClick={handleMarkReady}
                          >
                            <CheckCircle2 className="size-3.5" aria-hidden />
                            Készre jelöl
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="primary"
                            className="w-full justify-start"
                            disabled={dialogOptionsLoading}
                            loading={dialogOptionsLoading}
                            onClick={() => void openHandoverDialog()}
                          >
                            <Handshake className="size-3.5" aria-hidden />
                            Átadás
                          </Button>
                        )}
                        {showReadySmsAction && primaryAction === 'handover' ? (
                          <Button
                            type="button"
                            variant="secondary"
                            className="w-full justify-start"
                            disabled={pending || smsPreviewLoading}
                            loading={smsPreviewLoading}
                            onClick={() => openReadySmsDialog(smsAlreadySent)}
                          >
                            {smsAlreadySent
                              ? 'SMS újraküldése'
                              : 'SMS az ügyfélnek'}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}

                    {showReadySmsAction && primaryAction !== 'handover' ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Értesítés
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full justify-start"
                          disabled={pending || smsPreviewLoading}
                          loading={smsPreviewLoading}
                          onClick={() => openReadySmsDialog(smsAlreadySent)}
                        >
                          {smsAlreadySent
                            ? 'SMS újraküldése'
                            : 'SMS az ügyfélnek'}
                        </Button>
                      </div>
                    ) : null}

                    {showFinanceJump ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Pénzügy
                        </p>
                        {canAddPayment ||
                        hasRecordedPayments ||
                        quote.payments.length > 0 ||
                        quote.payment_events.length > 0 ? (
                          <a
                            href="#fizetesek"
                            className="flex h-8 w-full items-center rounded-md border border-border px-2.5 text-body text-ink-secondary underline-offset-2 hover:bg-subtle hover:text-ink hover:underline"
                          >
                            Befizetések →
                          </a>
                        ) : null}
                        {canManageInvoicing ? (
                          <a
                            href="#bizonylatok"
                            className="flex h-8 w-full items-center rounded-md border border-border px-2.5 text-body text-ink-secondary underline-offset-2 hover:bg-subtle hover:text-ink hover:underline"
                          >
                            Bizonylatok →
                          </a>
                        ) : null}
                      </div>
                    ) : null}

                    {canAssignProduction && primaryAction !== 'production' ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Gyártás
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full justify-start"
                          disabled={dialogOptionsLoading}
                          loading={dialogOptionsLoading}
                          onClick={() => void openProductionDialog()}
                        >
                          <Factory className="size-3.5" aria-hidden />
                          {quote.production_machine_id
                            ? 'Gyártás módosítása'
                            : 'Gyártásba adás'}
                        </Button>
                        {!quote.production_machine_id ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="w-full justify-start"
                            onClick={() => openTurinovaGyartasba()}
                          >
                            Turinova — szabástérkép
                          </Button>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="space-y-1.5">
                      <p className="text-label font-semibold text-ink-secondary">
                        Dokumentumok
                      </p>
                      <Button
                        type="button"
                        variant={
                          primaryAction === 'pdf' ? 'primary' : 'secondary'
                        }
                        className="w-full justify-start"
                        disabled={isGeneratingPdf}
                        loading={isGeneratingPdf}
                        onClick={handleGeneratePdf}
                      >
                        <FileText className="size-3.5" aria-hidden />
                        {isGeneratingPdf
                          ? 'PDF generálása…'
                          : 'PDF generálás'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start border-transparent bg-info text-white hover:bg-info/90 hover:text-white"
                        disabled={isExportingExcel || exportTargetsLoading}
                        loading={isExportingExcel || exportTargetsLoading}
                        title={
                          !exportTargetsLoaded
                            ? 'Excel export'
                            : aliveExportTargets.length === 0
                              ? orphanPanelCount > 0
                                ? 'A panelek törölt berendezéshez kötöttek — kösd át az anyagot.'
                                : 'Nincs panel az exportáláshoz.'
                              : aliveExportTargets.length === 1
                                ? `${exportFormatLabel(aliveExportTargets[0].exportFormat)} — ${aliveExportTargets[0].equipmentName}`
                                : 'Válaszd ki, melyik gépre készüljön az Excel.'
                        }
                        onClick={() => void handleExcelClick()}
                      >
                        <FileDown className="size-3.5" aria-hidden />
                        {isExportingExcel || exportTargetsLoading
                          ? 'Excel…'
                          : exportTargetsLoaded &&
                              aliveExportTargets.length === 1
                            ? `Export Excel — ${aliveExportTargets[0].equipmentName}`
                            : 'Export Excel…'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        onClick={() =>
                          router.push(
                            isPartner
                              ? partnerHref(
                                  `/ajanlatok/${quote.id}/szabas-terkep`
                                )
                              : `/ajanlatok/${quote.id}/szabas-terkep`
                          )
                        }
                      >
                        <MapIcon className="size-3.5" aria-hidden />
                        Szabás térkép
                      </Button>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-label font-semibold text-ink-secondary">
                        Szerkesztés
                      </p>
                      <Button
                        type="button"
                        variant={
                          primaryAction === 'opti' ? 'primary' : 'secondary'
                        }
                        className="w-full justify-start"
                        disabled={!canEditInOpti}
                        title={
                          !canWrite
                            ? 'Nincs írási jogod'
                            : !isQuoteEditableInOpti(quote.status)
                              ? 'Csak piszkozat vagy megrendelés szerkeszthető Optiból'
                              : 'Panelek szerkesztése Optiban'
                        }
                        onClick={() => router.push(optiHref)}
                      >
                        <ScanSearch className="size-3.5" aria-hidden />
                        Opti szerkesztés
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        disabled={!canWrite}
                        onClick={() => {
                          setCommentDraft(quote.comment ?? '')
                          setCommentOpen(true)
                        }}
                      >
                        <MessageSquare className="size-3.5" aria-hidden />
                        {quote.comment
                          ? 'Megjegyzés szerkesztése'
                          : 'Megjegyzés'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="w-full justify-start"
                        disabled={!canEditProjectName}
                        onClick={() => {
                          setProjectDraft(quote.project_name ?? '')
                          setProjectOpen(true)
                        }}
                      >
                        <FolderKanban className="size-3.5" aria-hidden />
                        {quote.project_name
                          ? 'Projekt neve szerkesztése'
                          : 'Projekt neve'}
                      </Button>
                    </div>

                    {primaryAction !== 'order' && quote.status === 'draft' ? (
                      <div className="space-y-1.5">
                        <p className="text-label font-semibold text-ink-secondary">
                          Megrendelés
                        </p>
                        <Button
                          type="button"
                          variant="secondary"
                          className="w-full justify-start"
                          disabled
                          title="Nincs írási jogod"
                        >
                          <ShoppingCart className="size-3.5" aria-hidden />
                          Megrendelés
                        </Button>
                      </div>
                    ) : null}

                    {staffCanSoftDelete ? (
                      <div className="space-y-1.5 border-t border-border pt-3">
                        <Button
                          type="button"
                          variant="danger"
                          className="w-full"
                          onClick={() => setDeleteOpen(true)}
                        >
                          Ajánlat törlése
                        </Button>
                      </div>
                    ) : null}

                    {canArchivePortalSubmitted ||
                    canUnarchivePortalSubmitted ? (
                      <div className="space-y-1.5 border-t border-border pt-3">
                        {canUnarchivePortalSubmitted ? (
                          <Button
                            type="button"
                            variant="secondary"
                            className="w-full"
                            onClick={() => setUnarchiveOpen(true)}
                          >
                            Archívumból vissza
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="danger"
                            className="w-full"
                            onClick={() => setArchiveOpen(true)}
                          >
                            Archívumba
                          </Button>
                        )}
                        {canArchivePortalSubmitted &&
                        hasActiveProformaOrAdvance ? (
                          <p className="text-hint text-ink-muted">
                            Van aktív díjbekérő — az archívum nem sztornózza
                            automatikusan.
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {showCancelOrderSection ? (
                      <div className="space-y-1.5 border-t border-border pt-3">
                        <Button
                          type="button"
                          variant="danger"
                          className="w-full"
                          disabled={!canCancelOrder}
                          title={
                            !cancelGate.ok ? cancelGate.message : undefined
                          }
                          onClick={() => setCancelOpen(true)}
                        >
                          Megrendelés lemondása
                        </Button>
                        {!cancelGate.ok ? (
                          <p className="text-hint text-ink-muted">
                            {cancelGate.message}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {showFinishedOpsSection ? (
                      <div className="space-y-1.5 border-t border-border pt-3">
                        {quote.status === 'finished' ? (
                          <>
                            <Button
                              type="button"
                              variant="secondary"
                              className="w-full"
                              disabled={!canReopenOrder}
                              title={
                                !reopenGate.ok
                                  ? reopenGate.message
                                  : undefined
                              }
                              onClick={() => setReopenOpen(true)}
                            >
                              Újranyitás
                            </Button>
                            {!reopenGate.ok ? (
                              <p className="text-hint text-ink-muted">
                                {reopenGate.message}
                              </p>
                            ) : null}
                          </>
                        ) : null}
                        {canUnarchiveOrder ? (
                          <Button
                            type="button"
                            variant="secondary"
                            className="w-full"
                            onClick={() => setUnarchiveOpen(true)}
                          >
                            Archívumból vissza
                          </Button>
                        ) : canArchiveOrder ? (
                          <Button
                            type="button"
                            variant="danger"
                            className="w-full"
                            onClick={() => setArchiveOpen(true)}
                          >
                            Archívumba
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-border bg-surface p-3">
              <h2 className="mb-2 text-h3 text-ink">
                {quote.order_number ? 'Megrendelés infó' : 'Árajánlat infó'}
              </h2>
              <dl className="space-y-1.5 text-body">
                <div>
                  <dt className="text-hint text-ink-secondary">Szám</dt>
                  <dd className="font-medium text-ink">{quote.quote_number}</dd>
                </div>
                {quote.project_name ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Projekt</dt>
                    <dd className="text-ink">{quote.project_name}</dd>
                  </div>
                ) : null}
                {quote.order_number ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Megrendelés</dt>
                    <dd className="font-medium text-ink">
                      {quote.order_number}
                    </dd>
                  </div>
                ) : null}
                {!isPartner && quote.production_machine_id ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Gyártógép</dt>
                    <dd className="text-ink">
                      {quote.production_machine_name ?? '—'}
                    </dd>
                  </div>
                ) : null}
                {quote.production_date ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">
                      Gyártás dátuma
                    </dt>
                    <dd className="text-ink">
                      {new Intl.DateTimeFormat('hu-HU', {
                        dateStyle: 'short'
                      }).format(new Date(quote.production_date))}
                    </dd>
                  </div>
                ) : null}
                {!isPartner && quote.planned_ready_date ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">
                      Várható kész
                    </dt>
                    <dd className="text-ink capitalize">
                      {new Intl.DateTimeFormat('hu-HU', {
                        weekday: 'long',
                        month: 'short',
                        day: 'numeric'
                      }).format(
                        new Date(`${quote.planned_ready_date}T12:00:00`)
                      )}
                    </dd>
                  </div>
                ) : null}
                {!isPartner && quote.barcode ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Vonalkód</dt>
                    <dd className="font-mono text-ink">{quote.barcode}</dd>
                  </div>
                ) : null}
                {!isPartner && gepreKuldve ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Gépre</dt>
                    <dd className="text-ink">
                      {gepreKuldve.planKiadas > gepreKuldve.sentKiadas ? (
                        <StatusBadge tone="warning" variant="soft">
                          Újra küldendő · {gepreKuldve.machineName} · kiadás{' '}
                          {gepreKuldve.sentKiadas}
                          {' → '}
                          {gepreKuldve.planKiadas}
                        </StatusBadge>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2
                            className="size-3.5 shrink-0 text-success-ink"
                            aria-hidden
                          />
                          <span>
                            Kiküldve · {gepreKuldve.machineName} ·{' '}
                            {new Intl.DateTimeFormat('hu-HU', {
                              dateStyle: 'short',
                              timeStyle: 'short'
                            }).format(new Date(gepreKuldve.at))}
                          </span>
                        </span>
                      )}
                    </dd>
                  </div>
                ) : null}
                {!isPartner && torlesPending ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">
                      Régi gép fájlok
                    </dt>
                    <dd className="space-y-1.5 text-ink">
                      <p className="text-warning-ink">
                        Töröld a {torlesPending.machineName} gépről:{' '}
                        {torlesPending.files.join(', ')}
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={torlesDismissBusy}
                        loading={torlesDismissBusy}
                        onClick={() => {
                          void (async () => {
                            setTorlesDismissBusy(true)
                            try {
                              const r = await clearGepreTorlesPendingAction({
                                quoteId: quote.id,
                                machineId: torlesPending.planMachineId
                              })
                              if (!r.ok) {
                                toast.error(r.message)
                                return
                              }
                              setTorlesPending(null)
                              router.refresh()
                            } finally {
                              setTorlesDismissBusy(false)
                            }
                          })()
                        }}
                      >
                        Töröltem
                      </Button>
                    </dd>
                  </div>
                ) : null}
                {!isPartner &&
                (hasSmsAddon || quote.ready_notification_sent_at) &&
                quote.order_number &&
                (quote.status === 'ready' ||
                  quote.status === 'finished' ||
                  quote.status === 'in_production') ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">SMS</dt>
                    <dd className="text-ink">
                      {quote.ready_notification_sent_at ||
                      (hasSmsAddon &&
                        (quote.status === 'ready' ||
                          quote.status === 'finished'))
                        ? formatReadySmsInfoLine({
                            sentAt: quote.ready_notification_sent_at,
                            firstOpenedAt: quote.status_link_first_opened_at,
                            formatDateTime: (iso) =>
                              new Intl.DateTimeFormat('hu-HU', {
                                dateStyle: 'short',
                                timeStyle: 'short'
                              }).format(new Date(iso))
                          })
                        : '—'}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-hint text-ink-secondary">Státusz</dt>
                  <dd>
                    <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
                  </dd>
                </div>
                {showPartnerPayment || showStaffPayment ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Fizetés</dt>
                    <dd>
                      <StatusBadge
                        tone={paymentStatusTone(quote.payment_status)}
                      >
                        {PAYMENT_STATUS_LABEL[quote.payment_status]}
                      </StatusBadge>
                    </dd>
                  </div>
                ) : null}
                {quote.source === 'portal' &&
                quote.portal_submitted_at &&
                quote.preferred_payment_method_name ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">
                      {isPartner ? 'Választott mód' : 'Partner fizetés'}
                    </dt>
                    <dd className="text-ink">
                      {quote.preferred_payment_method_name}
                      {quote.preferred_payment_method_comment ? (
                        <span className="text-ink-secondary">
                          {' '}
                          · {quote.preferred_payment_method_comment}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {!isPartner && quote.auto_proforma_status ? (
                  <AutoProformaStatusItem
                    quoteId={quote.id}
                    status={quote.auto_proforma_status}
                    note={quote.auto_proforma_note}
                    canWrite={canWrite}
                  />
                ) : null}
                {partnerProformaCopy ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Díjbekérő</dt>
                    <dd className="space-y-0.5">
                      <StatusBadge tone={partnerProformaCopy.tone}>
                        {partnerProformaCopy.badge}
                      </StatusBadge>
                      <p className="text-hint text-ink-secondary">
                        {partnerProformaCopy.text}
                      </p>
                      {partnerProformaCopy.showSettingsLink ? (
                        <Link
                          href={`${partnerHref(PARTNER_SETTINGS_PATH)}#szamlazas`}
                          className="text-hint text-ink underline-offset-2 hover:underline"
                        >
                          Beállítások megnyitása
                        </Link>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-hint text-ink-secondary">Bruttó</dt>
                  <dd className="font-semibold tabular-nums text-ink">
                    {formatQuotePrice(amountDue, quote.currency)}
                  </dd>
                </div>
                {showPartnerPayment || showStaffPayment ? (
                  <div>
                    <dt className="text-hint text-ink-secondary">Fizetve</dt>
                    <dd className="tabular-nums text-ink">
                      {formatQuotePrice(quote.total_paid, quote.currency)}
                      {remainingGross > 0 ? (
                        <span className="ml-1 text-hint text-ink-secondary">
                          / hátralék{' '}
                          {formatQuotePrice(remainingGross, quote.currency)}
                        </span>
                      ) : overpaidGross > 0 ? (
                        <span className="ml-1 text-hint text-warning-ink">
                          / túlfizetés{' '}
                          {formatQuotePrice(overpaidGross, quote.currency)}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-hint text-ink-secondary">Létrehozva</dt>
                  <dd className="text-ink-secondary">
                    {new Intl.DateTimeFormat('hu-HU', {
                      dateStyle: 'short',
                      timeStyle: 'short'
                    }).format(new Date(quote.created_at))}
                  </dd>
                </div>
              </dl>

              {showStaffPayment || showPartnerPayment || quote.payments.length > 0 ? (
                <a
                  href="#fizetesek"
                  className="mt-3 block rounded-md border border-border px-2.5 py-2 text-hint text-ink-secondary underline-offset-2 hover:bg-subtle hover:text-ink hover:underline"
                >
                  <span className="font-medium text-ink">
                    {PAYMENT_STATUS_LABEL[quote.payment_status]}
                  </span>
                  {remainingGross > 0 ? (
                    <span className="mt-0.5 block tabular-nums">
                      Hátralék{' '}
                      {formatQuotePrice(remainingGross, quote.currency)} →
                    </span>
                  ) : (
                    <span className="mt-0.5 block">
                      Befizetések és tevékenység →
                    </span>
                  )}
                </a>
              ) : null}
            </section>
          </div>
        </aside>
      </div>

      {showStaffPayment ||
      showPartnerPayment ||
      quote.payments.length > 0 ||
      quote.payment_events.length > 0 ? (
        <QuotePaymentsSection
          detail={quote}
          canWrite={canWrite}
          isPartner={isPartner}
          hasFinalInvoice={hasFinalInvoice}
          canRecordPayment={canAddPayment}
          recordLoading={dialogOptionsLoading}
          onRecordPayment={() => void openPaymentDialog()}
          onEditPayment={(p) => {
            void (async () => {
              const methods = await ensurePaymentMethods()
              if (!methods) return
              setEditPayment(p)
            })()
          }}
          onVoidPayment={setVoidPayment}
        />
      ) : null}

      {showInvoicesSection ? (
        <SourceInvoicesSection
          invoices={invoices}
          canWrite={canWrite}
          hasAgentKey={hasAgentKey}
          listHref="/szamlak?source=opti_order"
          listLinkLabel="Bizonylatok"
          hint={
            hasOrderNumber
              ? 'Díjbekérő, előleg, számla — ezen a megrendelésen'
              : 'Díjbekérő az ajánlaton is kiállítható. Előleg és számla a megrendelés után.'
          }
          showEmptyCta={canIssueInvoice}
          showHeaderCta={canIssueInvoice}
          emptyCtaLabel={invoiceCta.label}
          onEmptyCta={() => {
            setInvoicePreferredKind(invoiceCta.preferredKind)
            setInvoiceOpen(true)
          }}
        />
      ) : null}

      {/* Keskeny / alacsony viewport: sticky fizetendő — desktopon a jobb rail elég */}
      <DueAmountBar
        amountDue={amountDue}
        remainingGross={remainingGross}
        hasRecordedPayments={hasRecordedPayments}
        currency={quote.currency}
      />

      <Dialog open={commentOpen} onOpenChange={setCommentOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Megjegyzés</DialogTitle>
            <DialogDescription>
              {isPartner
                ? 'Megjegyzés az ajánlathoz — a PDF-ben is megjelenik.'
                : 'Belső megjegyzés az árajánlathoz.'}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            rows={5}
            placeholder="Pl. ügyfél kérése, szállítási megjegyzés…"
            disabled={pending}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setCommentOpen(false)}
            >
              Mégse
            </Button>
            <Button
              type="button"
              disabled={pending}
              loading={pending}
              onClick={handleSaveComment}
            >
              Megjegyzés mentése
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={projectOpen} onOpenChange={setProjectOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Projekt neve</DialogTitle>
            <DialogDescription>
              Opcionális megnevezés — pl. Konyha – Kovács. Max{' '}
              {PROJECT_NAME_MAX_LENGTH} karakter; megjelenik az ajánlat PDF
              fejlécén.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={projectDraft}
            onChange={(e) => setProjectDraft(e.target.value)}
            maxLength={PROJECT_NAME_MAX_LENGTH}
            placeholder="pl. Konyha – Kovács"
            disabled={pending}
          />
          <p className="text-hint tabular-nums text-ink-muted">
            {projectDraft.length}/{PROJECT_NAME_MAX_LENGTH}
          </p>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setProjectOpen(false)}
            >
              Mégse
            </Button>
            <Button
              type="button"
              disabled={pending}
              loading={pending}
              onClick={handleSaveProjectName}
            >
              Projekt neve mentése
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={excelPickerOpen}
        onOpenChange={(open) => {
          if (!isExportingExcel) setExcelPickerOpen(open)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Excel export</DialogTitle>
            <DialogDescription>
              A panelek több géphez tartoznak. Válaszd ki, melyik gépre készüljön
              a fájl.
            </DialogDescription>
          </DialogHeader>

          <fieldset className="space-y-2">
            <legend className="sr-only">Berendezés</legend>
            {aliveExportTargets.map((target) => {
              const selected = selectedEquipmentId === target.equipmentId
              return (
                <label
                  key={target.equipmentId}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2',
                    selected
                      ? 'border-ink bg-subtle'
                      : 'border-border hover:bg-subtle/60'
                  )}
                >
                  <input
                    type="radio"
                    name="excel-equipment"
                    className="mt-1"
                    checked={selected}
                    onChange={() =>
                      setSelectedEquipmentId(target.equipmentId)
                    }
                  />
                  <span className="min-w-0">
                    <span className="block text-body font-medium text-ink">
                      {target.equipmentName}
                    </span>
                    <span className="block text-hint text-ink-secondary">
                      {exportFormatLabel(target.exportFormat)} ·{' '}
                      {target.panelCount} panel
                      {target.missingMachineCodeCount > 0
                        ? ` · ${target.missingMachineCodeCount} hiányzó gépkód`
                        : ''}
                    </span>
                  </span>
                </label>
              )
            })}
          </fieldset>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={isExportingExcel}
              onClick={() => setExcelPickerOpen(false)}
            >
              Mégse
            </Button>
            <Button
              type="button"
              disabled={!selectedEquipmentId || isExportingExcel}
              loading={isExportingExcel}
              onClick={() => void downloadExcel(selectedEquipmentId)}
            >
              Excel letöltése
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CreateOrderDialog
        open={orderDialogOpen}
        onOpenChange={setOrderDialogOpen}
        quoteId={quote.id}
        quoteNumber={quote.quote_number}
        totalGross={amountDue}
        currency={quote.currency}
        paymentMethods={paymentMethods}
        defaultFullAmount={quote.source === 'kiosk'}
        onSuccess={() => router.refresh()}
      />

      {quote.order_number ? (
        <AssignProductionDialog
          open={productionDialogOpen}
          onOpenChange={setProductionDialogOpen}
          quoteId={quote.id}
          orderNumber={quote.order_number}
          machines={productionMachines}
          existing={{
            productionMachineId: quote.production_machine_id,
            productionDate: quote.production_date,
            barcode: quote.barcode
          }}
          onSuccess={() => router.refresh()}
        />
      ) : null}

      {quote.order_number ? (
        <AddPaymentDialog
          open={addPaymentOpen}
          onOpenChange={setAddPaymentOpen}
          quoteId={quote.id}
          orderNumber={quote.order_number}
          totalGross={amountDue}
          totalPaid={quote.total_paid}
          currency={quote.currency}
          paymentMethods={paymentMethods}
          onSuccess={() => router.refresh()}
        />
      ) : null}

      <QuoteEditPaymentDialog
        open={Boolean(editPayment)}
        onOpenChange={(open) => {
          if (!open) setEditPayment(null)
        }}
        detail={quote}
        payment={editPayment}
        paymentMethods={paymentMethods}
      />

      <QuoteVoidPaymentDialog
        open={Boolean(voidPayment)}
        onOpenChange={(open) => {
          if (!open) setVoidPayment(null)
        }}
        payment={voidPayment}
        orderNumber={quote.order_number ?? quote.quote_number}
        currency={quote.currency}
      />

      {quote.order_number && canHandover ? (
        <HandoverDialog
          open={handoverOpen}
          onOpenChange={setHandoverOpen}
          quoteId={quote.id}
          orderNumber={quote.order_number}
          customerName={quote.customer.name}
          remaining={remainingGross}
          currency={quote.currency}
          paymentMethods={paymentMethods}
          onSuccess={() => router.refresh()}
        />
      ) : null}

      <QuoteReadySmsDialog
        open={smsDialogOpen}
        onOpenChange={setSmsDialogOpen}
        candidates={smsCandidates}
        loading={pending || smsPreviewLoading}
        mode={smsDialogMode}
        onConfirm={(smsQuoteIds) => {
          if (smsDialogMode === 'sms-only') {
            confirmStandaloneSms(smsQuoteIds)
            return
          }
          runMarkReady(smsQuoteIds.includes(quote.id))
        }}
      />

      {!isPartner && canManageInvoicing ? (
        <>
          <QuoteBillingEditDialog
            open={billingOpen}
            onOpenChange={setBillingOpen}
            quote={quote}
          />
          <QuoteInvoiceIssueDialog
            open={invoiceOpen}
            onOpenChange={setInvoiceOpen}
            quote={quote}
            hasAgentKey={hasAgentKey}
            invoices={invoices}
            preferredKind={invoicePreferredKind}
          />
        </>
      ) : null}

      {!isPartner && quote.order_number ? (
        <>
          {canCancelOrder ? (
            <CancelQuoteDialog
              open={cancelOpen}
              onOpenChange={setCancelOpen}
              quoteId={quote.id}
              orderNumber={quote.order_number}
              customerName={quote.customer.name}
              totalGross={quote.final_total_gross}
              currency={quote.currency}
              status={quote.status}
              totalPaid={quote.total_paid}
              hasActiveProforma={hasActiveProformaOrAdvance}
              productionHint={
                quote.production_machine_name && quote.production_date
                  ? `${quote.production_machine_name} · ${quote.production_date}`
                  : quote.production_machine_name
              }
              smsAlreadySent={smsAlreadySent}
              onSuccess={() => router.refresh()}
            />
          ) : null}
          {canReopenOrder ? (
            <ReopenQuoteDialog
              open={reopenOpen}
              onOpenChange={setReopenOpen}
              quoteId={quote.id}
              orderNumber={quote.order_number}
              customerName={quote.customer.name}
              totalGross={quote.final_total_gross}
              currency={quote.currency}
              totalPaid={quote.total_paid}
              onSuccess={() => router.refresh()}
            />
          ) : null}
        </>
      ) : null}

      {!isPartner &&
      (canArchiveOrder ||
        canUnarchiveOrder ||
        canArchivePortalSubmitted ||
        canUnarchivePortalSubmitted) ? (
        <>
          <ConfirmDialog
            open={archiveOpen}
            onOpenChange={setArchiveOpen}
            title="Archívumba helyezés"
            description={
              (quote.order_number
                ? `${archiveDisplayNumber} eltűnik a normál listából. Bármikor visszahozható.`
                : `${archiveDisplayNumber} eltűnik az aktív ajánlatokból és a főoldali inboxból. A partner továbbra is látja. Bármikor visszahozható.`) +
              (hasActiveProformaOrAdvance
                ? ' Figyelem: van aktív díjbekérő / előleg — az archívum nem sztornózza automatikusan.'
                : '')
            }
            confirmLabel="Archívumba"
            variant="primary"
            loading={archivePending}
            onConfirm={() => {
              setArchivePending(true)
              void archiveQuoteAction(quote.id).then((result) => {
                setArchivePending(false)
                if (!result.ok) {
                  toast.error(result.message)
                  return
                }
                toast.success(
                  quote.order_number
                    ? `Megrendelés ${result.orderNumber} az archívumban.`
                    : `Ajánlat ${result.orderNumber} az archívumban.`
                )
                setArchiveOpen(false)
                router.refresh()
              })
            }}
          />
          <ConfirmDialog
            open={unarchiveOpen}
            onOpenChange={setUnarchiveOpen}
            title="Archívumból vissza"
            description={
              quote.order_number
                ? `${archiveDisplayNumber} újra megjelenik a normál listában.`
                : `${archiveDisplayNumber} újra megjelenik az aktív ajánlatoknál és az inboxban.`
            }
            confirmLabel="Visszaállítás"
            variant="primary"
            loading={archivePending}
            onConfirm={() => {
              setArchivePending(true)
              void unarchiveQuoteAction(quote.id).then((result) => {
                setArchivePending(false)
                if (!result.ok) {
                  toast.error(result.message)
                  return
                }
                toast.success(
                  quote.order_number
                    ? `Megrendelés ${result.orderNumber} vissza az aktív listába.`
                    : `Ajánlat ${result.orderNumber} vissza az aktív listába.`
                )
                setUnarchiveOpen(false)
                router.refresh()
              })
            }}
          />
        </>
      ) : null}

      {isPartnerDraft ? (
        <PartnerSubmitDialog
          open={submitOpen}
          onOpenChange={setSubmitOpen}
          quoteNumber={quote.quote_number}
          returnPath={`${partnerHref(PARTNER_QUOTES_PATH)}/${quote.id}?submit=1`}
          loading={pending}
          onConfirm={handlePartnerSubmit}
        />
      ) : null}

      {isPartnerDraft || staffCanSoftDelete ? (
        <ConfirmDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title="Ajánlat törlése"
          description={`Biztosan törlöd a(z) ${quote.quote_number} ajánlatot?`}
          confirmLabel="Törlés"
          variant="danger"
          loading={pending}
          onConfirm={isPartnerDraft ? handlePartnerDelete : handleStaffDelete}
        />
      ) : null}
    </div>
  )
}

/** Jobb rail: végösszeg fókusz, success hang, hátralék max egy halk sor. */
function QuoteDueFootnote({
  remainingGross,
  hasRecordedPayments,
  currency
}: {
  remainingGross: number
  hasRecordedPayments: boolean
  currency: string
}) {
  if (remainingGross > 0) {
    return (
      <p className="tabular-nums text-warning-ink">
        Hátralék {formatQuotePrice(remainingGross, currency)}
      </p>
    )
  }
  if (hasRecordedPayments) {
    return <p className="font-medium text-success-ink">Kifizetve</p>
  }
  return null
}

function DueAmountCard({
  amountDue,
  remainingGross,
  hasRecordedPayments,
  currency,
  className
}: {
  amountDue: number
  remainingGross: number
  hasRecordedPayments: boolean
  currency: string
  className?: string
}) {
  return (
    <SharedDueAmountCard
      className={className}
      label="Fizetendő (bruttó)"
      amount={formatQuotePrice(amountDue, currency)}
      footnote={
        <QuoteDueFootnote
          remainingGross={remainingGross}
          hasRecordedPayments={hasRecordedPayments}
          currency={currency}
        />
      }
    />
  )
}

function DueAmountBar({
  amountDue,
  remainingGross,
  hasRecordedPayments,
  currency
}: {
  amountDue: number
  remainingGross: number
  hasRecordedPayments: boolean
  currency: string
}) {
  return (
    <SharedDueAmountBar
      label="Fizetendő (bruttó)"
      amount={formatQuotePrice(amountDue, currency)}
      footnote={
        <QuoteDueFootnote
          remainingGross={remainingGross}
          hasRecordedPayments={hasRecordedPayments}
          currency={currency}
        />
      }
    />
  )
}
