'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition
} from 'react'
import {
  ArrowLeftRight,
  Banknote,
  ChevronDown,
  CirclePlus,
  Inbox,
  LogOut,
  Minus,
  MoreHorizontal,
  Package,
  Pause,
  Percent,
  Plus,
  Search,
  Settings,
  Trash2,
  Undo2
} from 'lucide-react'
import { toast } from 'sonner'

import { StatusBadge } from '@/components/patterns/status-badge'
import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import {
  PosConfirmDialog,
  type PosConfirmResult
} from '@/components/pos/pos-confirm-dialog'
import {
  PosFeedbackBar,
  posPayLabelFromTenders,
  type PosFlash
} from '@/components/pos/pos-feedback-bar'
import { PosReturnSearchDialog } from '@/components/pos/pos-return-search-dialog'
import { PosSettingsDialog } from '@/components/pos/pos-settings-dialog'
import { PosMaterialQtyDialog } from '@/components/pos/pos-material-qty-dialog'
import {
  PosMissProductDialog,
  type PosMissProductContext
} from '@/components/pos/pos-miss-product-dialog'
import { PosQuickTile } from '@/components/pos/pos-quick-tile'
import { PosShiftCashMoveDialog } from '@/components/pos/pos-shift-cash-move-dialog'
import { PosShiftCloseDialog } from '@/components/pos/pos-shift-close-dialog'
import { PosShiftGate } from '@/components/pos/pos-shift-gate'
import {
  PosHandoffInbox,
  type HandoffClaimResult
} from '@/components/pos/pos-handoff-inbox'
import { SaleAddFeeDialog } from '@/components/sales/sale-add-fee-dialog'
import {
  billingFromCustomer,
  billingHasAny,
  billingToFormInput,
  EMPTY_DOCUMENT_BILLING,
  type DocumentBillingState
} from '@/components/sales/document-billing-fields'
import { PosInvoiceBillingDialog } from '@/components/pos/pos-invoice-billing-dialog'
import { SaleQuickCustomerDialog } from '@/components/sales/sale-quick-customer-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'
import type { OptiCustomerOption } from '@/lib/customers/queries'
import type { FeeTypeListItem } from '@/lib/fee-types/queries'
import type { PaymentMethodOption } from '@/lib/payment-methods/queries'
import {
  isSkuTypeaheadQuery,
  looksLikeBarcode,
  prepareBarcodeQuery
} from '@/lib/pos/barcode'
import {
  isBarcodeExactPreviewOnly,
  mergeExactAndFuzzyHits,
  searchMinLength,
  shouldRunBarcodeEnter,
  shouldShowTypingMissEmpty
} from '@/lib/pos/search-policy'
import { saleItemShelfGross } from '@/lib/pos/shelf-price'
import { BarcodeWedgeTrap } from '@/components/search/barcode-wedge-trap'
import {
  clearPosBarcodeCache,
  fetchPosBarcodeLookupCached,
  forgetPosBarcodeHit,
  peekPosBarcodeCache
} from '@/lib/pos/pos-barcode-client'
import {
  activeCartToHeld,
  clearPosHeldCart,
  heldCartDue,
  heldCartItemCount,
  heldCartMatchesRegister,
  loadPosHeldCart,
  savePosHeldCart,
  type PosHeldCart
} from '@/lib/pos/held-cart'
import {
  isPosCartEmpty,
  loadPosSession,
  savePosSession,
  type PosCartLine,
  type PosFeeLine
} from '@/lib/pos/session'
import { fetchPosBootstrap } from '@/lib/pos/bootstrap-client'
import type { PosRegister } from '@/lib/pos/shifts'
import type { PosTerminalPublicConfig } from '@/lib/pos/settings-types'
import { logPosSearchEventAction } from '@/lib/pos/discovery-actions'
import type { PosManufacturerChip } from '@/lib/pos/discovery'
import {
  logPosScanEventAction,
  loadPosTodayProgressAction
} from '@/lib/pos/adoption-actions'
import type { PosScanSource } from '@/lib/pos/adoption'
import {
  loadPosRecents,
  pushPosRecent,
  recentToSearchItem,
  type PosRecentEntry
} from '@/lib/pos/recents'
import { countOpenPosCartHandoffsAction } from '@/lib/pos/handoff-actions'
import { usePosTouchMode, usePosWideLayout } from '@/lib/pos/touch-mode'
import { type PosPayMode } from '@/lib/pos/tender'
import { searchPosProductsClient } from '@/lib/pos/search-client'
import { createSaleAction } from '@/lib/sales/actions'
import { createSaleInvoiceAction } from '@/lib/invoicing/actions'
import type { InvoicePaymentMethod } from '@/lib/invoicing/types'
import type { SaleProductSearchItem } from '@/lib/sales/queries'
import {
  isMaterialSaleKind,
  isSheetMachineCodeQuery,
  saleLineCartKey,
  saleUnitLabel
} from '@/lib/sales/material-qty'
import { formatMoneyFt } from '@/lib/sales/parse'
import { toInvoicePaymentMethod, isCashPaymentMethodName } from '@/lib/sales/payment-kind'
import { computeSaleTotals } from '@/lib/sales/totals'
import { cn } from '@/lib/utils'

type WarehouseOption = {
  id: string
  name: string
  code: string
  is_default: boolean
}

type Props = {
  warehouses: WarehouseOption[]
  registers: PosRegister[]
  customers: OptiCustomerOption[]
  paymentMethods: PaymentMethodOption[]
  feeTypes: FeeTypeListItem[]
  canWrite: boolean
  posConfig: PosTerminalPublicConfig
  /** Táblás anyag keresés / chip — lapszab + page entitlement. */
  canSheet?: boolean
  /** Szálas / munkalap keresés / chip. */
  canLinear?: boolean
  /** pda_pos addon + `/pos/pda` page — PDA gomb. Ki → gomb nincs. */
  hasPdaPos?: boolean
  /** Készlet oszlop / hiányszöveg / stock-first — csak készlet page joggal. */
  showStockUi?: boolean
  /** „Ügyfélrendelés” link zero stocknál. */
  showCustomerOrderLink?: boolean
  /** Értékesítés detail / új eladás linkek. */
  canOpenSales?: boolean
  /** Kilépés cél (értékesítések vagy home). */
  exitHref?: string
  /** Számla a fizetésnél — csak `/beallitasok/szamlazas` joggal. */
  canInvoice?: boolean
}

function isCardPaymentMethodName(name: string) {
  const n = name.toLowerCase()
  return (
    n.includes('kártya') ||
    n.includes('kartya') ||
    n.includes('card') ||
    n.includes('bankkártya') ||
    n.includes('bankkartya')
  )
}

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return el.isContentEditable
}

function formatOnHand(n: number) {
  if (Number.isInteger(n)) return String(n)
  return n.toLocaleString('hu-HU', { maximumFractionDigits: 3 })
}

function cartKeyFromHit(hit: SaleProductSearchItem) {
  return saleLineCartKey({
    kind: hit.kind ?? 'product',
    accessoryId: hit.kind === 'product' || !hit.kind ? hit.id : null,
    sheetMaterialId: hit.kind === 'sheet_material' ? hit.id : null,
    linearMaterialId: hit.kind === 'linear_material' ? hit.id : null,
    id: hit.id
  })
}

function catalogToLine(
  hit: SaleProductSearchItem,
  quantity = 1
): PosCartLine {
  const kind = hit.kind ?? 'product'
  const taxPct = Number(hit.tax_rate_percent ?? 0)
  const gross = saleItemShelfGross(hit)
  const qty = isMaterialSaleKind(kind)
    ? Math.max(0.1, Math.round(quantity * 10) / 10)
    : Math.max(1, quantity)
  return {
    kind,
    accessoryId: kind === 'product' ? hit.id : null,
    sheetMaterialId: kind === 'sheet_material' ? hit.id : null,
    linearMaterialId: kind === 'linear_material' ? hit.id : null,
    name: hit.name,
    sku: hit.sku,
    unitShortform: hit.unit_shortform,
    quantity: qty,
    unitPriceGross: gross,
    taxPercent: taxPct,
    discountPercentage: 0,
    onHand: hit.on_hand,
    areaOrLengthFactor: hit.area_or_length_factor ?? null,
    stockUnit: hit.stock_unit ?? null
  }
}

