'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  CircleCheck,
  Info,
  Loader2,
  Pencil,
  RefreshCw,
  Undo2
} from 'lucide-react'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import { FormField } from '@/components/patterns/form-field'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'
import type { ProductionMachineOption } from '@/lib/production-machines/queries'
import { formatShortDay } from '@/lib/partner/order-status-copy'
import {
  cuttingPlanMachineIds,
  cuttingPlanSuggest
} from '@/lib/quotes/cutting-plan-client'
import {
  assignQuoteProduction,
  clearQuoteProduction
} from '@/lib/quotes/production-actions'
import {
  canEditKorpuszBarcode,
  isKorpuszBarcode,
  isTurinovaBarcode,
  korpuszBarcodeWarning,
  normalizeQuoteBarcode
} from '@/lib/quotes/quote-barcode'
import { isWorkdayYmd } from '@/lib/orders/late-cutoff'
import { computeReadyEtaYmd } from '@/lib/quotes/production-eta'
import {
  keepScreenMachineOnSuggest,
  resolveAssignDialogMachineId
} from '@/lib/quotes/assign-production-machine'
import { defaultProductionDateIso } from '@/lib/quotes/production-utils'
import type { SuggestProductionResult } from '@/lib/quotes/suggest-production-action'
import type { ProductionSuggestion } from '@/lib/quotes/suggest-production'
import { normalizeScannerBarcode } from '@/lib/scanner/normalize-wedge'

type WhereKind = 'turinova' | 'korpusz'

type ExistingAssignment = {
  productionMachineId: string | null
  productionDate: string | null
  barcode: string | null
} | null

type AssignProductionDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  quoteId: string
  orderNumber: string
  machines: ProductionMachineOption[]
  existing: ExistingAssignment
  onSuccess: () => void
  /**
   * Szabástérkép Turinova pipeline: where=turinova esetén ezt hívja
   * assignQuoteProduction helyett (Mentés→Kiadás→assign a hívóban).
   * Korpusz ág mindig a klasszikus assign.
   */
  turinovaSubmit?: (input: {
    productionMachineId: string
    productionDate: string
    suggestionSnapshot: import('@/lib/quotes/production-actions').SuggestionSnapshot | null
  }) => Promise<
    { ok: true } | { ok: false; message: string; cancelled?: boolean }
  >
  /** Turinova-only dialógus (Korpusz választó rejtve). */
  turinovaOnly?: boolean
  /** Page-ready után előtöltött L1c javaslat. */
  prefetchedSuggestion?: SuggestProductionResult | null
  /**
   * Szabástérkép topbar gépe. ordered Gyártásba adáskor ez kerül a selectbe;
   * az L1c javaslat a gépet megnyitáskor nem írja felül.
   */
  screenMachineId?: string | null
}

function formatWeekdayHu(ymd: string): string {
  try {
    return new Intl.DateTimeFormat('hu-HU', { weekday: 'long' }).format(
      new Date(`${ymd}T12:00:00`)
    )
  } catch {
    return ''
  }
}