export function PosClient({
  warehouses,
  registers,
  customers: initialCustomers,
  paymentMethods,
  feeTypes,
  canWrite,
  posConfig: initialPosConfig,
  canSheet = false,
  canLinear = false,
  hasPdaPos = false,
  showStockUi = false,
  showCustomerOrderLink = false,
  canOpenSales = false,
  exitHref = '/home',
  canInvoice = false
}: Props) {
  const hasMaterials = canSheet || canLinear
  const router = useRouter()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const [posConfig, setPosConfig] =
    useState<PosTerminalPublicConfig>(initialPosConfig)
  const allowInvoiceUi = canInvoice && posConfig.showInvoiceButton

  useEffect(() => {
    setPosConfig(initialPosConfig)
  }, [initialPosConfig])

  const maxDisc = posConfig.maxDiscountPercent
  const allowCashPay = posConfig.allowCash
  const allowCardPay = posConfig.allowCard
  const allowSplitPay = posConfig.allowSplit
  const discountsEnabled = maxDisc > 0

  const defaultWh =
    warehouses.find((w) => w.is_default)?.id ?? warehouses[0]?.id ?? ''

  const [hydrated, setHydrated] = useState(false)
  const [warehouseId, setWarehouseId] = useState(defaultWh)
  const [registerId, setRegisterId] = useState('')
  const [openShiftId, setOpenShiftId] = useState<string | null>(null)
  const [shiftLoading, setShiftLoading] = useState(true)
  const [closeOpen, setCloseOpen] = useState(false)
  const [cashMoveOpen, setCashMoveOpen] = useState(false)
  const [held, setHeld] = useState<PosHeldCart | null>(null)
  const [clearCartConfirmOpen, setClearCartConfirmOpen] = useState(false)
  const [recallOverwriteOpen, setRecallOverwriteOpen] = useState(false)
  const [discardHeldOpen, setDiscardHeldOpen] = useState(false)
  const [closeHeldWarnOpen, setCloseHeldWarnOpen] = useState(false)
  const [returnCartWarnOpen, setReturnCartWarnOpen] = useState(false)
  const [cashMoveKind, setCashMoveKind] = useState<'in' | 'out'>('out')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [customers, setCustomers] = useState(initialCustomers)
  const [customerId, setCustomerId] = useState('')
  const [wantInvoice, setWantInvoice] = useState(false)
  const [billing, setBilling] = useState<DocumentBillingState>(
    EMPTY_DOCUMENT_BILLING
  )
  const [invoiceOpen, setInvoiceOpen] = useState(false)
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false)
  const [feeDialogOpen, setFeeDialogOpen] = useState(false)
  const [returnSearchOpen, setReturnSearchOpen] = useState(false)
  const [lines, setLines] = useState<PosCartLine[]>([])
  const [fees, setFees] = useState<PosFeeLine[]>([])
  const [globalDiscPct, setGlobalDiscPct] = useState(0)
  const [highlightId, setHighlightId] = useState<string | null>(null)
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const [discOpen, setDiscOpen] = useState(false)

  const [searchQ, setSearchQ] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchHits, setSearchHits] = useState<SaleProductSearchItem[]>([])
  const [selectedSearchIndex, setSelectedSearchIndex] = useState(0)
  const [stockFirst, setStockFirst] = useState(true)
  const [searchKind, setSearchKind] = useState<
    'all' | 'product' | 'sheet_material' | 'linear_material'
  >('all')
  const [qtyDialogHit, setQtyDialogHit] =
    useState<SaleProductSearchItem | null>(null)
  const [missContext, setMissContext] =
    useState<PosMissProductContext | null>(null)
  const [quickHits, setQuickHits] = useState<SaleProductSearchItem[]>([])
  const [quickLoading, setQuickLoading] = useState(false)
  const [quickReloadKey, setQuickReloadKey] = useState(0)
  const [recentEntries, setRecentEntries] = useState<PosRecentEntry[]>([])
  const [frequentHits, setFrequentHits] = useState<SaleProductSearchItem[]>([])
  const [mfrChips, setMfrChips] = useState<PosManufacturerChip[]>([])
  const { touch, setTouch } = usePosTouchMode()
  const wide = usePosWideLayout()
  const [pane, setPane] = useState<'catalog' | 'cart'>('catalog')
  const [moreOpen, setMoreOpen] = useState(false)
  const [flashQuickId, setFlashQuickId] = useState<string | null>(null)
  const [settingsSection, setSettingsSection] = useState<
    'pay' | 'sale' | 'card' | 'quick' | 'aliases' | undefined
  >(undefined)
  const moreWrapRef = useRef<HTMLDivElement>(null)

  const [editingField, setEditingField] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [flash, setFlash] = useState<PosFlash | null>(null)
  const [todayPosSales, setTodayPosSales] = useState<number | null>(null)
  const [weekPosSales, setWeekPosSales] = useState<number | null>(null)
  const [monthPosSales, setMonthPosSales] = useState<number | null>(null)
  const [dailyPosGoal, setDailyPosGoal] = useState(60)
  const goalCelebratedKey = useRef<string | null>(null)
  const [handoffInboxOpen, setHandoffInboxOpen] = useState(false)
  const [handoffOpenCount, setHandoffOpenCount] = useState(0)
  const [invoiceRetryPending, startInvoiceRetry] = useTransition()
  const [pendingPayMode, setPendingPayMode] = useState<PosPayMode | null>(null)

  const searchRef = useRef<HTMLInputElement>(null)
  const searchWrapRef = useRef<HTMLDivElement>(null)
  const searchResultsRef = useRef<HTMLDivElement>(null)
  const searchReqId = useRef(0)
  const scanLock = useRef(false)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cashMethod = paymentMethods.find((p) =>
    isCashPaymentMethodName(p.name)
  )
  const cardMethod = paymentMethods.find((p) =>
    isCardPaymentMethodName(p.name)
  )
  const showCashPay = Boolean(cashMethod && allowCashPay)
  const showCardPay = Boolean(cardMethod && allowCardPay)
  const showSplitPay = Boolean(
    cashMethod && cardMethod && allowSplitPay
  )
  const payButtonCount =
    (showCashPay ? 1 : 0) + (showCardPay ? 1 : 0) + (showSplitPay ? 1 : 0)

  const applyCashRound = pendingPayMode === 'cash'

  const totals = useMemo(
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
        applyCashRound
      }),
    [lines, fees, globalDiscPct, applyCashRound]
  )

  const selectedCustomer = customers.find((c) => c.id === customerId)
  const overstock = showStockUi
    ? lines.filter(
        (l) => l.onHand != null && l.quantity > l.onHand + 0.0001
      )
    : []

  const warehouseOptions = useMemo(
    () =>
      warehouses.map((w) => ({
        value: w.id,
        label: w.name,
        hint: w.code
      })),
    [warehouses]
  )

  const registersForWh = useMemo(
    () => registers.filter((r) => r.warehouse_id === warehouseId),
    [registers, warehouseId]
  )

  const registerOptions = useMemo(
    () =>
      registersForWh.map((r) => ({
        value: r.id,
        label: r.name,
        hint: r.code
      })),
    [registersForWh]
  )

  const selectedRegister = registersForWh.find((r) => r.id === registerId)
  const shiftLocked = Boolean(openShiftId)

  // Hydrate session
  useEffect(() => {
    const saved = loadPosSession()
    let nextWh = defaultWh
    if (
      saved?.warehouseId &&
      warehouses.some((w) => w.id === saved.warehouseId)
    ) {
      nextWh = saved.warehouseId
      setWarehouseId(saved.warehouseId)
    }
    const regs = registers.filter((r) => r.warehouse_id === nextWh)
    const preferred =
      (saved?.registerId && regs.find((r) => r.id === saved.registerId)?.id) ||
      regs.find((r) => r.is_default)?.id ||
      regs[0]?.id ||
      ''
    setRegisterId(preferred)
    if (saved) {
      if (saved.customerId) setCustomerId(saved.customerId)
      setLines(saved.lines)
      setFees(saved.fees)
      setGlobalDiscPct(saved.globalDiscPct)
    }
    const parked = loadPosHeldCart()
    if (
      parked &&
      heldCartMatchesRegister(parked, nextWh, preferred)
    ) {
      setHeld(parked)
    } else if (parked) {
      clearPosHeldCart()
      setHeld(null)
    }
    setHydrated(true)
  }, [warehouses, registers, defaultWh])

  // Session restore: ügyfél chip, ha nincs a seed 25-ben
  useEffect(() => {
    if (!hydrated || !customerId) return
    if (customers.some((c) => c.id === customerId)) return
    let cancelled = false
    void fetch(
      `/api/customers/search?id=${encodeURIComponent(customerId)}`,
      { credentials: 'same-origin' }
    )
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as { rows?: OptiCustomerOption[] }
        const row = data.rows?.[0]
        if (!row || cancelled) return
        setCustomers((prev) =>
          prev.some((x) => x.id === row.id) ? prev : [row, ...prev]
        )
      })
      .catch(() => {
        /* ignore — chip nélkül is megy a customerId a checkoutba */
      })
    return () => {
      cancelled = true
    }
  }, [hydrated, customerId, customers])

  // Deep link: /pos?beallitasok=1
  useEffect(() => {
    if (searchParams.get('beallitasok') !== '1') return
    setSettingsOpen(true)
    const next = new URLSearchParams(searchParams.toString())
    next.delete('beallitasok')
    const q = next.toString()
    router.replace(q ? `/pos?${q}` : '/pos', { scroll: false })
  }, [searchParams, router])

  // Keep register valid for warehouse
  useEffect(() => {
    if (!hydrated) return
    if (registersForWh.some((r) => r.id === registerId)) return
    const next =
      registersForWh.find((r) => r.is_default)?.id ??
      registersForWh[0]?.id ??
      ''
    setRegisterId(next)
  }, [hydrated, registersForWh, registerId])

  const applyTodayProgress = useCallback(
    (input: {
      salesCount: number
      weekSalesCount: number
      monthSalesCount: number
      dailyTarget: number
    }) => {
      setDailyPosGoal(input.dailyTarget)
      setWeekPosSales(input.weekSalesCount)
      setMonthPosSales(input.monthSalesCount)
      setTodayPosSales((prev) => {
        const next = input.salesCount
        const dayKey = new Date().toISOString().slice(0, 10)
        const celebKey = `${dayKey}:${input.dailyTarget}`
        if (
          next >= input.dailyTarget &&
          (prev == null || prev < input.dailyTarget) &&
          goalCelebratedKey.current !== celebKey
        ) {
          goalCelebratedKey.current = celebKey
          toast.success(
            `Napi cél megvan! ${next}/${input.dailyTarget} POS eladás`
          )
        }
        return next
      })
    },
    []
  )

  const refreshTodayProgress = useCallback(() => {
    void loadPosTodayProgressAction().then((res) => {
      if (!res.ok) return
      applyTodayProgress({
        salesCount: res.salesCount,
        weekSalesCount: res.weekSalesCount,
        monthSalesCount: res.monthSalesCount,
        dailyTarget: res.dailyTarget
      })
    })
  }, [applyTodayProgress])

  // Lean bootstrap: shift+catalog+chips first (blocking); progress deferred
  useEffect(() => {
    if (!hydrated || !registerId) {
      setOpenShiftId(null)
      setShiftLoading(false)
      return
    }
    const ac = new AbortController()
    let cancelled = false
    setShiftLoading(true)
    setQuickLoading(true)
    void fetchPosBootstrap({
      warehouseId,
      registerId,
      include: 'shift,catalog,chips',
      signal: ac.signal
    })
      .then((r) => {
        if (cancelled) return
        setShiftLoading(false)
        setQuickLoading(false)
        if (!r.ok) {
          setFlash({ kind: 'error', message: r.message })
          setOpenShiftId(null)
          setQuickHits([])
          setFrequentHits([])
          return
        }
        setOpenShiftId(r.shift?.id ?? null)
        setQuickHits(r.quick)
        setFrequentHits(r.frequent)
        setMfrChips(r.chips)
        // Soft KPI — ne blokkolja a pult UI-t
        void fetchPosBootstrap({
          warehouseId,
          registerId,
          include: 'progress',
          signal: ac.signal
        }).then((prog) => {
          if (cancelled || !prog.ok || !prog.progress) return
          applyTodayProgress({
            salesCount: prog.progress.salesCount,
            weekSalesCount: prog.progress.weekSalesCount,
            monthSalesCount: prog.progress.monthSalesCount,
            dailyTarget: prog.progress.dailyTarget
          })
        })
      })
      .catch((err: unknown) => {
        if (cancelled || ac.signal.aborted) return
        setShiftLoading(false)
        setQuickLoading(false)
        const msg =
          err instanceof Error ? err.message : 'Nem sikerült a POS betöltés.'
        setFlash({ kind: 'error', message: msg })
        setOpenShiftId(null)
      })
    return () => {
      cancelled = true
      ac.abort()
    }
  }, [hydrated, registerId, warehouseId, applyTodayProgress])

  // Settings mentés után: csak katalógus tile-ok (shift érintetlen)
  useEffect(() => {
    if (!hydrated || !warehouseId || !registerId || quickReloadKey === 0) return
    const ac = new AbortController()
    let cancelled = false
    setQuickLoading(true)
    void fetchPosBootstrap({
      warehouseId,
      registerId,
      include: 'catalog',
      signal: ac.signal
    })
      .then((r) => {
        if (cancelled) return
        setQuickLoading(false)
        if (!r.ok) return
        setQuickHits(r.quick)
        setFrequentHits(r.frequent)
      })
      .catch(() => {
        if (cancelled || ac.signal.aborted) return
        setQuickLoading(false)
      })
    return () => {
      cancelled = true
      ac.abort()
    }
  }, [quickReloadKey, hydrated, warehouseId, registerId])

  // PDA handoff badge — only when addon on (külön path, ritka poll)
  useEffect(() => {
    if (!hasPdaPos || !hydrated) {
      setHandoffOpenCount(0)
      return
    }
    let cancelled = false
    const tick = () => {
      void countOpenPosCartHandoffsAction().then((r) => {
        if (cancelled || !r.ok) return
        setHandoffOpenCount(r.count)
      })
    }
    tick()
    const id = window.setInterval(tick, 30_000)
    return () => {
      cancelled = true
      window.clearInterval(id)
    }
  }, [hasPdaPos, hydrated, handoffInboxOpen])

  useEffect(() => {
    if (!hydrated) return
    savePosSession({
      warehouseId,
      registerId,
      customerId,
      lines,
      fees,
      globalDiscPct
    })
  }, [
    hydrated,
    warehouseId,
    registerId,
    customerId,
    lines,
    fees,
    globalDiscPct
  ])

  function changeWarehouse(next: string) {
    if (shiftLocked) {
      setFlash({
        kind: 'error',
        message: 'Nyitott műszak mellett nem válthatsz raktárat. Zárd le előbb.'
      })
      return
    }
    if (next !== warehouseId) clearPosBarcodeCache()
    setWarehouseId(next)
  }

  function changeRegister(next: string) {
    if (shiftLocked) {
      setFlash({
        kind: 'error',
        message: 'Nyitott műszak mellett nem válthatsz pénztárat. Zárd le előbb.'
      })
      return
    }
    setRegisterId(next)
  }

  const trapEnabled =
    !editingField &&
    !confirmOpen &&
    !returnSearchOpen &&
    !feeDialogOpen &&
    !invoiceOpen &&
    !quickCustomerOpen &&
    !cashMoveOpen &&
    !closeOpen &&
    !settingsOpen

  /** Trap soft-reclaim; no-op placeholder a meglévő blur/close hívásokhoz. */
  function clearActiveCart() {
    setLines([])
    setFees([])
    setGlobalDiscPct(0)
    setCustomerId('')
    setWantInvoice(false)
    setBilling(EMPTY_DOCUMENT_BILLING)
    setExpandedIds(new Set())
    setDiscOpen(false)
  }

  function parkActiveCart() {
    if (isPosCartEmpty(lines, fees)) return
    if (loadPosHeldCart()) {
      setFlash({
        kind: 'error',
        message: 'Már van parkolt kosár — hívd vissza vagy töröld.'
      })
      return
    }
    if (confirmOpen || qtyDialogHit || missContext) {
      setFlash({
        kind: 'error',
        message: 'Zárd be a nyitott ablakot, majd parkold a kosarat.'
      })
      return
    }
    const custName =
      customers.find((c) => c.id === customerId)?.name?.trim() || null
    const next = activeCartToHeld(
      {
        warehouseId,
        registerId,
        customerId,
        lines,
        fees,
        globalDiscPct
      },
      custName
    )
    if (!next) return
    if (!savePosHeldCart(next)) {
      setFlash({
        kind: 'error',
        message: 'Nem sikerült félretenni a kosarat (tároló tele?).'
      })
      return
    }
    clearActiveCart()
    setHeld(next)
    toast.success(
      `Kosár félretéve · ${heldCartItemCount(next)} tétel · ${formatMoneyFt(heldCartDue(next))} Ft`
    )
    focusBarcode()
  }

  function applyHeldToActive(parked: PosHeldCart) {
    setWarehouseId(parked.warehouseId)
    if (parked.registerId) setRegisterId(parked.registerId)
    setCustomerId(parked.customerId)
    setLines(parked.lines)
    setFees(parked.fees)
    setGlobalDiscPct(parked.globalDiscPct)
    clearPosHeldCart()
    setHeld(null)
    toast.success('Parkolt kosár visszahívva.')
    if (!wide) setPane('cart')
    focusBarcode()
  }

  function recallHeldCart() {
    const parked = loadPosHeldCart()
    if (!parked) {
      setHeld(null)
      return
    }
    if (!heldCartMatchesRegister(parked, warehouseId, registerId)) {
      clearPosHeldCart()
      setHeld(null)
      setFlash({
        kind: 'error',
        message: 'A parkolt kosár másik pénztárhoz tartozik — törölve.'
      })
      return
    }
    if (!isPosCartEmpty(lines, fees)) {
      setRecallOverwriteOpen(true)
      return
    }
    applyHeldToActive(parked)
  }

  function focusBarcode() {
    setEditingField(false)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (
        confirmOpen ||
        returnSearchOpen ||
        feeDialogOpen ||
        invoiceOpen ||
        quickCustomerOpen ||
        cashMoveOpen ||
        closeOpen ||
        settingsOpen
      ) {
        return
      }
      if (e.key === 'F2' || e.key === 'F3') {
        e.preventDefault()
        searchRef.current?.focus()
        setEditingField(true)
        return
      }
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTypingTarget(e.target)
      ) {
        e.preventDefault()
        searchRef.current?.focus()
        setEditingField(true)
        return
      }
      if (e.key === 'F4') {
        if (isTypingTarget(e.target)) return
        e.preventDefault()
        if (allowCashPay) openPay('cash')
        return
      }
      if (e.key === 'F5') {
        if (isTypingTarget(e.target)) return
        e.preventDefault()
        if (allowCardPay) openPay('card')
        return
      }
      if (
        (e.key === '+' || e.key === '-') &&
        !isTypingTarget(e.target) &&
        lines.length > 0
      ) {
        e.preventDefault()
        const last = lines[lines.length - 1]
        if (!last) return
        const lastKey = saleLineCartKey(last)
        const step = isMaterialSaleKind(last.kind) ? 0.1 : 1
        const delta = e.key === '+' ? step : -step
        setLines((prev) =>
          prev
            .map((l) =>
              saleLineCartKey(l) === lastKey
                ? {
                    ...l,
                    quantity: isMaterialSaleKind(l.kind)
                      ? Math.round(Math.max(0, l.quantity + delta) * 10) / 10
                      : Math.max(0, l.quantity + delta)
                  }
                : l
            )
            .filter((l) => l.quantity > 0)
        )
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    confirmOpen,
    returnSearchOpen,
    feeDialogOpen,
    invoiceOpen,
    quickCustomerOpen,
    cashMoveOpen,
    closeOpen,
    settingsOpen,
    lines,
    canWrite,
    openShiftId,
    registerId,
    cashMethod,
    cardMethod,
    wantInvoice,
    billing,
    allowCashPay,
    allowCardPay,
    allowSplitPay,
    overstock.length,
    posConfig.requireCustomer,
    posConfig.stockPolicy,
    customerId
  ])

  // Cap discounts when max policy changes
  useEffect(() => {
    if (globalDiscPct > maxDisc) setGlobalDiscPct(maxDisc)
    setLines((prev) =>
      prev.map((l) =>
        l.discountPercentage > maxDisc
          ? { ...l, discountPercentage: maxDisc }
          : l
      )
    )
  }, [maxDisc]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const t = e.target as Node
      const el = e.target as HTMLElement | null
      // MenuSelect lista portál a body-n — ne zárjuk be a pickert a választás előtt
      const inMenuSelect = Boolean(el?.closest?.('[data-menu-select]'))
      if (
        !searchWrapRef.current?.contains(t) &&
        !searchResultsRef.current?.contains(t) &&
        !inMenuSelect
      ) {
        setSearchOpen(false)
      }
      if (!moreWrapRef.current?.contains(t)) {
        setMoreOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const raw = window.localStorage.getItem('modul-pos-stock-first')
    if (raw === '0') setStockFirst(false)
    if (raw === '1') setStockFirst(true)
  }, [])

  // Gépelés = typeahead. Query változáskor azonnal töröljük a sticky listát,
  // különben Enter a régi találatot rakja kosárba (vonalkód scan race).
  // Alfanumerikus CODE128 / EAN-13: exact preview (lookup), ne fuzzy.
  // Tiszta szám SKU (4–12): typeahead + exact — Mindnél is (search-policy).
  // 3 jegyű tábla stub (312): anyag; ≥4 digit: termék + anyag.
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current)
    const q = searchQ.trim()
    // Invalidate in-flight + ne ragadjon régi hit Enterre
    searchReqId.current += 1
    setSearchHits([])
    setSelectedSearchIndex(0)
    const sheetCodeQ =
      canSheet &&
      isSheetMachineCodeQuery(q) &&
      searchKind !== 'product' &&
      searchKind !== 'linear_material'
    const minLen = searchMinLength({ q, sheetCodeActive: sheetCodeQ })
    if (q.length < minLen || !warehouseId) {
      setSearching(false)
      return
    }
    const skuTyped = isSkuTypeaheadQuery(q)
    const exactPreviewOnly = isBarcodeExactPreviewOnly(q, sheetCodeQ)
    // EAN-13 / alfanumerikus (DT-CZ…): ne fuzzy — exact preview lent.
    if (exactPreviewOnly) {
      setSearching(false)
      setSearchOpen(false)
      if (q.length >= 6) {
        const reqId = searchReqId.current
        searchTimer.current = setTimeout(() => {
          setSearching(true)
          void fetchPosBarcodeLookupCached(q, warehouseId).then((res) => {
            if (reqId !== searchReqId.current) return
            setSearching(false)
            if (res.ok) {
              setSearchHits([res.product])
              setSearchOpen(true)
              setSelectedSearchIndex(0)
            } else {
              // Részleges CODE128: ne zero-hit panik gépelés közben
              setSearchHits([])
              if (
                shouldShowTypingMissEmpty({
                  q,
                  exactMiss: true,
                  sheetCodeActive: sheetCodeQ
                })
              ) {
                setSearchOpen(false)
              }
            }
          })
        }, 180)
      }
      return () => {
        if (searchTimer.current) clearTimeout(searchTimer.current)
      }
    }
    const includeMaterials =
      hasMaterials &&
      ((searchKind === 'sheet_material' && canSheet) ||
        (searchKind === 'linear_material' && canLinear) ||
        ((searchKind === 'all' || searchKind === 'product') &&
          (q.length >= 4 || sheetCodeQ) &&
          hasMaterials))
    searchTimer.current = setTimeout(() => {
      const reqId = ++searchReqId.current
      setSearching(true)
      const typeahead = searchPosProductsClient(q, warehouseId, {
        inStockOnly: false,
        stockFirst: showStockUi ? stockFirst : false,
        kind: searchKind,
        includeMaterials
      })
      // SKU: parallel exact — ha a fuzzy üres, lookup mégis megtalálja.
      const exact =
        skuTyped || looksLikeBarcode(q)
          ? fetchPosBarcodeLookupCached(q, warehouseId)
          : Promise.resolve(null)
      void Promise.all([typeahead, exact]).then(([res, exactRes]) => {
        if (reqId !== searchReqId.current) return
        setSearching(false)
        const rows = res.ok ? res.rows : []
        const exactHit =
          exactRes && exactRes.ok ? exactRes.product : null
        // Odoo-style: hosszú exact → ne fuzzy zaj
        const merged = mergeExactAndFuzzyHits(q, rows, exactHit).filter(
          (hit) => {
            if (hit.kind === 'sheet_material') return canSheet
            if (hit.kind === 'linear_material') return canLinear
            return true
          }
        )
        if (merged.length > 0) {
          setSearchHits(merged)
          setSearchOpen(true)
          setSelectedSearchIndex(0)
        } else {
          setSearchHits([])
        }
      })
    }, 200)
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current)
    }
  }, [
    searchQ,
    warehouseId,
    stockFirst,
    searchKind,
    canSheet,
    canLinear,
    hasMaterials,
    showStockUi
  ])

  useEffect(() => {
    if (searchKind === 'sheet_material' && !canSheet) setSearchKind('all')
    else if (searchKind === 'linear_material' && !canLinear) setSearchKind('all')
    else if (!hasMaterials && searchKind !== 'all' && searchKind !== 'product') {
      setSearchKind('all')
    }
  }, [canSheet, canLinear, hasMaterials, searchKind])

  useEffect(() => {
    if (allowInvoiceUi) return
    setWantInvoice(false)
    setBilling(EMPTY_DOCUMENT_BILLING)
    setInvoiceOpen(false)
  }, [allowInvoiceUi])

  useEffect(() => {
    setRecentEntries(loadPosRecents(warehouseId || 't', registerId || 'r'))
  }, [warehouseId, registerId])

  function applyHandoffClaim(
    result: HandoffClaimResult,
    mode: 'replace' | 'merge'
  ) {
    if (result.warehouseId && result.warehouseId !== warehouseId) {
      setWarehouseId(result.warehouseId)
    }
    if (result.customerId) {
      setCustomerId(result.customerId)
    }
    if (mode === 'replace') {
      setLines(result.lines)
      setFees([])
    } else {
      setLines((prev) => {
        const next = [...prev]
        for (const incoming of result.lines) {
          const key = saleLineCartKey(incoming)
          const idx = next.findIndex((l) => saleLineCartKey(l) === key)
          if (idx >= 0) {
            const row = next[idx]!
            next[idx] = {
              ...row,
              quantity: isMaterialSaleKind(row.kind)
                ? Math.round((row.quantity + incoming.quantity) * 10) / 10
                : row.quantity + incoming.quantity
            }
          } else {
            next.push(incoming)
          }
        }
        return next
      })
    }
    setHandoffOpenCount((c) => Math.max(0, c - 1))
    if (!wide) setPane('cart')
    toast.success(`Átvéve · ${result.code}`)
  }

  function rememberPick(hit: SaleProductSearchItem) {
    if ((hit.kind ?? 'product') !== 'product') return
    const next = pushPosRecent(warehouseId || 't', registerId || 'r', hit)
    setRecentEntries(next)
    if (searchQ.trim()) {
      void logPosSearchEventAction({
        warehouseId,
        registerId: registerId || null,
        q: searchQ.trim(),
        hitCount: searchHits.length,
        pickedAccessoryId: hit.id
      })
    }
  }

  function addOrBump(
    hit: SaleProductSearchItem,
    quantity?: number,
    source: PosScanSource = 'typeahead'
  ) {
    const kind = hit.kind ?? 'product'
    if (isMaterialSaleKind(kind) && quantity == null) {
      if (!(hit.price_net > 0)) {
        setFlash({ kind: 'error', message: 'Nincs eladási ár ehhez az anyaghoz.' })
        return
      }
      setQtyDialogHit(hit)
      setSearchOpen(false)
      return
    }

    const addQty =
      quantity != null
        ? quantity
        : isMaterialSaleKind(kind)
          ? 0.1
          : 1
    const key = cartKeyFromHit(hit)

    setLines((prev) => {
      const existing = prev.find((l) => saleLineCartKey(l) === key)
      if (existing) {
        return prev.map((l) =>
          saleLineCartKey(l) === key
            ? {
                ...l,
                quantity: isMaterialSaleKind(kind)
                  ? Math.round((l.quantity + addQty) * 10) / 10
                  : l.quantity + addQty,
                onHand: hit.on_hand
              }
            : l
        )
      }
      return [...prev, catalogToLine(hit, addQty)]
    })
    rememberPick(hit)
    if ((hit.kind ?? 'product') === 'product') {
      void logPosScanEventAction({
        warehouseId,
        registerId: registerId || null,
        shiftId: openShiftId,
        source,
        accessoryId: hit.id
      })
    }
    setFlash(null)
    setHighlightId(key)
    setTimeout(() => setHighlightId(null), 600)
  }

  const recentHits = useMemo(
    () => recentEntries.map(recentToSearchItem),
    [recentEntries]
  )

  const frequentFiltered = useMemo(() => {
    const skip = new Set([
      ...quickHits.map((h) => h.id),
      ...recentHits.map((h) => h.id)
    ])
    return frequentHits.filter((h) => !skip.has(h.id)).slice(0, 8)
  }, [frequentHits, quickHits, recentHits])

  function undoBarcodeBump(hit: SaleProductSearchItem, addQty: number) {
    const key = cartKeyFromHit(hit)
    setLines((prev) => {
      const existing = prev.find((l) => saleLineCartKey(l) === key)
      if (!existing) return prev
      const nextQty = isMaterialSaleKind(existing.kind)
        ? Math.round((existing.quantity - addQty) * 10) / 10
        : existing.quantity - addQty
      if (nextQty <= 0.0001) {
        return prev.filter((l) => saleLineCartKey(l) !== key)
      }
      return prev.map((l) =>
        saleLineCartKey(l) === key ? { ...l, quantity: nextQty } : l
      )
    })
  }

  function reconcileBarcodeLine(
    cached: SaleProductSearchItem,
    fresh: SaleProductSearchItem,
    addedQty: number
  ) {
    const key = cartKeyFromHit(cached)
    if (cached.id !== fresh.id) {
      undoBarcodeBump(cached, addedQty)
      addOrBump(fresh, addedQty, 'barcode')
      return
    }
    setLines((prev) =>
      prev.map((l) => {
        if (saleLineCartKey(l) !== key) return l
        const gross = saleItemShelfGross(fresh)
        return {
          ...l,
          name: fresh.name,
          sku: fresh.sku,
          unitPriceGross: gross,
          taxPercent: Number(fresh.tax_rate_percent ?? l.taxPercent),
          onHand: fresh.on_hand
        }
      })
    )
  }

  /** Exact barcode lookup. true = kosárba került; missnél a kézi query marad. */
  async function runBarcodeScan(raw: string): Promise<boolean> {
    if (!warehouseId || scanLock.current) return false
    const { normalized, raw: trimmed } = prepareBarcodeQuery(raw)
    const code = normalized || trimmed
    if (!code) return false

    const cached = peekPosBarcodeCache(code, warehouseId)
    if (cached) {
      const addQty = 1
      addOrBump(cached, undefined, 'barcode')
      // Background reconcile — typeahead path untouched
      void fetchPosBarcodeLookupCached(code, warehouseId).then((res) => {
        if (!res.ok) {
          undoBarcodeBump(cached, addQty)
          forgetPosBarcodeHit(code, warehouseId)
          if (
            res.notFound &&
            canWrite &&
            posConfig.allowPosQuickCreate !== false
          ) {
            setFlash(null)
            setMissContext({
              query: raw.trim() || code,
              barcode: code,
              reason: 'barcode'
            })
            return
          }
          setFlash({
            kind: 'error',
            message: res.message || 'Vonalkód érvénytelen.'
          })
          return
        }
        reconcileBarcodeLine(cached, res.product, addQty)
      })
      return true
    }

    scanLock.current = true
    try {
      const res = await fetchPosBarcodeLookupCached(code, warehouseId)
      if (!res.ok) {
        if (
          res.notFound &&
          canWrite &&
          posConfig.allowPosQuickCreate !== false
        ) {
          setFlash(null)
          setMissContext({
            query: raw.trim() || code,
            barcode: code,
            reason: 'barcode'
          })
          return false
        }
        setFlash({ kind: 'error', message: res.message })
        return false
      }
      addOrBump(res.product, undefined, 'barcode')
      return true
    } finally {
      scanLock.current = false
    }
  }

  function openMissFromSearch() {
    if (!canWrite || posConfig.allowPosQuickCreate === false) return
    const q = searchQ.trim()
    if (!q) return
    const code = looksLikeBarcode(q)
      ? prepareBarcodeQuery(q).normalized || prepareBarcodeQuery(q).raw
      : null
    setMissContext({
      query: q,
      barcode: code,
      reason: code ? 'barcode' : 'search'
    })
  }

  function openNewProduct() {
    if (!canWrite || posConfig.allowPosQuickCreate === false) return
    setMissContext({
      query: '',
      barcode: null,
      reason: 'search',
      startAt: 'create'
    })
  }

  function openPay(mode: PosPayMode) {
    if (!canWrite) return
    if (!wide) setPane('cart')
    if (!openShiftId || !registerId) {
      setFlash({ kind: 'error', message: 'Előbb nyiss műszakot.' })
      return
    }
    if (lines.length === 0 && fees.length === 0) {
      setFlash({ kind: 'error', message: 'Adj hozzá legalább egy terméket vagy díjat.' })
      return
    }
    if (lines.length === 0) {
      setFlash({
        kind: 'error',
        message: 'Díjhoz adj hozzá legalább egy terméket is.'
      })
      return
    }
    if (mode === 'cash' && !allowCashPay) {
      setFlash({ kind: 'error', message: 'A készpénz nincs engedélyezve.' })
      return
    }
    if (mode === 'card' && !allowCardPay) {
      setFlash({ kind: 'error', message: 'A kártya nincs engedélyezve.' })
      return
    }
    if (mode === 'split' && !allowSplitPay) {
      setFlash({ kind: 'error', message: 'A vegyes fizetés nincs engedélyezve.' })
      return
    }
    if (mode === 'cash' && !cashMethod) {
      setFlash({ kind: 'error', message: 'Nincs készpénz fizetési mód — Törzsadatok.' })
      return
    }
    if (mode === 'card' && !cardMethod) {
      setFlash({ kind: 'error', message: 'Nincs kártya fizetési mód — Törzsadatok.' })
      return
    }
    if (mode === 'split' && (!cashMethod || !cardMethod)) {
      setFlash({ kind: 'error', message: 'Vegyes fizetéshez kell készpénz és kártya mód.' })
      return
    }
    if (
      showStockUi &&
      posConfig.stockPolicy === 'block' &&
      overstock.length > 0
    ) {
      setFlash({
        kind: 'error',
        message: `Készlethiány miatt nem indítható (${overstock.length} tétel).`
      })
      return
    }
    setFlash(null)
    setPendingPayMode(mode)
    setConfirmOpen(true)
  }

  function handleConfirm(confirm: PosConfirmResult) {
    startTransition(async () => {
      const issueInvoice =
        allowInvoiceUi && wantInvoice && billingHasAny(billing)
      const hasCash = confirm.tenders.some((t) => t.kind === 'cash')
      const hasCard = confirm.tenders.some((t) => t.kind === 'card')
      const invoicePay: InvoicePaymentMethod =
        hasCard && !hasCash
          ? 'card'
          : hasCash && !hasCard
            ? 'cash'
            : hasCard
              ? 'card'
              : toInvoicePaymentMethod(
                  paymentMethods.find(
                    (m) => m.id === confirm.payments[0]?.paymentMethodId
                  )?.name
                )

      const dueSum = confirm.payments.reduce((s, p) => s + p.amount, 0)

      const result = await createSaleAction({
        warehouseId,
        customerId: customerId || null,
        channel: 'pos',
        note: confirm.noteSuffix,
        discountPercentage: globalDiscPct || 0,
        discountAmount: 0,
        posRegisterId: registerId,
        billing: issueInvoice ? billingToFormInput(billing) : undefined,
        items: lines.map((l) => {
          if (l.kind === 'sheet_material') {
            return {
              kind: 'sheet_material' as const,
              accessoryId: null,
              sheetMaterialId: l.sheetMaterialId!,
              linearMaterialId: null,
              quantity: l.quantity,
              unitPriceGross: l.unitPriceGross,
              discountPercentage: l.discountPercentage || 0,
              discountAmount: 0
            }
          }
          if (l.kind === 'linear_material') {
            return {
              kind: 'linear_material' as const,
              accessoryId: null,
              sheetMaterialId: null,
              linearMaterialId: l.linearMaterialId!,
              quantity: l.quantity,
              unitPriceGross: l.unitPriceGross,
              discountPercentage: l.discountPercentage || 0,
              discountAmount: 0
            }
          }
          return {
            kind: 'product' as const,
            accessoryId: l.accessoryId!,
            sheetMaterialId: null,
            linearMaterialId: null,
            quantity: l.quantity,
            unitPriceGross: l.unitPriceGross,
            discountPercentage: l.discountPercentage || 0,
            discountAmount: 0
          }
        }),
        fees: fees.map((f) => ({
          feeTypeId: f.feeTypeId,
          name: f.name,
          quantity: 1,
          unitPriceGross: Math.round(f.unitPriceGross),
          taxRatePercent: f.taxRatePercent
        })),
        payments: confirm.payments,
        fulfillNow: confirm.fulfillNow || confirm.payments.length === 0
      })

      if (!result.ok) {
        setFlash({ kind: 'error', message: result.message })
        setConfirmOpen(false)
        return
      }

      const payLabel = posPayLabelFromTenders(
        confirm.tenders.map((t) => t.kind)
      )
      const saleNumber = result.saleNumber ?? result.id

      if (issueInvoice && result.id) {
        const today = new Date().toISOString().slice(0, 10)
        const inv = await createSaleInvoiceAction({
          saleId: result.id,
          kind: 'normal',
          paymentMethod: invoicePay,
          dueDate: today,
          fulfillmentDate: today,
          sendEmail: false,
          markAsPaid: true
        })
        if (!inv.ok) {
          setFlash({
            kind: 'warning',
            saleId: result.id,
            saleNumber,
            dueHuf: dueSum,
            payLabel,
            invoiceFailed: true,
            invoicePay: invoicePay,
            invoiceError: inv.message,
            needsAeeHint: true
          })
        } else {
          setFlash({
            kind: 'success',
            saleId: result.id,
            saleNumber,
            dueHuf: dueSum,
            payLabel,
            invoiceNumber: inv.providerNumber,
            invoiceId: inv.invoiceId,
            needsAeeHint: false
          })
        }
      } else if (result.id) {
        setFlash({
          kind: 'success',
          saleId: result.id,
          saleNumber,
          dueHuf: dueSum,
          payLabel,
          needsAeeHint: true
        })
      }

      clearActiveCart()
      setConfirmOpen(false)
      setPendingPayMode(null)
      focusBarcode()
      setTodayPosSales((prev) => {
        const next = (prev ?? 0) + 1
        const dayKey = new Date().toISOString().slice(0, 10)
        const celebKey = `${dayKey}:${dailyPosGoal}`
        if (
          next >= dailyPosGoal &&
          (prev == null || prev < dailyPosGoal) &&
          goalCelebratedKey.current !== celebKey
        ) {
          goalCelebratedKey.current = celebKey
          toast.success(`Napi cél megvan! ${next}/${dailyPosGoal} POS eladás`)
        }
        return next
      })
      setWeekPosSales((prev) => (prev == null ? prev : prev + 1))
      setMonthPosSales((prev) => (prev == null ? prev : prev + 1))
      window.setTimeout(() => refreshTodayProgress(), 800)
      router.refresh()
    })
  }

  if (!canWrite) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-body text-ink-secondary">Nincs írási jogosultságod.</p>
      </div>
    )
  }

  if (warehouses.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-body text-warning-ink">
          Nincs aktív raktár. Előbb hozz létre egyet.
        </p>
      </div>
    )
  }

  if (registers.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="max-w-md text-center text-body text-warning-ink">
          Nincs pénztár ehhez a céghez. Hozz létre raktárat (automatikus
          Főpénztár), vagy kérj platform admin segítséget.
        </p>
      </div>
    )
  }

  if (!hydrated || shiftLoading) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center p-6">
        <p className="text-body text-ink-secondary">Betöltés…</p>
      </div>
    )
  }

  if (registersForWh.length === 0) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 p-6">
        <p className="text-body text-warning-ink">
          Ehhez a raktárhoz nincs pénztár.
        </p>
        {warehouses.length > 1 ? (
          <div className="w-[12rem]">
            <MenuSelect
              id="pos-wh-empty"
              value={warehouseId}
              onChange={changeWarehouse}
              allowEmpty={false}
              options={warehouseOptions}
            />
          </div>
        ) : null}
      </div>
    )
  }

  if (!openShiftId && registerId) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-app">
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-surface px-3 py-2">
          <span className="text-[13px] font-semibold text-ink">POS</span>
          {warehouses.length === 1 ? (
            <span className="rounded-md border border-border bg-subtle px-2 py-1 text-body text-ink">
              {warehouses[0]!.name}
            </span>
          ) : (
            <div className="w-[12rem]">
              <MenuSelect
                id="pos-wh-gate"
                value={warehouseId}
                onChange={changeWarehouse}
                allowEmpty={false}
                options={warehouseOptions}
              />
            </div>
          )}
          {registersForWh.length === 1 ? (
            <span className="rounded-md border border-border bg-subtle px-2 py-1 text-body text-ink">
              {registersForWh[0]!.name}
            </span>
          ) : (
            <div className="w-[12rem]">
              <MenuSelect
                id="pos-reg-gate"
                value={registerId}
                onChange={changeRegister}
                allowEmpty={false}
                options={registerOptions}
              />
            </div>
          )}
          <div className="ml-auto">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => router.push(exitHref)}
            >
              <LogOut className="size-3.5" aria-hidden />
              Kilépés
            </Button>
          </div>
        </header>
        <PosShiftGate
          registerId={registerId}
          registerName={selectedRegister?.name ?? 'Pénztár'}
          onOpened={(id) => setOpenShiftId(id)}
        />
      </div>
    )
  }

  const materialSearchChips: Array<{
    value: 'all' | 'product' | 'sheet_material' | 'linear_material'
    label: string
  }> = [{ value: 'all', label: 'Mind' }, { value: 'product', label: 'Termék' }]
  if (canSheet) materialSearchChips.push({ value: 'sheet_material', label: 'Tábla' })
  if (canLinear) {
    materialSearchChips.push({ value: 'linear_material', label: 'Munkalap' })
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-app">
      <BarcodeWedgeTrap
        enabled={trapEnabled && Boolean(warehouseId)}
        minLength={6}
        onScan={async (normalized, raw) => {
          const ok = await runBarcodeScan(normalized || raw)
          if (ok) {
            setSearchQ('')
            setSearchHits([])
            setSearchOpen(false)
          }
        }}
      />

      {flash ? (
        <PosFeedbackBar
          flash={flash}
          onDismiss={() => setFlash(null)}
          onOpenSale={
            canOpenSales
              ? (saleId) => router.push(`/ertekesitesek/${saleId}`)
              : undefined
          }
          invoiceRetryPending={invoiceRetryPending}
          onRetryInvoice={
            allowInvoiceUi &&
            flash.kind !== 'error' &&
            flash.invoiceFailed
              ? () => {
                  const pay = flash.invoicePay ?? 'cash'
                  const saleId = flash.saleId
                  const saleNumber = flash.saleNumber
                  const dueHuf = flash.dueHuf
                  const payLabel = flash.payLabel
                  startInvoiceRetry(async () => {
                    const today = new Date().toISOString().slice(0, 10)
                    const inv = await createSaleInvoiceAction({
                      saleId,
                      kind: 'normal',
                      paymentMethod: pay,
                      dueDate: today,
                      fulfillmentDate: today,
                      sendEmail: false,
                      markAsPaid: true
                    })
                    if (!inv.ok) {
                      setFlash({
                        kind: 'warning',
                        saleId,
                        saleNumber,
                        dueHuf,
                        payLabel,
                        invoiceFailed: true,
                        invoicePay: pay,
                        invoiceError: inv.message,
                        needsAeeHint: true
                      })
                      return
                    }
                    setFlash({
                      kind: 'success',
                      saleId,
                      saleNumber,
                      dueHuf,
                      payLabel,
                      invoiceNumber: inv.providerNumber,
                      invoiceId: inv.invoiceId,
                      needsAeeHint: false
                    })
                  })
                }
              : undefined
          }
        />
      ) : null}

      {!wide ? (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-border bg-surface px-3 py-2">
          <button
            type="button"
            className={cn(
              'min-h-11 flex-1 rounded-md border px-3 text-body font-medium',
              pane === 'catalog'
                ? 'border-ink bg-ink text-surface'
                : 'border-border bg-surface text-ink hover:bg-subtle'
            )}
            onClick={() => setPane('catalog')}
          >
            Termékek
          </button>
          <button
            type="button"
            className={cn(
              'min-h-11 flex-1 rounded-md border px-3 text-body font-medium',
              pane === 'cart'
                ? 'border-ink bg-ink text-surface'
                : 'border-border bg-surface text-ink hover:bg-subtle'
            )}
            onClick={() => setPane('cart')}
          >
            Kosár
            {lines.length + fees.length > 0
              ? ` (${lines.length + fees.length})`
              : ''}
          </button>
          <div ref={moreWrapRef} className="relative shrink-0">
            <Button
              type="button"
              variant="secondary"
              className="h-11 gap-1.5"
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              onClick={() => setMoreOpen((o) => !o)}
            >
              <MoreHorizontal className="size-4" aria-hidden />
              Több
            </Button>
            {moreOpen ? (
              <div
                role="menu"
                className="absolute right-0 z-40 mt-1 w-[14rem] rounded-md border border-border bg-surface p-1 shadow-md"
              >
                {todayPosSales != null ? (
                  <p
                    className="border-b border-border px-2.5 py-2 text-hint tabular-nums text-ink-secondary"
                    title={`Hét ${weekPosSales ?? '—'} · Hónap ${monthPosSales ?? '—'}`}
                  >
                    Mai cél{' '}
                    <span
                      className={cn(
                        'font-semibold',
                        todayPosSales >= dailyPosGoal
                          ? 'text-success-ink'
                          : 'text-ink'
                      )}
                    >
                      {todayPosSales}/{dailyPosGoal}
                      {todayPosSales >= dailyPosGoal ? ' ✓' : ''}
                    </span>
                  </p>
                ) : null}
                {warehouses.length > 1 || registersForWh.length > 1 ? (
                  <p className="border-b border-border px-2.5 py-2 text-hint text-ink-muted">
                    {[
                      warehouses.find((w) => w.id === warehouseId)?.name,
                      selectedRegister?.name
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                {canWrite && posConfig.allowPosQuickCreate !== false ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                    onClick={() => {
                      setMoreOpen(false)
                      openNewProduct()
                    }}
                  >
                    <Package className="size-3.5" aria-hidden />
                    Új termék
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                  onClick={() => {
                    setMoreOpen(false)
                    setSettingsSection(undefined)
                    setSettingsOpen(true)
                  }}
                >
                  <Settings className="size-3.5" aria-hidden />
                  Beállítások
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                  onClick={() => {
                    setMoreOpen(false)
                    setCashMoveKind('out')
                    setCashMoveOpen(true)
                  }}
                >
                  <Banknote className="size-3.5" aria-hidden />
                  KP feladás
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                  onClick={() => {
                    setMoreOpen(false)
                    setCashMoveKind('in')
                    setCashMoveOpen(true)
                  }}
                >
                  <Banknote className="size-3.5" aria-hidden />
                  KP betét
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                  onClick={() => {
                    setMoreOpen(false)
                    if (held) setCloseHeldWarnOpen(true)
                    else setCloseOpen(true)
                  }}
                >
                  Műszakzárás
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                  onClick={() => {
                    setTouch(!touch)
                    setMoreOpen(false)
                  }}
                >
                  {touch ? 'Sűrű (egér) mód' : 'Érintő mód'}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                  onClick={() => {
                    setMoreOpen(false)
                    router.push(exitHref)
                  }}
                >
                  <LogOut className="size-3.5" aria-hidden />
                  Kilépés
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        className={cn(
          'grid min-h-0 flex-1 gap-0',
          wide && 'lg:grid-cols-2'
        )}
      >
        {/* Search panel */}
        <section
          className={cn(
            'flex min-h-0 flex-col border-b border-border p-3 lg:border-b-0 lg:border-r',
            !wide && pane !== 'catalog' && 'hidden'
          )}
        >
          <div ref={searchWrapRef} className="relative shrink-0">
            <Search
              className={cn(
                'pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted',
                touch ? 'size-4' : 'size-3.5'
              )}
              aria-hidden
            />
            {searching ? (
              <span
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-hint text-ink-muted"
                aria-live="polite"
              >
                …
              </span>
            ) : null}
            <Input
              ref={searchRef}
              id="pos-search"
              value={searchQ}
              placeholder="Vonalkód / SKU / név…  (/ vagy F2)"
              className={cn('pl-8', touch && 'h-12 text-[16px]')}
              autoComplete="off"
              aria-busy={searching}
              onFocus={() => setEditingField(true)}
              onBlur={() => {
                window.setTimeout(() => {
                  const el = document.activeElement
                  if (searchWrapRef.current?.contains(el)) return
                  if (searchResultsRef.current?.contains(el)) return
                  if (isTypingTarget(el)) return
                  setEditingField(false)
                }, 120)
              }}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setSelectedSearchIndex((i) =>
                    Math.min(i + 1, Math.max(0, searchHits.length - 1))
                  )
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setSelectedSearchIndex((i) => Math.max(0, i - 1))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  const q = searchQ.trim()
                  // Exact barcode/SKU Enter — ne stale lista. 3 jegyű tábla stub → lista pick.
                  if (
                    shouldRunBarcodeEnter({
                      q,
                      hasLapszabaszat: canSheet,
                      searchKind
                    })
                  ) {
                    void runBarcodeScan(q).then((ok) => {
                      if (!ok) return
                      setSearchQ('')
                      setSearchHits([])
                      setSearchOpen(false)
                      setEditingField(false)
                      focusBarcode()
                    })
                    return
                  }
                  const hit =
                    searchHits.length === 1
                      ? searchHits[0]
                      : (searchHits[selectedSearchIndex] ?? searchHits[0])
                  if (hit) {
                    addOrBump(hit, undefined, 'typeahead')
                    setSearchQ('')
                    setSearchHits([])
                    setSearchOpen(false)
                    setEditingField(false)
                    focusBarcode()
                  }
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  setSearchQ('')
                  setSearchHits([])
                  setSearchOpen(false)
                  setEditingField(false)
                  focusBarcode()
                }
              }}
            />
          </div>

          {!searchQ.trim() && mfrChips.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {mfrChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={cn(
                    'rounded-md border border-border bg-surface text-hint text-ink-secondary hover:bg-subtle',
                    touch ? 'min-h-11 px-3 py-2' : 'px-2.5 py-1'
                  )}
                  onClick={() => {
                    setSearchQ(chip.name)
                    searchRef.current?.focus()
                    setEditingField(true)
                  }}
                >
                  {chip.name}
                </button>
              ))}
            </div>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            {showStockUi ? (
              <button
                type="button"
                aria-pressed={stockFirst}
                className={cn(
                  'rounded-md border text-hint',
                  touch ? 'min-h-11 px-3 py-2' : 'px-2.5 py-1',
                  stockFirst
                    ? 'border-ink bg-ink text-surface'
                    : 'border-border bg-surface text-ink-secondary hover:bg-subtle'
                )}
                onClick={() => {
                  setStockFirst((v) => {
                    const next = !v
                    window.localStorage.setItem(
                      'modul-pos-stock-first',
                      next ? '1' : '0'
                    )
                    return next
                  })
                }}
              >
                Elöl a készletes
              </button>
            ) : null}
            {hasMaterials ? (
              <>
                {materialSearchChips.map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={searchKind === value}
                    className={cn(
                      'rounded-md border text-hint',
                      touch ? 'min-h-11 px-3 py-2' : 'px-2.5 py-1',
                      searchKind === value
                        ? 'border-ink bg-ink text-surface'
                        : 'border-border bg-surface text-ink-secondary hover:bg-subtle'
                    )}
                    onClick={() => setSearchKind(value)}
                  >
                    {label}
                  </button>
                ))}
              </>
            ) : null}
            <span className="text-hint text-ink-secondary">
              {touch ? 'Scannelj vagy koppints' : '↑↓ Enter · Esc ürít'}
            </span>
          </div>

          <div
            ref={searchResultsRef}
            className="mt-2 min-h-0 flex-1 overflow-auto rounded-md border border-border"
          >
            {searching && searchHits.length === 0 && searchQ.trim() ? (
              <p className="p-4 text-hint text-ink-secondary">Keresés…</p>
            ) : !searching && searchHits.length === 0 && searchQ.trim() ? (
              <div className="flex flex-col gap-3 p-4">
                <p className="text-hint text-ink-secondary">
                  Nincs találat: <span className="text-ink">{searchQ.trim()}</span>
                </p>
                <ul className="list-disc space-y-1 pl-4 text-hint text-ink-muted">
                  <li>Próbálj szóközt: pl. „korpusz összehúzó”</li>
                  <li>Kereshetsz csak a 2. szóra vagy SKU-ra</li>
                  <li>
                    Ha a termék nem POS-eladható / inaktív, itt nem jelenik meg
                  </li>
                  <li>Alias (keresőszó) a Beállítások → Keresőszavak alatt</li>
                </ul>
                <div className="flex flex-wrap gap-2">
                  {canWrite && posConfig.allowPosQuickCreate !== false ? (
                    <Button
                      type="button"
                      className={touch ? 'h-11' : undefined}
                      onClick={openMissFromSearch}
                    >
                      Gyors felvétel
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    className={touch ? 'h-11' : undefined}
                    onClick={() => {
                      setSearchQ('')
                      searchRef.current?.focus()
                    }}
                  >
                    Kereső ürítése
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className={touch ? 'h-11' : undefined}
                    onClick={() => {
                      setSettingsSection('aliases')
                      setSettingsOpen(true)
                    }}
                  >
                    Keresőszavak
                  </Button>
                </div>
                {recentHits.length > 0 ? (
                  <div>
                    <p className="mb-2 text-label text-ink-secondary">
                      Mostanában
                    </p>
                    <div
                      className={cn(
                        'grid gap-2.5 grid-cols-2',
                        !touch && 'xl:grid-cols-3'
                      )}
                    >
                      {recentHits.slice(0, 4).map((hit) => {
                        const gross = saleItemShelfGross(hit)
                        return (
                          <PosQuickTile
                            key={`miss-r-${hit.id}`}
                            name={hit.display_name?.trim() || hit.name}
                            fullName={hit.name}
                            sku={hit.sku}
                            priceLabel={`${formatMoneyFt(gross)} Ft`}
                            imageUrl={hit.image_url}
                            onHand={showStockUi ? hit.on_hand : null}
                            unitShortform={hit.unit_shortform}
                            zeroStock={showStockUi && hit.on_hand <= 0}
                            flash={flashQuickId === hit.id}
                            onClick={() => {
                              addOrBump(hit, undefined, 'recent')
                              setFlashQuickId(hit.id)
                              window.setTimeout(() => setFlashQuickId(null), 280)
                              setSearchQ('')
                              setEditingField(false)
                              focusBarcode()
                            }}
                          />
                        )
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : searchHits.length === 0 && !searchQ.trim() ? (
              <div className="space-y-4 p-3">
                {quickLoading &&
                quickHits.length === 0 &&
                recentHits.length === 0 &&
                frequentFiltered.length === 0 ? (
                  <p className="text-hint text-ink-secondary">Betöltés…</p>
                ) : null}

                {quickHits.length === 0 &&
                recentHits.length === 0 &&
                frequentFiltered.length === 0 &&
                !quickLoading ? (
                  <div className="flex flex-col items-start gap-3 p-1">
                    <p className="text-body text-ink-secondary">
                      Scannelj vagy gépelj. A gyakori cikkeket ide teheted —
                      egy koppintás a kosárba.
                    </p>
                    <Button
                      type="button"
                      variant="secondary"
                      className={touch ? 'h-11' : undefined}
                      onClick={() => {
                        setSettingsSection('quick')
                        setSettingsOpen(true)
                      }}
                    >
                      Gyors termékek beállítása
                    </Button>
                  </div>
                ) : null}

                {(
                  [
                    ['Gyors', quickHits] as const,
                    ['Mostanában', recentHits] as const,
                    ['Gyakori', frequentFiltered] as const
                  ] as const
                ).map(([title, rows]) =>
                  rows.length === 0 ? null : (
                    <div key={title}>
                      <p className="mb-2 text-label text-ink-secondary">
                        {title}
                      </p>
                      <div
                        className={cn(
                          'grid gap-2.5 grid-cols-2',
                          !touch && 'lg:grid-cols-2 xl:grid-cols-3'
                        )}
                      >
                        {rows.map((hit) => {
                          const gross = saleItemShelfGross(hit)
                          const zero = hit.on_hand <= 0
                          const label = hit.display_name?.trim() || hit.name
                          return (
                            <PosQuickTile
                              key={`${title}-${hit.id}`}
                              name={label}
                              fullName={hit.name}
                              sku={hit.sku}
                              priceLabel={`${formatMoneyFt(gross)} Ft`}
                              imageUrl={hit.image_url}
                              onHand={showStockUi ? hit.on_hand : null}
                              unitShortform={hit.unit_shortform}
                              zeroStock={showStockUi && zero}
                              flash={flashQuickId === hit.id}
                              onClick={() => {
                                const source: PosScanSource =
                                  title === 'Gyors'
                                    ? 'quick'
                                    : title === 'Mostanában'
                                      ? 'recent'
                                      : 'frequent'
                                addOrBump(hit, undefined, source)
                                setFlashQuickId(hit.id)
                                window.setTimeout(
                                  () => setFlashQuickId(null),
                                  280
                                )
                                setEditingField(false)
                                focusBarcode()
                              }}
                            />
                          )
                        })}
                      </div>
                    </div>
                  )
                )}
              </div>
            ) : (
              <table
                className={cn(
                  'w-full border-collapse text-body transition-opacity',
                  searching && 'opacity-60'
                )}
              >
                <thead>
                  <tr className="sticky top-0 border-b border-border bg-subtle text-left text-label text-ink-secondary">
                    <th className="px-2.5 py-2 font-medium">Termék</th>
                    {showStockUi ? (
                      <th className="px-2.5 py-2 font-medium text-right">
                        Készlet
                      </th>
                    ) : null}
                    <th className="px-2.5 py-2 font-medium text-right">
                      Bruttó egységár
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {searchHits.map((hit, index) => {
                    const gross = saleItemShelfGross(hit)
                    const zero = showStockUi && hit.on_hand <= 0
                    return (
                      <tr
                        key={cartKeyFromHit(hit)}
                        className={cn(
                          'cursor-pointer border-b border-border last:border-0 hover:bg-subtle active:bg-subtle',
                          index === selectedSearchIndex && 'bg-subtle',
                          zero && 'bg-warning-soft/50 opacity-90',
                          touch && '[&>td]:py-3'
                        )}
                        onMouseDown={(e) => {
                          // Blur előtt: ne veszítsük el a fókuszt a keresőről (trap race)
                          e.preventDefault()
                        }}
                        onClick={() => {
                          addOrBump(hit, undefined, 'typeahead')
                          setSearchQ('')
                          setSearchHits([])
                          setSearchOpen(false)
                          setEditingField(false)
                          focusBarcode()
                        }}
                      >
                        <td className="px-2.5 py-2">
                          <div className="flex items-center gap-2.5">
                            {hit.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={hit.image_url}
                                alt=""
                                className="size-12 shrink-0 rounded-[5px] border border-border object-cover"
                              />
                            ) : (
                              <span
                                className="flex size-12 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-ink-muted"
                                aria-hidden
                              >
                                <Package className="size-5" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div
                                className={cn(
                                  'line-clamp-2 font-medium leading-snug',
                                  touch && 'text-[14px]',
                                  zero ? 'text-ink-secondary' : 'text-ink'
                                )}
                                title={hit.name}
                              >
                                {hit.name}
                              </div>
                              <div className="text-hint text-ink-secondary">
                                {hit.kind === 'sheet_material'
                                  ? [
                                      hit.machine_code || null,
                                      hit.size_label || hit.sku || null,
                                      'Tábla'
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')
                                  : hit.kind === 'linear_material'
                                    ? `${hit.sku} · Munkalap`
                                    : hit.sku}
                                {zero ? ' · Nincs készleten' : ''}
                                {zero &&
                                showCustomerOrderLink &&
                                (hit.kind ?? 'product') === 'product' ? (
                                  <>
                                    {' · '}
                                    <Link
                                      href={`/ugyfelrendelesek/uj?accessory=${hit.id}`}
                                      className="font-medium text-ink underline-offset-2 hover:underline"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      Ügyfélrendelés
                                    </Link>
                                  </>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </td>
                        {showStockUi ? (
                          <td
                            className={cn(
                              'px-2.5 py-2 text-right tabular-nums',
                              zero ? 'text-warning-ink' : 'text-ink-secondary'
                            )}
                          >
                            {formatOnHand(hit.on_hand)}{' '}
                            {saleUnitLabel(
                              hit.kind ?? 'product',
                              hit.unit_shortform
                            )}
                          </td>
                        ) : null}
                        <td className="px-2.5 py-2 text-right font-semibold tabular-nums">
                          {formatMoneyFt(gross)}
                          {hit.kind === 'sheet_material'
                            ? ' / m²'
                            : hit.kind === 'linear_material'
                              ? ' / m'
                              : ''}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
          {/* keep searchOpen used */}
          {searchOpen ? null : null}
        </section>

        {/* Cart + pay */}
        <aside
          className={cn(
            'flex min-h-0 flex-col bg-subtle/30',
            !wide && pane !== 'cart' && 'hidden'
          )}
        >
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-border bg-surface px-2 py-2 sm:px-3">
            {hasPdaPos ? (
              <Button
                type="button"
                variant="secondary"
                className={cn(
                  touch ? 'h-11' : 'h-9',
                  'gap-1.5',
                  handoffOpenCount > 0 &&
                    'border-info/30 bg-info-soft text-info-ink hover:bg-info-soft'
                )}
                onClick={() => setHandoffInboxOpen(true)}
              >
                <Inbox className="size-3.5" aria-hidden />
                PDA
                {handoffOpenCount > 0 ? (
                  <span className="inline-flex min-w-[1.25rem] justify-center rounded-full bg-info px-1.5 text-[11px] font-semibold tabular-nums text-white">
                    {handoffOpenCount > 25 ? '25+' : handoffOpenCount}
                  </span>
                ) : null}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              className={cn(touch ? 'h-11' : 'h-9', 'gap-1.5')}
              disabled={
                isPosCartEmpty(lines, fees) ||
                Boolean(held) ||
                confirmOpen ||
                qtyDialogHit != null
              }
              onClick={() => parkActiveCart()}
            >
              <Pause className="size-3.5" aria-hidden />
              Félrerak
            </Button>
            <Button
              type="button"
              variant="secondary"
              className={cn(
                touch ? 'h-11' : 'h-9',
                'gap-1.5 border-danger/25 bg-danger-soft/50 text-danger-ink hover:bg-danger-soft'
              )}
              disabled={
                isPosCartEmpty(lines, fees) ||
                confirmOpen ||
                qtyDialogHit != null
              }
              onClick={() => setClearCartConfirmOpen(true)}
            >
              <Trash2 className="size-3.5" aria-hidden />
              Ürítés
            </Button>
            <Button
              type="button"
              variant="secondary"
              className={cn(
                touch ? 'h-11' : 'h-9',
                'gap-1.5 border-info/25 bg-info-soft/50 text-info-ink hover:bg-info-soft'
              )}
              onClick={() => {
                if (!isPosCartEmpty(lines, fees)) {
                  setReturnCartWarnOpen(true)
                } else {
                  setReturnSearchOpen(true)
                }
              }}
            >
              <Undo2 className="size-3.5" aria-hidden />
              Visszáru
            </Button>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              {held ? (
                <>
                  <Button
                    type="button"
                    className={cn(touch ? 'h-11' : 'h-9', 'gap-1.5')}
                    onClick={() => recallHeldCart()}
                  >
                    Visszahív
                    <span className="text-hint opacity-90">
                      {formatMoneyFt(heldCartDue(held))} Ft ·{' '}
                      {heldCartItemCount(held)}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className={cn(touch ? 'h-11' : 'h-9')}
                    onClick={() => setDiscardHeldOpen(true)}
                  >
                    Parkolt törlése
                  </Button>
                </>
              ) : null}
              {wide ? (
                <div ref={moreWrapRef} className="relative">
                  <Button
                    type="button"
                    variant="secondary"
                    className={cn(touch ? 'h-11' : 'h-9', 'gap-1.5')}
                    aria-expanded={moreOpen}
                    aria-haspopup="menu"
                    onClick={() => setMoreOpen((o) => !o)}
                  >
                    <MoreHorizontal className="size-4" aria-hidden />
                    Több
                  </Button>
                  {moreOpen ? (
                    <div
                      role="menu"
                      className="absolute right-0 z-40 mt-1 w-[14rem] rounded-md border border-border bg-surface p-1 shadow-md"
                    >
                      {todayPosSales != null ? (
                        <p
                          className="border-b border-border px-2.5 py-2 text-hint tabular-nums text-ink-secondary"
                          title={`Hét ${weekPosSales ?? '—'} · Hónap ${monthPosSales ?? '—'}`}
                        >
                          Mai cél{' '}
                          <span
                            className={cn(
                              'font-semibold',
                              todayPosSales >= dailyPosGoal
                                ? 'text-success-ink'
                                : 'text-ink'
                            )}
                          >
                            {todayPosSales}/{dailyPosGoal}
                            {todayPosSales >= dailyPosGoal ? ' ✓' : ''}
                          </span>
                        </p>
                      ) : null}
                      {warehouses.length > 1 || registersForWh.length > 1 ? (
                        <p className="border-b border-border px-2.5 py-2 text-hint text-ink-muted">
                          {[
                            warehouses.find((w) => w.id === warehouseId)?.name,
                            selectedRegister?.name
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      ) : null}
                      {canWrite && posConfig.allowPosQuickCreate !== false ? (
                        <button
                          type="button"
                          role="menuitem"
                          className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                          onClick={() => {
                            setMoreOpen(false)
                            openNewProduct()
                          }}
                        >
                          <Package className="size-3.5" aria-hidden />
                          Új termék
                        </button>
                      ) : null}
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                        onClick={() => {
                          setMoreOpen(false)
                          setSettingsSection(undefined)
                          setSettingsOpen(true)
                        }}
                      >
                        <Settings className="size-3.5" aria-hidden />
                        Beállítások
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                        onClick={() => {
                          setMoreOpen(false)
                          setCashMoveKind('out')
                          setCashMoveOpen(true)
                        }}
                      >
                        <Banknote className="size-3.5" aria-hidden />
                        KP feladás
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                        onClick={() => {
                          setMoreOpen(false)
                          setCashMoveKind('in')
                          setCashMoveOpen(true)
                        }}
                      >
                        <Banknote className="size-3.5" aria-hidden />
                        KP betét
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                        onClick={() => {
                          setMoreOpen(false)
                          if (held) setCloseHeldWarnOpen(true)
                          else setCloseOpen(true)
                        }}
                      >
                        Műszakzárás
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                        onClick={() => {
                          setTouch(!touch)
                          setMoreOpen(false)
                        }}
                      >
                        {touch ? 'Sűrű (egér) mód' : 'Érintő mód'}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left text-body hover:bg-subtle"
                        onClick={() => {
                          setMoreOpen(false)
                          router.push(exitHref)
                        }}
                      >
                        <LogOut className="size-3.5" aria-hidden />
                        Kilépés
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-2 sm:p-3">
            {lines.length === 0 && fees.length === 0 ? (
              <div className="rounded-md border border-dashed border-border bg-surface p-6 text-center">
                <p className="text-body text-ink-secondary">
                  A kosár üres. Scannelj terméket, vagy adj hozzá díjat.
                </p>
                {!wide ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="mt-3 h-11"
                    onClick={() => setPane('catalog')}
                  >
                    Termékekhez
                  </Button>
                ) : null}
                {canOpenSales ? (
                  <p className="mt-2 text-hint text-ink-muted">
                    Utalásos / fizetetlen eladás az{' '}
                    <button
                      type="button"
                      className="font-medium text-ink underline-offset-2 hover:underline"
                      onClick={() => router.push('/ertekesitesek/uj')}
                    >
                      Értékesítések
                    </button>{' '}
                    menüben.
                  </p>
                ) : null}
              </div>
            ) : touch ? (
              <div className="space-y-2">
                {lines.map((line) => {
                  const over =
                    showStockUi &&
                    line.onHand != null &&
                    line.quantity > line.onHand + 0.0001
                  const zeroStock =
                    showStockUi &&
                    line.onHand != null &&
                    line.onHand <= 0
                  const before = Math.round(
                    line.quantity * line.unitPriceGross
                  )
                  const disc = Math.round(
                    (before * (line.discountPercentage || 0)) / 100
                  )
                  const g = Math.max(0, before - disc)
                  return (
                    <div
                      key={saleLineCartKey(line)}
                      className={cn(
                        'rounded-md border border-border bg-surface p-3',
                        (over || zeroStock) && 'border-warning bg-warning-soft/80',
                        highlightId === saleLineCartKey(line) &&
                          'ring-2 ring-success'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold text-ink">
                            {line.name}
                          </p>
                          <p className="text-hint text-ink-secondary">
                            {line.sku}
                            {zeroStock
                              ? ' · Nincs raktáron'
                              : over
                                ? ' · Készlethiány'
                                : ''}
                            {line.discountPercentage > 0
                              ? ` · −${line.discountPercentage}%`
                              : ''}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          className="size-11 shrink-0 p-0 text-danger-ink hover:bg-danger-soft"
                          aria-label="Törlés"
                          onClick={() =>
                            setLines((prev) =>
                              prev.filter(
                                (l) => saleLineCartKey(l) !== saleLineCartKey(line)
                              )
                            )
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="secondary"
                            className="size-11 shrink-0 p-0"
                            aria-label="Csökkentés"
                            disabled={line.quantity <= (isMaterialSaleKind(line.kind) ? 0.1 : 1)}
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  saleLineCartKey(l) === saleLineCartKey(line)
                                    ? {
                                        ...l,
                                        quantity: isMaterialSaleKind(l.kind)
                                          ? Math.round(Math.max(0.1, l.quantity - 0.1) * 10) / 10
                                          : Math.max(1, l.quantity - 1)
                                      }
                                    : l
                                )
                              )
                            }
                          >
                            <Minus className="size-4" />
                          </Button>
                          <Input
                            type="number"
                            min={1}
                            className="h-11 w-16 px-1 text-center text-[16px] tabular-nums [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={line.quantity}
                            onFocus={() => setEditingField(true)}
                            onBlur={() => {
                              setEditingField(false)
                              setTimeout(focusBarcode, 100)
                            }}
                            onChange={(e) => {
                              const n = Number(e.target.value)
                              setLines((prev) =>
                                prev.map((l) =>
                                  saleLineCartKey(l) === saleLineCartKey(line)
                                    ? {
                                        ...l,
                                        quantity:
                                          Number.isFinite(n) && n > 0 ? n : 1
                                      }
                                    : l
                                )
                              )
                            }}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            className="size-11 shrink-0 p-0"
                            aria-label="Növelés"
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((l) =>
                                  saleLineCartKey(l) === saleLineCartKey(line)
                                    ? { ...l, quantity: isMaterialSaleKind(l.kind)
                                          ? Math.round((l.quantity + 0.1) * 10) / 10
                                          : l.quantity + 1 }
                                    : l
                                )
                              )
                            }
                          >
                            <Plus className="size-4" />
                          </Button>
                        </div>
                        <div className="flex flex-col items-end leading-tight">
                          <span className="text-[17px] font-semibold tabular-nums text-ink">
                            {formatMoneyFt(g)} Ft
                          </span>
                          <span className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                            {formatMoneyFt(line.unitPriceGross)} Ft /{' '}
                            {saleUnitLabel(line.kind, line.unitShortform)}
                            {line.discountPercentage > 0
                              ? ` · −${line.discountPercentage}%`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
                {fees.map((fee) => (
                  <div
                    key={fee.key}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-md border border-border bg-surface p-3',
                      highlightId === fee.key && 'ring-2 ring-success'
                    )}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">{fee.name}</p>
                      <p className="text-hint text-ink-secondary">Díj</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-semibold tabular-nums">
                        {formatMoneyFt(fee.unitPriceGross)} Ft
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        className="size-11 p-0 text-danger-ink hover:bg-danger-soft"
                        aria-label="Díj törlése"
                        onClick={() =>
                          setFees((prev) =>
                            prev.filter((f) => f.key !== fee.key)
                          )
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="overflow-hidden rounded-md border border-border bg-surface">
                <table className="w-full table-fixed border-collapse text-body">
                  <thead>
                    <tr className="border-b border-border bg-subtle text-left text-label text-ink-secondary">
                      <th className="min-w-0 px-2 py-2 font-medium">Termék</th>
                      <th className="w-[9.5rem] px-1 py-2 text-center font-medium">
                        Qty
                      </th>
                      <th
                        className="w-[6.75rem] px-1.5 py-2 text-right font-medium leading-tight"
                        title="Bruttó összeg"
                      >
                        Összeg
                      </th>
                      <th className="w-10 px-0.5 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => {
                      const over =
                        showStockUi &&
                        line.onHand != null &&
                        line.quantity > line.onHand + 0.0001
                      const zeroStock =
                        showStockUi &&
                        line.onHand != null &&
                        line.onHand <= 0
                      const before = Math.round(
                        line.quantity * line.unitPriceGross
                      )
                      const disc = Math.round(
                        (before * (line.discountPercentage || 0)) / 100
                      )
                      const g = Math.max(0, before - disc)
                      const expanded = expandedIds.has(saleLineCartKey(line))
                      return (
                        <tr
                          key={saleLineCartKey(line)}
                          className={cn(
                            'border-b border-border last:border-0',
                            over || zeroStock
                              ? 'bg-warning-soft/80'
                              : undefined,
                            highlightId === saleLineCartKey(line) &&
                              'bg-success-soft ring-2 ring-inset ring-success'
                          )}
                        >
                          <td className="min-w-0 px-2 py-2 align-middle">
                            <button
                              type="button"
                              className="w-full min-w-0 text-left"
                              onClick={() =>
                                setExpandedIds((prev) => {
                                  const next = new Set(prev)
                                  if (next.has(saleLineCartKey(line))) {
                                    next.delete(saleLineCartKey(line))
                                  } else {
                                    next.add(saleLineCartKey(line))
                                  }
                                  return next
                                })
                              }
                            >
                              <div className="flex min-w-0 items-start gap-1 font-semibold text-ink">
                                <ChevronDown
                                  className={cn(
                                    'mt-0.5 size-3.5 shrink-0 text-ink-muted transition-transform',
                                    expanded && 'rotate-180'
                                  )}
                                  aria-hidden
                                />
                                <span
                                  className="min-w-0 flex-1 line-clamp-2 leading-snug"
                                  title={line.name}
                                >
                                  {line.name}
                                </span>
                              </div>
                              <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1 pl-4">
                                <span className="truncate text-hint text-ink-secondary">
                                  {line.sku}
                                </span>
                                {showStockUi && zeroStock ? (
                                  <StatusBadge tone="danger" variant="solid">
                                    Nincs raktáron
                                  </StatusBadge>
                                ) : showStockUi && over ? (
                                  <StatusBadge tone="warning" variant="solid">
                                    Készlethiány
                                  </StatusBadge>
                                ) : showStockUi && line.onHand != null ? (
                                  <span className="text-hint text-ink-muted">
                                    {formatOnHand(line.onHand)}{' '}
                                    {saleUnitLabel(line.kind, line.unitShortform)}
                                  </span>
                                ) : null}
                                {line.discountPercentage > 0 ? (
                                  <StatusBadge tone="warning" variant="soft">
                                    −{line.discountPercentage}%
                                  </StatusBadge>
                                ) : null}
                              </div>
                            </button>
                            {expanded ? (
                              <div className="mt-2 flex flex-wrap gap-2 pl-4">
                                <label className="flex flex-col gap-0.5">
                                  <span className="text-hint text-ink-secondary">
                                    Bruttó egységár
                                  </span>
                                  <Input
                                    type="number"
                                    min={0}
                                    className="h-10 w-28 tabular-nums"
                                    value={line.unitPriceGross}
                                    onFocus={() => setEditingField(true)}
                                    onBlur={() => {
                                      setEditingField(false)
                                      setTimeout(focusBarcode, 100)
                                    }}
                                    onChange={(e) => {
                                      const n = Number(e.target.value)
                                      setLines((prev) =>
                                        prev.map((l) =>
                                          saleLineCartKey(l) === saleLineCartKey(line)
                                            ? {
                                                ...l,
                                                unitPriceGross:
                                                  Number.isFinite(n) ? n : 0
                                              }
                                            : l
                                        )
                                      )
                                    }}
                                  />
                                </label>
                                <label className="flex flex-col gap-0.5">
                                  <span className="text-hint text-ink-secondary">
                                    Kedv. %
                                  </span>
                                  <div className="flex items-center gap-0.5">
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      className="size-10 shrink-0 p-0"
                                      aria-label="Kedvezmény csökkentése"
                                      disabled={
                                        !discountsEnabled ||
                                        line.discountPercentage <= 0
                                      }
                                      onClick={() =>
                                        setLines((prev) =>
                                          prev.map((l) =>
                                            saleLineCartKey(l) === saleLineCartKey(line)
                                              ? {
                                                  ...l,
                                                  discountPercentage: Math.max(
                                                    0,
                                                    l.discountPercentage - 1
                                                  )
                                                }
                                              : l
                                          )
                                        )
                                      }
                                    >
                                      <Minus className="size-4" />
                                    </Button>
                                    <Input
                                      type="number"
                                      min={0}
                                      max={maxDisc}
                                      className="h-10 w-14 text-center tabular-nums"
                                      value={line.discountPercentage}
                                      disabled={!discountsEnabled}
                                      onFocus={() => setEditingField(true)}
                                      onBlur={() => {
                                        setEditingField(false)
                                        setTimeout(focusBarcode, 100)
                                      }}
                                      onChange={(e) => {
                                        const n = Number(e.target.value)
                                        setLines((prev) =>
                                          prev.map((l) =>
                                            saleLineCartKey(l) === saleLineCartKey(line)
                                              ? {
                                                  ...l,
                                                  discountPercentage:
                                                    Number.isFinite(n)
                                                      ? Math.min(
                                                          maxDisc,
                                                          Math.max(0, n)
                                                        )
                                                      : 0
                                                }
                                              : l
                                          )
                                        )
                                      }}
                                    />
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      className="size-10 shrink-0 p-0"
                                      aria-label="Kedvezmény növelése"
                                      disabled={
                                        !discountsEnabled ||
                                        line.discountPercentage >= maxDisc
                                      }
                                      onClick={() =>
                                        setLines((prev) =>
                                          prev.map((l) =>
                                            saleLineCartKey(l) === saleLineCartKey(line)
                                              ? {
                                                  ...l,
                                                  discountPercentage: Math.min(
                                                    maxDisc,
                                                    l.discountPercentage + 1
                                                  )
                                                }
                                              : l
                                          )
                                        )
                                      }
                                    >
                                      <Plus className="size-4" />
                                    </Button>
                                  </div>
                                </label>
                              </div>
                            ) : null}
                          </td>
                          <td className="px-0.5 py-2 align-middle">
                            <div className="flex items-center justify-center gap-0.5">
                              <Button
                                type="button"
                                variant="secondary"
                                className="size-9 shrink-0 p-0 sm:size-10"
                                aria-label="Csökkentés"
                                disabled={line.quantity <= (isMaterialSaleKind(line.kind) ? 0.1 : 1)}
                                onClick={() =>
                                  setLines((prev) =>
                                    prev.map((l) =>
                                      saleLineCartKey(l) === saleLineCartKey(line)
                                        ? {
                                            ...l,
                                            quantity: isMaterialSaleKind(l.kind)
                                              ? Math.round(
                                                  Math.max(0.1, l.quantity - 0.1) *
                                                    10
                                                ) / 10
                                              : Math.max(1, l.quantity - 1)
                                          }
                                        : l
                                    )
                                  )
                                }
                              >
                                <Minus className="size-4" />
                              </Button>
                              <Input
                                type="number"
                                min={1}
                                className="h-9 w-12 px-0.5 text-center tabular-nums sm:h-10 sm:w-14 [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                value={line.quantity}
                                onFocus={() => setEditingField(true)}
                                onBlur={() => {
                                  setEditingField(false)
                                  setTimeout(focusBarcode, 100)
                                }}
                                onChange={(e) => {
                                  const n = Number(e.target.value)
                                  setLines((prev) =>
                                    prev.map((l) =>
                                      saleLineCartKey(l) === saleLineCartKey(line)
                                        ? {
                                            ...l,
                                            quantity:
                                              Number.isFinite(n) && n > 0
                                                ? n
                                                : 1
                                          }
                                        : l
                                    )
                                  )
                                }}
                              />
                              <Button
                                type="button"
                                variant="secondary"
                                className="size-9 shrink-0 p-0 sm:size-10"
                                aria-label="Növelés"
                                onClick={() =>
                                  setLines((prev) =>
                                    prev.map((l) =>
                                      saleLineCartKey(l) === saleLineCartKey(line)
                                        ? { ...l, quantity: isMaterialSaleKind(l.kind)
                                          ? Math.round((l.quantity + 0.1) * 10) / 10
                                          : l.quantity + 1 }
                                        : l
                                    )
                                  )
                                }
                              >
                                <Plus className="size-4" />
                              </Button>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-1.5 py-2 text-right align-middle tabular-nums text-ink">
                            <div className="flex flex-col items-end leading-tight">
                              {line.discountPercentage > 0 ? (
                                <>
                                  <span className="text-[11px] text-ink-muted line-through decoration-ink-muted">
                                    {formatMoneyFt(before)} Ft
                                  </span>
                                  <span className="text-[14px] font-semibold text-warning-ink sm:text-[15px]">
                                    {formatMoneyFt(g)} Ft
                                  </span>
                                </>
                              ) : (
                                <span className="text-[14px] font-semibold sm:text-[15px]">
                                  {formatMoneyFt(g)} Ft
                                </span>
                              )}
                              <span className="mt-0.5 text-[11px] tabular-nums text-ink-muted">
                                {formatMoneyFt(line.unitPriceGross)} Ft /{' '}
                                {saleUnitLabel(line.kind, line.unitShortform)}
                                {line.discountPercentage > 0
                                  ? ` · −${line.discountPercentage}%`
                                  : ''}
                              </span>
                            </div>
                          </td>
                          <td className="px-0.5 py-2 align-middle">
                            <Button
                              type="button"
                              variant="ghost"
                              className="size-9 p-0 text-danger-ink hover:bg-danger-soft sm:size-10"
                              aria-label="Törlés"
                              onClick={() =>
                                setLines((prev) =>
                                  prev.filter(
                                    (l) => saleLineCartKey(l) !== saleLineCartKey(line)
                                  )
                                )
                              }
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                    {fees.map((fee) => (
                      <tr
                        key={fee.key}
                        className={cn(
                          'border-b border-border bg-subtle/50 last:border-0',
                          highlightId === fee.key && 'ring-2 ring-inset ring-success'
                        )}
                      >
                        <td className="min-w-0 px-2 py-2 align-middle">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="min-w-0 line-clamp-2 font-semibold text-ink">
                              {fee.name}
                            </span>
                            <StatusBadge tone="neutral" variant="outline">
                              Díj
                            </StatusBadge>
                          </div>
                        </td>
                        <td className="px-1 py-2 text-center align-middle text-ink-muted">
                          —
                        </td>
                        <td className="px-1.5 py-2 text-right align-middle">
                          <Input
                            type="number"
                            min={0}
                            className="ml-auto h-9 w-full max-w-[5.5rem] text-right tabular-nums sm:h-10"
                            value={fee.unitPriceGross}
                            aria-label="Díj bruttó egységár"
                            onFocus={() => setEditingField(true)}
                            onBlur={() => {
                              setEditingField(false)
                              setTimeout(focusBarcode, 100)
                            }}
                            onChange={(e) => {
                              const n = Number(e.target.value)
                              setFees((prev) =>
                                prev.map((f) =>
                                  f.key === fee.key
                                    ? {
                                        ...f,
                                        unitPriceGross: Number.isFinite(n)
                                          ? n
                                          : 0
                                      }
                                    : f
                                )
                              )
                            }}
                          />
                        </td>
                        <td className="px-0.5 py-2 align-middle">
                          <Button
                            type="button"
                            variant="ghost"
                            className="size-9 p-0 text-danger-ink hover:bg-danger-soft sm:size-10"
                            aria-label="Díj törlése"
                            onClick={() =>
                              setFees((prev) =>
                                prev.filter((f) => f.key !== fee.key)
                              )
                            }
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Sticky footer */}
          <div className="shrink-0 space-y-2 border-t border-border bg-surface p-3">
            {allowInvoiceUi && wantInvoice && billingHasAny(billing) ? (
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-subtle/50 px-2.5 py-2 text-left text-body hover:bg-subtle"
                onClick={() => setInvoiceOpen(true)}
              >
                <span className="min-w-0 truncate">
                  <span className="font-medium text-ink">Számla · </span>
                  <span className="text-ink-secondary">
                    {billing.billingName ||
                      [billing.billingCity, billing.billingTaxNumber]
                        .filter(Boolean)
                        .join(' · ') ||
                      'kitöltve'}
                  </span>
                </span>
                <span className="shrink-0 text-hint text-ink-muted">
                  Szerkesztés
                </span>
              </button>
            ) : null}

            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-ink-secondary">
                  Nettó összesen
                </p>
                <p className="text-[17px] font-semibold tabular-nums text-ink">
                  {formatMoneyFt(totals.totalNet)} Ft
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-1 pb-0.5">
                <Button
                  type="button"
                  variant="secondary"
                  className={cn(
                    'shrink-0 px-0 border-border bg-subtle/60 text-ink-secondary hover:bg-subtle hover:text-ink',
                    touch ? 'size-9' : 'size-8'
                  )}
                  disabled={feeTypes.length === 0}
                  aria-label="Díj hozzáadása"
                  title="Díj hozzáadása"
                  onClick={() => setFeeDialogOpen(true)}
                >
                  <CirclePlus
                    className={touch ? 'size-4' : 'size-3.5'}
                    aria-hidden
                  />
                </Button>
                {discountsEnabled ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className={cn(
                      'shrink-0 gap-0.5 px-1.5 tabular-nums border-warning/20 bg-warning-soft/50 text-warning-ink hover:bg-warning-soft',
                      touch ? 'h-9 min-w-9' : 'h-8 min-w-8',
                      globalDiscPct > 0 &&
                        'border-warning/35 bg-warning-soft text-warning-ink'
                    )}
                    aria-label={
                      globalDiscPct > 0
                        ? `Kedvezmény ${globalDiscPct}% — szerkesztés`
                        : 'Kedvezmény'
                    }
                    aria-expanded={discOpen || globalDiscPct > 0}
                    title={
                      globalDiscPct > 0
                        ? `Kedvezmény −${globalDiscPct}%`
                        : 'Kedvezmény'
                    }
                    onClick={() => setDiscOpen((o) => !o)}
                  >
                    {globalDiscPct > 0 ? (
                      <span className="text-hint font-semibold">
                        −{globalDiscPct}%
                      </span>
                    ) : (
                      <Percent
                        className={touch ? 'size-4' : 'size-3.5'}
                        aria-hidden
                      />
                    )}
                  </Button>
                ) : null}
              </div>

              <div className="min-w-0 text-right">
                <p className="text-[12px] font-medium text-ink-secondary">
                  Fizetendő (bruttó)
                </p>
                {totals.globalDiscountAmount > 0 ? (
                  <div className="flex flex-col items-end leading-tight">
                    <span className="text-[13px] text-ink-muted line-through decoration-ink-muted tabular-nums">
                      {formatMoneyFt(totals.subtotalGross)} Ft
                    </span>
                    <span className="text-[28px] font-semibold tabular-nums tracking-tight text-ink">
                      {formatMoneyFt(totals.due)} Ft
                    </span>
                  </div>
                ) : (
                  <p className="text-[28px] font-semibold leading-none tabular-nums tracking-tight text-ink">
                    {formatMoneyFt(totals.due)} Ft
                  </p>
                )}
              </div>
            </div>

            {discountsEnabled && (discOpen || globalDiscPct > 0) ? (
              <div className="flex items-center justify-center gap-0.5">
                <Button
                  type="button"
                  variant="secondary"
                  className={cn('shrink-0 p-0', touch ? 'size-9' : 'size-8')}
                  aria-label="Globál kedvezmény csökkentése"
                  disabled={globalDiscPct <= 0}
                  onClick={() =>
                    setGlobalDiscPct((n) => Math.max(0, n - 1))
                  }
                >
                  <Minus className="size-3.5" />
                </Button>
                <Input
                  id="pos-disc"
                  type="number"
                  min={0}
                  max={maxDisc}
                  className={cn(
                    'w-12 text-center tabular-nums',
                    touch ? 'h-9 text-[16px]' : 'h-8'
                  )}
                  value={globalDiscPct}
                  aria-label="Globál kedvezmény %"
                  onFocus={() => setEditingField(true)}
                  onBlur={() => {
                    setEditingField(false)
                    if (globalDiscPct <= 0) setDiscOpen(false)
                    setTimeout(focusBarcode, 100)
                  }}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    setGlobalDiscPct(
                      Number.isFinite(n)
                        ? Math.min(maxDisc, Math.max(0, n))
                        : 0
                    )
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  className={cn('shrink-0 p-0', touch ? 'size-9' : 'size-8')}
                  aria-label="Globál kedvezmény növelése"
                  disabled={globalDiscPct >= maxDisc}
                  onClick={() =>
                    setGlobalDiscPct((n) => Math.min(maxDisc, n + 1))
                  }
                >
                  <Plus className="size-3.5" />
                </Button>
                <span className="text-hint text-ink-secondary">%</span>
              </div>
            ) : null}

            {paymentMethods.length === 0 ? (
              <p className="text-hint text-warning-ink">
                Nincs aktív fizetési mód — Törzsadatok.
              </p>
            ) : !cashMethod && !cardMethod ? (
              <p className="text-hint text-warning-ink">
                Állíts be készpénz vagy kártya fizetési módot a
                Törzsadatokban.
              </p>
            ) : (
              <div
                className={cn(
                  'grid gap-2.5',
                  payButtonCount >= 3
                    ? 'grid-cols-[1fr_1fr_auto]'
                    : payButtonCount === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-1'
                )}
              >
                {showCashPay ? (
                  <Button
                    type="button"
                    className={cn(
                      'font-semibold',
                      touch ? 'h-16 text-[16px]' : 'h-14 text-[15px]'
                    )}
                    disabled={lines.length === 0 || pending}
                    onClick={() => openPay('cash')}
                  >
                    <span className="flex flex-col items-center leading-tight">
                      <span>
                        Készpénz
                        {!touch ? (
                          <span className="ml-1 text-[11px] font-normal opacity-70">
                            F4
                          </span>
                        ) : null}
                      </span>
                      {lines.length > 0 ? (
                        <span className="mt-0.5 text-[13px] font-medium opacity-90 tabular-nums">
                          {formatMoneyFt(totals.due)} Ft
                        </span>
                      ) : null}
                    </span>
                  </Button>
                ) : null}
                {showCardPay ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className={cn(
                      'border-2 border-border-strong font-semibold',
                      touch ? 'h-16 text-[16px]' : 'h-14 text-[15px]'
                    )}
                    disabled={lines.length === 0 || pending}
                    onClick={() => openPay('card')}
                  >
                    <span className="flex flex-col items-center leading-tight">
                      <span>
                        Kártya
                        {!touch ? (
                          <span className="ml-1 text-[11px] font-normal opacity-70">
                            F5
                          </span>
                        ) : null}
                      </span>
                      {lines.length > 0 ? (
                        <span className="mt-0.5 text-[13px] font-medium opacity-90 tabular-nums">
                          {formatMoneyFt(totals.due)} Ft
                        </span>
                      ) : null}
                    </span>
                  </Button>
                ) : null}
                {showSplitPay ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className={cn(
                      'shrink-0 px-0',
                      touch ? 'h-16 min-w-12' : 'h-14 min-w-11'
                    )}
                    disabled={lines.length === 0 || pending}
                    aria-label="Vegyes fizetés — KP + kártya"
                    title="Vegyes fizetés — KP + kártya"
                    onClick={() => openPay('split')}
                  >
                    <ArrowLeftRight
                      className={touch ? 'size-5' : 'size-4'}
                      aria-hidden
                    />
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </aside>
      </div>

      {hasPdaPos ? (
        <PosHandoffInbox
          open={handoffInboxOpen}
          onOpenChange={setHandoffInboxOpen}
          hasExistingCart={lines.length > 0 || fees.length > 0}
          onClaimed={(result, mode) => {
            applyHandoffClaim(result, mode)
          }}
        />
      ) : null}

      <PosReturnSearchDialog
        open={returnSearchOpen}
        onOpenChange={setReturnSearchOpen}
        warehouseId={warehouseId}
        paymentMethods={paymentMethods}
      />

      <ConfirmDialog
        open={clearCartConfirmOpen}
        onOpenChange={setClearCartConfirmOpen}
        title="Kosár ürítése"
        description={`Ürítsem az aktív kosarat? (${lines.length + fees.length} tétel). A parkolt kosár megmarad.`}
        confirmLabel="Ürítés"
        cancelLabel="Mégse"
        variant="danger"
        onConfirm={() => {
          clearActiveCart()
          setClearCartConfirmOpen(false)
          focusBarcode()
        }}
      />

      <ConfirmDialog
        open={recallOverwriteOpen}
        onOpenChange={setRecallOverwriteOpen}
        title="Parkolt kosár visszahívása"
        description="Az aktív kosár felülíródik a parkolttal. Folytatod?"
        confirmLabel="Felülír"
        cancelLabel="Mégse"
        variant="danger"
        onConfirm={() => {
          const parked = loadPosHeldCart()
          setRecallOverwriteOpen(false)
          if (parked) applyHeldToActive(parked)
        }}
      />

      <ConfirmDialog
        open={discardHeldOpen}
        onOpenChange={setDiscardHeldOpen}
        title="Parkolt kosár törlése"
        description="A félretett kosár végleg törlődik."
        confirmLabel="Törlés"
        cancelLabel="Mégse"
        variant="danger"
        onConfirm={() => {
          clearPosHeldCart()
          setHeld(null)
          setDiscardHeldOpen(false)
          toast.message('Parkolt kosár törölve.')
        }}
      />

      <ConfirmDialog
        open={closeHeldWarnOpen}
        onOpenChange={setCloseHeldWarnOpen}
        title="Műszakzárás"
        description="Van parkolt kosár — záráskor törlődik. Folytatod a zárást?"
        confirmLabel="Zárás folytatása"
        cancelLabel="Mégse"
        variant="primary"
        onConfirm={() => {
          setCloseHeldWarnOpen(false)
          setCloseOpen(true)
        }}
      />

      <ConfirmDialog
        open={returnCartWarnOpen}
        onOpenChange={setReturnCartWarnOpen}
        title="Visszáru"
        description={
          held
            ? 'Nyitott kosár van, és már van parkolt kosár. Folytatod a visszárut? (Az aktív kosár megmarad a háttérben.)'
            : 'Nyitott kosár van. Parkoljam félre, mielőtt a visszárura mész?'
        }
        confirmLabel={held ? 'Folytatás' : 'Félrerak és folytatás'}
        cancelLabel="Mégse"
        variant="primary"
        onConfirm={() => {
          setReturnCartWarnOpen(false)
          if (!held && !isPosCartEmpty(lines, fees)) {
            parkActiveCart()
          }
          setReturnSearchOpen(true)
        }}
      >
        {!held ? (
          <div className="px-0 pb-2">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => {
                setReturnCartWarnOpen(false)
                setReturnSearchOpen(true)
              }}
            >
              Folytatás park nélkül
            </Button>
          </div>
        ) : null}
      </ConfirmDialog>

      <PosSettingsDialog
        open={settingsOpen}
        onOpenChange={(o) => {
          setSettingsOpen(o)
          if (!o) setSettingsSection(undefined)
        }}
        registerId={registerId || null}
        registers={registers}
        initialSection={settingsSection}
        showStockUi={showStockUi}
        canInvoice={canInvoice}
        onSaved={() => {
          setQuickReloadKey((k) => k + 1)
          router.refresh()
        }}
      />

      <SaleAddFeeDialog
        open={feeDialogOpen}
        onOpenChange={(o) => {
          setFeeDialogOpen(o)
          if (!o) setTimeout(focusBarcode, 180)
        }}
        feeTypes={feeTypes}
        onAdd={(fee) => {
          const key = `fee-${Date.now()}`
          setFees((prev) => [...prev, { key, ...fee }])
          if (!wide) setPane('cart')
          setHighlightId(key)
          setTimeout(() => setHighlightId(null), 900)
          toast.success(
            `Díj: ${fee.name} · ${formatMoneyFt(fee.unitPriceGross)} Ft`
          )
        }}
      />

      <SaleQuickCustomerDialog
        open={quickCustomerOpen}
        onOpenChange={(o) => {
          setQuickCustomerOpen(o)
          if (!o) setTimeout(focusBarcode, 100)
        }}
        onCreated={(c) => {
          const opt = {
            id: c.id,
            name: c.name,
            mobile: c.mobile,
            email: c.email,
            billing_name: null as string | null,
            billing_country: 'Magyarország',
            billing_city: null as string | null,
            billing_postal_code: null as string | null,
            billing_street: null as string | null,
            billing_house_number: null as string | null,
            billing_tax_number: null as string | null,
            is_favorite: false
          }
          setCustomers((prev) => {
            if (prev.some((x) => x.id === c.id)) return prev
            return [opt, ...prev]
          })
          setCustomerId(c.id)
          setBilling(billingFromCustomer({ ...opt, name: c.name }))
          if (wantInvoice) {
            toast.message('Új ügyfél — töltsd ki a számlázási adatokat.')
          }
        }}
      />

      <PosInvoiceBillingDialog
        open={invoiceOpen}
        onOpenChange={(open) => {
          setInvoiceOpen(open)
          if (!open && !confirmOpen) setTimeout(focusBarcode, 100)
        }}
        initial={billing}
        canClear={wantInvoice}
        onSave={(next) => {
          setBilling(next)
          setWantInvoice(true)
        }}
        onClear={() => {
          setWantInvoice(false)
          setBilling(EMPTY_DOCUMENT_BILLING)
        }}
      />

      <PosMissProductDialog
        open={missContext != null}
        context={missContext}
        warehouseId={warehouseId}
        onOpenChange={(open) => {
          if (!open) {
            setMissContext(null)
            setTimeout(focusBarcode, 100)
          }
        }}
        onAdded={(product, source) => {
          addOrBump(product, undefined, source)
          setSearchQ('')
          setSearchHits([])
          setEditingField(false)
          if (!wide) setPane('cart')
        }}
      />

      <PosMaterialQtyDialog
        open={qtyDialogHit != null}
        hit={qtyDialogHit}
        onOpenChange={(open) => {
          if (!open) {
            setQtyDialogHit(null)
            setTimeout(focusBarcode, 100)
          }
        }}
        onConfirm={(quantity) => {
          if (qtyDialogHit) addOrBump(qtyDialogHit, quantity)
          setQtyDialogHit(null)
          setSearchQ('')
          setSearchHits([])
          setTimeout(focusBarcode, 100)
        }}
      />

      <PosConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!pending) {
            setConfirmOpen(open)
            if (!open) {
              setPendingPayMode(null)
              setTimeout(focusBarcode, 100)
            }
          }
        }}
        mode={pendingPayMode ?? 'cash'}
        lines={lines}
        fees={fees}
        globalDiscPct={globalDiscPct}
        cashMethodId={cashMethod?.id ?? null}
        cardMethodId={cardMethod?.id ?? null}
        cashMethodName={cashMethod?.name ?? 'Készpénz'}
        cardMethodName={cardMethod?.name ?? 'Kártya'}
        warehouseName={
          warehouses.find((w) => w.id === warehouseId)?.name ?? '—'
        }
        customerId={customerId}
        customerName={selectedCustomer?.name ?? null}
        customerSeed={customers}
        onCustomerChange={(id, c) => {
          setCustomerId(id)
          if (c) {
            setCustomers((prev) =>
              prev.some((x) => x.id === c.id) ? prev : [c, ...prev]
            )
            setBilling(billingFromCustomer(c))
            if (wantInvoice) {
              toast.message('Számlázási adatok behúzva az ügyfélről.')
            }
          } else if (!wantInvoice) {
            setBilling(EMPTY_DOCUMENT_BILLING)
          }
        }}
        invoice={
          allowInvoiceUi && wantInvoice && billingHasAny(billing)
        }
        billing={allowInvoiceUi && wantInvoice ? billing : null}
        showInvoiceOption={allowInvoiceUi}
        wantInvoice={allowInvoiceUi && wantInvoice}
        onWantInvoiceChange={(want) => {
          if (!allowInvoiceUi) {
            setWantInvoice(false)
            setBilling(EMPTY_DOCUMENT_BILLING)
            return
          }
          setWantInvoice(want)
          if (!want) {
            setBilling(EMPTY_DOCUMENT_BILLING)
            return
          }
          const c = customers.find((x) => x.id === customerId)
          if (c) setBilling(billingFromCustomer(c))
          setInvoiceOpen(true)
        }}
        onEditBilling={() => {
          if (!allowInvoiceUi) return
          const c = customers.find((x) => x.id === customerId)
          if (c) setBilling(billingFromCustomer(c))
          setInvoiceOpen(true)
        }}
        requireCustomer={posConfig.requireCustomer}
        onQuickCustomer={() => setQuickCustomerOpen(true)}
        overstockCount={overstock.length}
        showStockUi={showStockUi}
        registerId={registerId || null}
        loading={pending}
        onConfirm={handleConfirm}
      />

      {openShiftId ? (
        <>
          <PosShiftCloseDialog
            open={closeOpen}
            onOpenChange={setCloseOpen}
            shiftId={openShiftId}
            onClosed={() => {
              setOpenShiftId(null)
              clearActiveCart()
              clearPosHeldCart()
              setHeld(null)
            }}
          />
          <PosShiftCashMoveDialog
            open={cashMoveOpen}
            onOpenChange={setCashMoveOpen}
            shiftId={openShiftId}
            kind={cashMoveKind}
            onDone={() => {
              toast.success(
                cashMoveKind === 'in'
                  ? 'KP betét rögzítve.'
                  : 'KP feladás rögzítve.'
              )
            }}
          />
        </>
      ) : null}
    </div>
  )
}