function formatDayLabel(ymd: string): string {
  const weekday = formatWeekdayHu(ymd)
  const label = weekday
    ? `${weekday}, ${formatShortDay(ymd)}`
    : formatShortDay(ymd)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Gép chip — ugyanaz a nav soft paletta, mint a megrendeléslistán. */
const MACHINE_CHIP_STYLES = [
  'bg-nav-blue-soft text-nav-blue-ink',
  'bg-nav-teal-soft text-nav-teal-ink',
  'bg-nav-violet-soft text-nav-violet-ink',
  'bg-nav-amber-soft text-nav-amber-ink',
  'bg-nav-rose-soft text-nav-rose-ink',
  'bg-nav-emerald-soft text-nav-emerald-ink',
  'bg-nav-cyan-soft text-nav-cyan-ink'
] as const

function machineChipClass(key: string): string {
  let h = 0
  for (let i = 0; i < key.length; i++) {
    h = (h * 31 + key.charCodeAt(i)) >>> 0
  }
  return MACHINE_CHIP_STYLES[h % MACHINE_CHIP_STYLES.length]!
}

export function AssignProductionDialog({
  open,
  onOpenChange,
  quoteId,
  orderNumber,
  machines,
  existing,
  onSuccess,
  turinovaSubmit,
  turinovaOnly = false,
  prefetchedSuggestion = null,
  screenMachineId = null
}: AssignProductionDialogProps) {
  const router = useRouter()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const barcodeRef = useRef<HTMLInputElement>(null)
  const isEdit = Boolean(existing?.productionMachineId)
  const existingMachineId = existing?.productionMachineId ?? null
  const existingDate = existing?.productionDate ?? null
  const existingBarcode = normalizeQuoteBarcode(existing?.barcode)
  const machineIdsKey = machines.map((m) => m.id).join('|')

  const [machineId, setMachineId] = useState('')
  const [productionDate, setProductionDate] = useState('')
  const [barcode, setBarcode] = useState('')
  const [where, setWhere] = useState<WhereKind>('turinova')
  const [planMachineIds, setPlanMachineIds] = useState<string[]>([])
  const [maxKiadas, setMaxKiadas] = useState(0)
  const [whereTouched, setWhereTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [suggestion, setSuggestion] = useState<ProductionSuggestion | null>(
    null
  )
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [suggestNote, setSuggestNote] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const prefetchRef = useRef(prefetchedSuggestion)
  prefetchRef.current = prefetchedSuggestion

  const hasPlanForSelected = Boolean(
    machineId && planMachineIds.includes(machineId)
  )
  const barcodeLockedRt = isTurinovaBarcode(existingBarcode)
  const barcodeEditableRb =
    isKorpuszBarcode(existingBarcode) && canEditKorpuszBarcode(maxKiadas)
  const showBarcodeInput = where === 'korpusz' && !barcodeLockedRt
  const barcodeReadOnly =
    where === 'turinova' || barcodeLockedRt || (isKorpuszBarcode(existingBarcode) && !barcodeEditableRb)

  useEffect(() => {
    if (!open) return

    setBarcode(existingBarcode || '')
    setError(null)
    setDirty(false)
    setWhereTouched(false)
    setSuggestion(null)
    setSuggestNote(null)

    if (turinovaOnly) setWhere('turinova')
    else if (isKorpuszBarcode(existingBarcode)) setWhere('korpusz')
    else if (isTurinovaBarcode(existingBarcode)) setWhere('turinova')
    else setWhere('turinova')

    const ids = machineIdsKey ? machineIdsKey.split('|') : []
    const initialMachine = resolveAssignDialogMachineId({
      isEdit,
      existingMachineId,
      screenMachineId,
      machineIds: ids
    })
    setMachineId(initialMachine)
    if (isEdit) {
      setProductionDate(existingDate ?? defaultProductionDateIso())
    } else {
      setProductionDate(defaultProductionDateIso())
    }

    let cancelled = false
    void cuttingPlanMachineIds(quoteId).then((r) => {
      if (cancelled || !r.ok) return
      setPlanMachineIds(r.machineIds)
      setMaxKiadas(r.maxKiadas)
    })

    if (!isEdit && ids.length > 0) {
      const keepScreen = keepScreenMachineOnSuggest(screenMachineId, ids)
      const applyResult = (result: SuggestProductionResult) => {
        if (cancelled) return
        setSuggestLoading(false)
        if (!result.ok) {
          setSuggestNote(result.message)
          return
        }
        if (!result.suggestion) {
          setSuggestNote(
            'Nincs automatikus javaslat (hiányzó fm vagy tele a horizont) — válassz kézzel.'
          )
          return
        }
        const s = result.suggestion
        setSuggestion(s)
        if (!keepScreen && ids.includes(s.machineId)) {
          setMachineId(s.machineId)
        }
        setProductionDate(s.productionDate)
        setDirty(false)
      }
      const pref = prefetchRef.current
      if (pref) {
        applyResult(pref)
      } else {
        setSuggestLoading(true)
        void cuttingPlanSuggest(quoteId).then(applyResult)
      }
    }

    return () => {
      cancelled = true
    }
  }, [
    open,
    existingMachineId,
    existingDate,
    machineIdsKey,
    quoteId,
    isEdit,
    existingBarcode,
    turinovaOnly,
    screenMachineId
  ])

  useEffect(() => {
    if (!open || isEdit || dirty) return
    if (!prefetchedSuggestion) return
    if (suggestion) return
    if (!prefetchedSuggestion.ok) {
      setSuggestLoading(false)
      setSuggestNote(prefetchedSuggestion.message)
      return
    }
    if (!prefetchedSuggestion.suggestion) {
      setSuggestLoading(false)
      setSuggestNote(
        'Nincs automatikus javaslat (hiányzó fm vagy tele a horizont) — válassz kézzel.'
      )
      return
    }
    const s = prefetchedSuggestion.suggestion
    const ids = machineIdsKey ? machineIdsKey.split('|') : []
    const keepScreen = keepScreenMachineOnSuggest(screenMachineId, ids)
    setSuggestLoading(false)
    setSuggestion(s)
    if (!keepScreen && ids.includes(s.machineId)) {
      setMachineId(s.machineId)
    }
    setProductionDate(s.productionDate)
    setDirty(false)
  }, [
    open,
    isEdit,
    dirty,
    prefetchedSuggestion,
    suggestion,
    machineIdsKey,
    screenMachineId
  ])

  // Hol készül? alapérték a KIVÁLASZTOTT gépre (ha a user még nem nyúlt hozzá).
  // turinovaOnly (szabástérkép): soha ne ugorjon Korpuszra — pl. Gyuri, ha nincs
  // külön mentett terv ahhoz a géphez.
  useEffect(() => {
    if (!open || whereTouched || existingBarcode) return
    if (turinovaOnly) {
      setWhere('turinova')
      return
    }
    setWhere(hasPlanForSelected ? 'turinova' : 'korpusz')
  }, [open, whereTouched, existingBarcode, hasPlanForSelected, turinovaOnly])

  useEffect(() => {
    if (!open || !showBarcodeInput || barcodeReadOnly) return
    const focusId = window.setTimeout(() => barcodeRef.current?.focus(), 50)
    return () => window.clearTimeout(focusId)
  }, [open, showBarcodeInput, barcodeReadOnly, where])

  function applySuggestion() {
    if (!suggestion) return
    if (machines.some((m) => m.id === suggestion.machineId)) {
      setMachineId(suggestion.machineId)
    }
    setProductionDate(suggestion.productionDate)
    setDirty(false)
  }

  async function requestFreshSuggestion() {
    setSuggestLoading(true)
    setSuggestNote(null)
    try {
      const result = await cuttingPlanSuggest(quoteId)
      if (!result.ok) {
        setSuggestNote(result.message)
        setSuggestion(null)
        return
      }
      if (!result.suggestion) {
        setSuggestNote(
          'Nincs automatikus javaslat — válassz kézzel.'
        )
        setSuggestion(null)
        return
      }
      setSuggestion(result.suggestion)
      if (machines.some((m) => m.id === result.suggestion!.machineId)) {
        setMachineId(result.suggestion.machineId)
      }
      setProductionDate(result.suggestion.productionDate)
      setDirty(false)
    } finally {
      setSuggestLoading(false)
    }
  }

  async function handleSubmit() {
    if (!machineId) {
      setError(
        machines.length === 0
          ? 'Nincs aktív gyártógép. Előbb vedd fel a törzsben.'
          : 'Válassz gyártógépet.'
      )
      return
    }
    if (!productionDate) {
      setError('Add meg a gyártás dátumát.')
      return
    }
    if (where === 'korpusz' && !barcodeLockedRt) {
      const normalizedBarcode = normalizeScannerBarcode(barcode)
      if (!normalizedBarcode) {
        setError('A Korpusz vonalkód kötelező.')
        return
      }
    }

    setError(null)
    setLoading(true)
    try {
      const suggestionSnapshot = suggestion
        ? {
            machineId: suggestion.machineId,
            productionDate: suggestion.productionDate,
            readyEta: suggestion.readyEta,
            cuttingFm: suggestion.cuttingFm,
            edgeFm: suggestion.edgeFm,
            hasEdge: suggestion.hasEdge
          }
        : null

      if (where === 'turinova' && turinovaSubmit && !isEdit) {
        const result = await turinovaSubmit({
          productionMachineId: machineId,
          productionDate,
          suggestionSnapshot
        })
        if (!result.ok) {
          if (result.cancelled) return
          setError(result.message)
          toast.error(result.message)
          return
        }
        toast.success('Megrendelés sikeresen gyártásba adva.')
        onOpenChange(false)
        onSuccess()
        return
      }

      // Turinova Módosítás + gépcsere → szabástérkép Újra kiadás (RPC frissíti a gépet).
      const prevMachineId = existing?.productionMachineId ?? null
      if (
        isEdit &&
        where === 'turinova' &&
        prevMachineId &&
        machineId !== prevMachineId
      ) {
        const params = new URLSearchParams()
        params.set('gep', machineId)
        params.set('ujrakiadas', '1')
        if (productionDate) params.set('datum', productionDate)
        onOpenChange(false)
        router.push(
          `/ajanlatok/${quoteId}/szabas-terkep?${params.toString()}`
        )
        return
      }

      const result = await assignQuoteProduction({
        quoteId,
        productionMachineId: machineId,
        productionDate,
        where,
        barcode: where === 'korpusz' ? barcode : null,
        suggestionSnapshot
      })
      if (!result.ok) {
        setError(result.message)
        toast.error(result.message)
        return
      }
      toast.success(
        isEdit
          ? 'Gyártás sikeresen módosítva.'
          : 'Megrendelés sikeresen gyártásba adva.'
      )
      onOpenChange(false)
      onSuccess()
    } finally {
      setLoading(false)
    }
  }

  async function handleClear() {
    setClearing(true)
    try {
      const result = await clearQuoteProduction(quoteId)
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success('Gyártás hozzárendelés törölve.')
      setClearConfirmOpen(false)
      onOpenChange(false)
      onSuccess()
    } finally {
      setClearing(false)
    }
  }

  const busy = loading || clearing || suggestLoading

  const calendar = useMemo(
    () => new Map(suggestion?.calendarEntries ?? []),
    [suggestion]
  )
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(productionDate)
  const isOffDay =
    Boolean(suggestion) && validDate && !isWorkdayYmd(productionDate, calendar)

  const displayReadyYmd = suggestion
    ? validDate
      ? computeReadyEtaYmd({
          productionDate,
          fm: suggestion.cuttingFm,
          hasEdge: suggestion.hasEdge,
          machineType:
            suggestion.machineTypes[machineId] ??
            suggestion.machineTypes[suggestion.machineId] ??
            'auto',
          slipWorkdays: suggestion.machineSlips[machineId] ?? 0,
          todayYmd: suggestion.todayYmd,
          calendar
        })
      : suggestion.readyEta
    : null

  const selectedMachineName =
    machines.find((m) => m.id === machineId)?.name ?? suggestion?.machineName

  const cutYmd = productionDate || suggestion?.productionDate || ''
  const chipKey =
    machineId || suggestion?.machineId || suggestion?.machineName || ''
  const chipName = selectedMachineName ?? suggestion?.machineName ?? ''
  const suggestionDiffers = Boolean(
    suggestion && machineId && suggestion.machineId !== machineId
  )

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!loading && !clearing) onOpenChange(next)
        }}
      >
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>
              {isEdit ? 'Gyártás módosítása' : 'Gyártásba adás'}
            </DialogTitle>
            <DialogDescription>
              Megrendelés: <strong>{orderNumber}</strong>. Gép és dátum
              kötelező; a vonalkód a „Hol készül?” ágtól függ.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {!isEdit || suggestion || suggestNote || suggestLoading ? (
              <div
                className={
                  suggestion || suggestLoading
                    ? 'rounded-md border border-border bg-surface px-3 py-2'
                    : 'rounded-md border border-info/25 bg-info-soft px-3 py-2 text-body text-info-ink'
                }
                aria-busy={suggestLoading}
              >
                {suggestLoading ? (
                  <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2">
                    <Loader2
                      className="size-5 shrink-0 animate-spin text-ink-muted"
                      aria-hidden
                    />
                    <span className="text-body text-ink-secondary">
                      Javaslat számítása
                    </span>
                    <div className="ml-auto flex items-center gap-3">
                      <div className="h-4 w-24 animate-pulse rounded bg-subtle" />
                      <ArrowRight
                        className="size-4 text-ink-muted/50"
                        aria-hidden
                      />
                      <div className="h-6 w-32 animate-pulse rounded-md bg-subtle" />
                    </div>
                  </div>
                ) : suggestion ? (
                  <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="flex items-center gap-2">
                      {dirty ? (
                        <Pencil
                          className="size-[18px] shrink-0 text-ink-muted"
                          aria-hidden
                        />
                      ) : (
                        <CircleCheck
                          className="size-5 shrink-0 text-success"
                          aria-label="Javasolt"
                        />
                      )}
                      <span
                        className={cn(
                          'inline-flex max-w-[10rem] truncate rounded-sm px-2 py-0.5 text-[13px] font-semibold',
                          machineChipClass(chipKey)
                        )}
                        title={chipName}
                      >
                        {chipName}
                      </span>
                      {dirty ? (
                        <StatusBadge tone="warning">Módosítva</StatusBadge>
                      ) : null}
                      {suggestionDiffers ? (
                        <span className="text-hint text-ink-muted">
                          Javaslat: {suggestion?.machineName}
                        </span>
                      ) : null}
                    </div>

                    <div className="ml-auto flex items-center gap-3">
                      <div className="min-w-0">
                        <p className="text-hint text-ink-muted">Gyártás</p>
                        <p className="text-body font-medium text-ink">
                          {formatDayLabel(cutYmd)}
                        </p>
                      </div>
                      {displayReadyYmd ? (
                        <>
                          <ArrowRight
                            className="size-4 shrink-0 text-ink-muted"
                            aria-hidden
                          />
                          <div className="min-w-0">
                            <p className="text-hint text-ink-muted">
                              Várható kész
                            </p>
                            <p className="rounded-md bg-success-soft px-2 py-0.5 text-[16px] font-semibold leading-snug text-success-ink">
                              {formatDayLabel(displayReadyYmd)}
                            </p>
                          </div>
                        </>
                      ) : null}
                    </div>

                    {dirty || isEdit || suggestionDiffers ? (
                      <div className="flex w-full justify-end gap-1">
                        {dirty || suggestionDiffers ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={applySuggestion}
                          >
                            <Undo2 className="size-3.5" aria-hidden />
                            Javaslat átvétele
                          </Button>
                        ) : null}
                        {isEdit ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void requestFreshSuggestion()}
                          >
                            <RefreshCw className="size-3.5" aria-hidden />
                            Új javaslat
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="flex items-center gap-2">
                      <Info className="size-4 shrink-0" aria-hidden />
                      {suggestNote ?? 'Válassz gépet és napot.'}
                    </p>
                    {isEdit ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => void requestFreshSuggestion()}
                      >
                        Javaslat kérése
                      </Button>
                    ) : null}
                  </div>
                )}
              </div>
            ) : isEdit ? (
              <div className="flex justify-start">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void requestFreshSuggestion()}
                >
                  Új javaslat
                </Button>
              </div>
            ) : null}

            <FormField label="Gyártógép" htmlFor="assign-machine" required>
              {machines.length === 0 ? (
                <p className="rounded-md border border-warning/30 bg-warning-soft p-2 text-body text-warning-ink">
                  Nincs aktív gyártógép.{' '}
                  <Link
                    href="/torzsadatok/rendszer/gyartogepek"
                    className="font-medium underline"
                  >
                    Vedd fel a törzsben
                  </Link>
                  .
                </p>
              ) : (
                <MenuSelect
                  id="assign-machine"
                  value={machineId}
                  disabled={busy}
                  allowEmpty={false}
                  portal={false}
                  placeholder="Válassz gépet…"
                  options={machines.map((m) => ({
                    value: m.id,
                    label: m.name
                  }))}
                  onChange={(v) => {
                    setMachineId(v)
                    setDirty(true)
                  }}
                />
              )}
            </FormField>

            <FormField
              label="Gyártás dátuma"
              htmlFor="assign-date"
              required
            >
              <Input
                id="assign-date"
                type="date"
                value={productionDate}
                onChange={(e) => {
                  setProductionDate(e.target.value)
                  setDirty(true)
                }}
                disabled={busy}
              />
              {isOffDay ? (
                <p className="mt-1 text-hint text-warning-ink" role="status">
                  Ez szünnap — válassz munkanapot.
                </p>
              ) : null}
            </FormField>

            {turinovaOnly ? (
              <p className="text-hint text-ink-muted" role="status">
                {existingBarcode
                  ? `Vonalkód: ${existingBarcode}`
                  : 'A vonalkód az első kiadáskor jön létre.'}
                {hasPlanForSelected
                  ? ' Van mentett szabásterv ehhez a géphez.'
                  : null}
              </p>
            ) : (
              <fieldset className="space-y-2">
                <legend className="text-[13px] font-medium text-ink">
                  Hol készül?
                </legend>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || barcodeLockedRt}
                    aria-pressed={where === 'turinova'}
                    onClick={() => {
                      setWhere('turinova')
                      setWhereTouched(true)
                    }}
                    className={cn(
                      'rounded-md border px-3 py-1.5 text-[13px] font-semibold',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
                      where === 'turinova'
                        ? 'border-ink bg-ink text-white'
                        : 'border-border bg-surface text-ink hover:bg-subtle'
                    )}
                  >
                    Turinova
                  </button>
                  <button
                    type="button"
                    disabled={busy || barcodeLockedRt}
                    aria-pressed={where === 'korpusz'}
                    onClick={() => {
                      setWhere('korpusz')
                      setWhereTouched(true)
                    }}
                    className={cn(
                      'rounded-md border px-3 py-1.5 text-[13px] font-semibold',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
                      where === 'korpusz'
                        ? 'border-ink bg-ink text-white'
                        : 'border-border bg-surface text-ink hover:bg-subtle'
                    )}
                  >
                    Korpusz
                  </button>
                </div>
                {where === 'turinova' ? (
                  <p className="text-hint text-ink-muted" role="status">
                    {existingBarcode
                      ? `Vonalkód: ${existingBarcode}`
                      : 'A vonalkód az első kiadáskor jön létre.'}
                    {hasPlanForSelected
                      ? ' Van mentett szabásterv ehhez a géphez.'
                      : null}
                  </p>
                ) : null}
              </fieldset>
            )}

            {where === 'korpusz' || existingBarcode ? (
              <FormField
                label="Vonalkód"
                htmlFor="assign-barcode"
                required={where === 'korpusz' && !barcodeLockedRt}
                hint={
                  barcodeLockedRt
                    ? 'Turinova (R-T) kód — nem szerkeszthető.'
                    : where === 'korpusz'
                      ? 'Korpusz: R-B + 5 számjegy. USB olvasó ajánlott.'
                      : undefined
                }
              >
                <Input
                  ref={barcodeRef}
                  id="assign-barcode"
                  value={
                    where === 'turinova' && existingBarcode
                      ? existingBarcode
                      : barcode
                  }
                  onChange={(e) => {
                    const next = normalizeScannerBarcode(e.target.value)
                    setBarcode(next)
                    if (/^R-T/i.test(next)) {
                      setError(
                        'R-T kódot nem lehet kézzel megadni — azt a rendszer az első kiadáskor osztja.'
                      )
                    } else if (error?.includes('R-T')) {
                      setError(null)
                    }
                  }}
                  placeholder="R-B29492"
                  disabled={busy || barcodeReadOnly}
                  readOnly={barcodeReadOnly}
                  autoComplete="off"
                />
                {where === 'korpusz' &&
                !barcodeReadOnly &&
                !/^R-T/i.test(barcode) &&
                korpuszBarcodeWarning(barcode) ? (
                  <p className="mt-1 text-hint text-warning-ink" role="status">
                    {korpuszBarcodeWarning(barcode)}
                  </p>
                ) : null}
                {where === 'korpusz' &&
                isKorpuszBarcode(existingBarcode) &&
                !barcodeEditableRb ? (
                  <p className="mt-1 text-hint text-ink-muted" role="status">
                    Van kiadott szabásterv — a Korpusz kód már nem módosítható.
                  </p>
                ) : null}
              </FormField>
            ) : null}

            {error ? (
              <p className="text-body text-danger-ink" role="alert">
                {error}
              </p>
            ) : null}
          </div>

          <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="w-full sm:w-auto">
              {isEdit ? (
                <Button
                  type="button"
                  variant="danger"
                  disabled={busy}
                  onClick={() => setClearConfirmOpen(true)}
                >
                  Gyártás törlése
                </Button>
              ) : null}
            </div>
            <div className="flex w-full justify-end gap-2 sm:w-auto">
              <Button
                ref={cancelRef}
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                Mégse
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={loading}
                disabled={busy || machines.length === 0}
                onClick={() => void handleSubmit()}
              >
                {isEdit ? 'Módosítás' : 'Gyártásba adás'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={clearConfirmOpen}
        onOpenChange={(next) => {
          if (!clearing) setClearConfirmOpen(next)
        }}
        title="Gyártás törlése"
        description={
          isTurinovaBarcode(existingBarcode)
            ? 'Biztosan törölni szeretnéd a gyártás hozzárendelést? A státusz visszaáll Megrendelve-re. A Turinova vonalkód megmarad.'
            : isKorpuszBarcode(existingBarcode) && maxKiadas >= 1
              ? 'Biztosan törölni szeretnéd a gyártás hozzárendelést? A státusz visszaáll Megrendelve-re. A Korpusz vonalkód megmarad (van kiadott terv).'
              : 'Biztosan törölni szeretnéd a gyártás hozzárendelést? A státusz visszaáll Megrendelve-re, a vonalkód törlődik.'
        }
        confirmLabel="Törlés"
        variant="danger"
        loading={clearing}
        onConfirm={() => void handleClear()}
      />
    </>
  )
}
