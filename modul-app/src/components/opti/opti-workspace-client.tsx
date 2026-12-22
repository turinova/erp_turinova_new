'use client'

import { ScanSearch } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { MaterialPreviewColumn } from '@/components/opti/material-preview-column'
import {
  OptiCustomerStrip,
  type OptiCustomerDraft
} from '@/components/opti/opti-customer-strip'
import {
  OptiPanelTextImportDialog,
  type OptiTextImportCommitRow
} from '@/components/opti/opti-panel-text-import-dialog'
import {
  PartnerOptiSaveStrip,
  type PartnerOptiCustomerSnapshot
} from '@/components/opti/partner-opti-save-strip'
import { OptiQuoteStrip } from '@/components/opti/opti-quote-strip'
import { OptiResultsStrip } from '@/components/opti/opti-results-strip'
import { PanelsTable } from '@/components/opti/panels-table'
import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import { FormField } from '@/components/patterns/form-field'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'
import { Switch } from '@/components/ui/switch'
import type { OptiCuttingFeeConfig } from '@/lib/cutting-fees/queries'
import type { OptiCustomerOption } from '@/lib/customers/queries'
import { buildOptiQuote } from '@/lib/opti/build-opti-quote'
import {
  buildSavosOptimizeRequest,
  summarizeOptimizeResults,
  type OptiRunResult
} from '@/lib/opti/build-optimize-request'
import {
  eltehetoMinFromProfile,
  type CutMachineProfile
} from '@/lib/opti/machine-profile'
import { ELTEHETO_ALAP } from '@/lib/quotes/szabas-terkep-design'
import {
  OPTI_GABBIANI_HIANYZIK,
  OPTI_GABBIANI_HIANYZIK_PARTNER
} from '@/lib/opti/opti-gabbiani'
import {
  clearOptiSession,
  readOptiSession,
  sanitizeOptiSessionPanels,
  writeOptiSession,
  type OptiSessionCustomer
} from '@/lib/opti/opti-session'
import { PanthelyOldalPicker } from '@/components/opti/panthely-oldal-picker'
import { SzogvagasEdgeFields } from '@/components/opti/szogvagas-edge-fields'
import {
  createPanelDraft,
  parsePanthelyQuantity,
  PANTHELY_DEFAULT_OLDAL,
  PANTHELY_MAX,
  PANTHELY_MIN,
  panthelyEdgeMm,
  panthelySideText,
  type OptiPanelDraft,
  type PanthelyOldal
} from '@/lib/opti/panel-draft'
import {
  cornersFromLegacyShapeFields,
  countSzogCuts,
  cutFromRemain,
  defaultSzogCornerCut,
  emptySzogCorners,
  inferLegacyShapeFromCorners,
  normalizeSzogCorners,
  remainFromCut,
  szogDiagonalFinishedMm,
  szogFinishedStraightEdgesMm,
  validateSzogCorners,
  type SzogCornerCut,
  type SzogCornerId
} from '@/lib/opti/szogvagas-preview'
import type { OptimizationResult } from '@/lib/opti/optimization-types'
import {
  formatEdgeMaterialLabel,
  maxCrossMm,
  maxGrainMm,
  type OptiEdgeMaterialOption,
  type OptiSheetMaterialOption
} from '@/lib/opti/queries'
import type { QuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import { applyPersistedPanelIds } from '@/lib/quotes/snapshot'
import { cn } from '@/lib/utils'

type EdgeSlot = 'a' | 'b' | 'c' | 'd'

function livingEdgeSlots(
  szogActive: boolean,
  grainMm: number | null,
  crossMm: number | null,
  corners: SzogCornerCut[]
): Record<EdgeSlot, boolean> {
  if (
    !szogActive ||
    grainMm == null ||
    crossMm == null ||
    grainMm <= 0 ||
    crossMm <= 0 ||
    countSzogCuts(corners) === 0
  ) {
    return { a: true, b: true, c: true, d: true }
  }
  const finished = szogFinishedStraightEdgesMm(grainMm, crossMm, corners)
  return {
    a: finished.top > 0.5,
    b: finished.right > 0.5,
    c: finished.bottom > 0.5,
    d: finished.left > 0.5
  }
}

/** Körbe csak a létező (kész mm > 0) élekre + opcionálisan ferdére. */
function resolveAroundId(
  a: string,
  b: string,
  c: string,
  d: string,
  ferde = '',
  alive: Record<EdgeSlot, boolean> = { a: true, b: true, c: true, d: true },
  requireFerde = false
) {
  const ids: string[] = []
  if (alive.a) ids.push(a)
  if (alive.b) ids.push(b)
  if (alive.c) ids.push(c)
  if (alive.d) ids.push(d)
  if (requireFerde) ids.push(ferde)
  if (ids.length === 0) return ''
  const first = ids[0]!
  if (!first || ids.some((id) => id !== first)) return ''
  return first
}

type OptiWorkspaceClientProps = {
  tenantId: string
  sheetMaterials: OptiSheetMaterialOption[]
  edgeMaterials: OptiEdgeMaterialOption[]
  cuttingFee: OptiCuttingFeeConfig | null
  /** Aktív Gabbiani profil a sávos árazáshoz. Null: nincs ilyen gép. */
  savosProfile: CutMachineProfile | null
  customers: OptiCustomerOption[]
  initialEdit?: QuoteForOptiEdit | null
  editLoadError?: string | null
  /** Partner portal: fixed customer from profile, no staff picker. */
  mode?: 'staff' | 'partner'
  partnerCustomer?: PartnerOptiCustomerSnapshot | null
  companyLabel?: string | null
  description?: string
}

type FormErrors = {
  material?: string
  grain?: string
  cross?: string
  quantity?: string
  marking?: string
  panthely?: string
  szog?: string
}

export function OptiWorkspaceClient({
  tenantId,
  sheetMaterials,
  edgeMaterials,
  cuttingFee,
  savosProfile,
  customers,
  initialEdit = null,
  editLoadError = null,
  mode = 'staff',
  partnerCustomer = null,
  companyLabel = null,
  description
}: OptiWorkspaceClientProps) {
  const grainInputRef = useRef<HTMLInputElement>(null)
  const addPanelButtonRef = useRef<HTMLButtonElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  const shouldScrollToResultsRef = useRef(false)
  const sessionHydratedRef = useRef(false)
  const [sessionReady, setSessionReady] = useState(false)
  const isPartner = mode === 'partner'
  const sessionMode = isPartner ? 'partner' : 'staff'

  const isEditMode = Boolean(initialEdit?.editable)
  const editingQuoteId = isEditMode ? initialEdit!.id : null
  const persistSession = Boolean(tenantId) && !isEditMode

  const headerDescription =
    description ??
    (isEditMode
      ? 'Szerkesztés: a panelek betöltve. Futtasd az Optimalizálást, majd frissítsd az árajánlatot.'
      : 'Anyagot ritkán váltasz — a méreteket egymás után adod meg.')

  const [panels, setPanels] = useState<OptiPanelDraft[]>(() =>
    isEditMode ? initialEdit!.panels : []
  )
  const [editingPanelId, setEditingPanelId] = useState<string | null>(null)
  const [clearListOpen, setClearListOpen] = useState(false)
  const [optiResult, setOptiResult] = useState<OptiRunResult | null>(null)
  const [isOptimizing, setIsOptimizing] = useState(false)
  const [optiError, setOptiError] = useState<string | null>(null)

  const [sheetMaterialId, setSheetMaterialId] = useState('')
  /** Async keresőből választott anyagok, amik nincsenek az SSR listában. */
  const [extraSheets, setExtraSheets] = useState<OptiSheetMaterialOption[]>([])
  const [changingMaterial, setChangingMaterial] = useState(false)
  const [grainRaw, setGrainRaw] = useState('')
  const [crossRaw, setCrossRaw] = useState('')
  const [quantityRaw, setQuantityRaw] = useState('1')
  const [marking, setMarking] = useState('')
  const [edgeAId, setEdgeAId] = useState('')
  const [edgeBId, setEdgeBId] = useState('')
  const [edgeCId, setEdgeCId] = useState('')
  const [edgeDId, setEdgeDId] = useState('')
  /** Szögvágás ferde (vágott) él — csak szög aktív + van ferde szakasz. */
  const [edgeFerdeId, setEdgeFerdeId] = useState('')
  const [edgeAroundId, setEdgeAroundId] = useState('')
  /** Session: utoljára választott élzáró — következő él-select listáján elöl („Most”). */
  const [lastEdgeId, setLastEdgeId] = useState('')
  const edgeFocusAfterRef = useRef<(() => void) | null>(null)
  const [duplungolas, setDuplungolas] = useState(false)
  const [szogvagas, setSzogvagas] = useState(false)
  /** Szög forrásigazság: saroklevágások (kész él → along*). */
  const [szogCorners, setSzogCorners] = useState<SzogCornerCut[]>([])
  const [panthelyRaw, setPanthelyRaw] = useState('')
  const [panthelyOldal, setPanthelyOldal] = useState<PanthelyOldal>(
    PANTHELY_DEFAULT_OLDAL
  )
  const qtyBeforeDuplungRef = useRef<number | null>(null)
  const [errors, setErrors] = useState<FormErrors>({})
  const [textImportOpen, setTextImportOpen] = useState(false)
  const [sessionCustomer, setSessionCustomer] =
    useState<OptiCustomerDraft | null>(null)
  const [sessionProjectName, setSessionProjectName] = useState('')

  useEffect(() => {
    if (!persistSession) {
      setSessionReady(true)
      return
    }
    if (sessionHydratedRef.current) return
    sessionHydratedRef.current = true

    const saved = readOptiSession(tenantId, sessionMode)
    if (saved) {
      const { panels: validPanels, dropped } = sanitizeOptiSessionPanels(
        saved.panels,
        sheetMaterials,
        edgeMaterials
      )
      if (validPanels.length > 0) setPanels(validPanels)
      if (
        saved.sheetMaterialId &&
        sheetMaterials.some((m) => m.id === saved.sheetMaterialId)
      ) {
        setSheetMaterialId(saved.sheetMaterialId)
      }
      if (!isPartner && saved.customer?.name?.trim()) {
        setSessionCustomer(saved.customer as OptiCustomerDraft)
      }
      if (saved.projectName.trim()) {
        setSessionProjectName(saved.projectName)
      }
      if (dropped > 0) {
        toast.message(
          `${dropped} mentett panel kihagyva (törölt anyag vagy élzáró).`
        )
      }
    }
    setSessionReady(true)
  }, [
    persistSession,
    tenantId,
    sessionMode,
    sheetMaterials,
    edgeMaterials,
    isPartner
  ])

  useEffect(() => {
    if (!persistSession || !sessionReady) return
    writeOptiSession(tenantId, sessionMode, {
      v: 1,
      panels,
      sheetMaterialId,
      customer: isPartner
        ? null
        : ((sessionCustomer as OptiSessionCustomer | null) ?? null),
      projectName: sessionProjectName
    })
  }, [
    persistSession,
    sessionReady,
    tenantId,
    sessionMode,
    panels,
    sheetMaterialId,
    sessionCustomer,
    sessionProjectName,
    isPartner
  ])

  function resetOptiWorkspace() {
    setPanels([])
    setOptiResult(null)
    setOptiError(null)
    setEditingPanelId(null)
    setClearListOpen(false)
    clearDimensionAndEdges()
    setSessionCustomer(null)
    setSessionProjectName('')
    if (persistSession && tenantId) {
      clearOptiSession(tenantId, sessionMode)
    }
  }

  function handleSessionClearedAfterSave() {
    resetOptiWorkspace()
  }

  function handleClearListConfirm() {
    const count = panels.length
    resetOptiWorkspace()
    toast.message(
      count === 1 ? 'Lista ürítve (1 panel).' : `Lista ürítve (${count} panel).`
    )
  }

  const handleSessionCustomerChange = useCallback(
    (draft: OptiCustomerDraft, projectName: string) => {
      setSessionCustomer(draft)
      setSessionProjectName(projectName)
    },
    []
  )

  const allSheetMaterials = useMemo(() => {
    if (extraSheets.length === 0) return sheetMaterials
    const byId = new Map<string, OptiSheetMaterialOption>()
    for (const m of sheetMaterials) byId.set(m.id, m)
    for (const m of extraSheets) {
      if (!byId.has(m.id)) byId.set(m.id, m)
    }
    return [...byId.values()]
  }, [sheetMaterials, extraSheets])

  const selectedMaterial = useMemo(
    () => allSheetMaterials.find((m) => m.id === sheetMaterialId) ?? null,
    [allSheetMaterials, sheetMaterialId]
  )

  const quoteResult = useMemo(() => {
    if (!optiResult) return null
    return buildOptiQuote({
      optiResult,
      panels,
      sheetMaterials: allSheetMaterials,
      edgeMaterials,
      cuttingFee
    })
  }, [optiResult, panels, allSheetMaterials, edgeMaterials, cuttingFee])

  useEffect(() => {
    if (!optiResult || !shouldScrollToResultsRef.current) return
    shouldScrollToResultsRef.current = false
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    resultsRef.current?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start'
    })
  }, [optiResult])

  const maxGrain = selectedMaterial ? maxGrainMm(selectedMaterial) : null
  const maxCross = selectedMaterial ? maxCrossMm(selectedMaterial) : null

  const grainHint =
    selectedMaterial && maxGrain !== null && !errors.grain
      ? `Max: ${maxGrain} mm (${selectedMaterial.length_mm} − ${selectedMaterial.trim_left_mm} − ${selectedMaterial.trim_right_mm})`
      : undefined
  const crossHint =
    selectedMaterial && maxCross !== null && !errors.cross
      ? `Max: ${maxCross} mm (${selectedMaterial.width_mm} − ${selectedMaterial.trim_top_mm} − ${selectedMaterial.trim_bottom_mm})`
      : undefined

  /** Main-app parity: ha > max, a mező értéke a max lesz. */
  function clampDimensionRaw(raw: string, maxMm: number | null): string {
    const trimmed = raw.trim()
    if (!trimmed) return raw
    const num = Number.parseFloat(trimmed.replace(',', '.'))
    if (!Number.isFinite(num) || num <= 0) return raw
    if (maxMm !== null && num > maxMm) return String(maxMm)
    // Egész mm a mentéshez — tizedesből is egészre kerekítünk lefelé csak clampnál nem;
    // gépelés közben engedjük a nyers stringet, ha ≤ max.
    return raw
  }

  function clampQuantityRaw(raw: string): string {
    const digits = raw.replace(/[^\d]/g, '')
    if (!digits) return digits
    const num = Number.parseInt(digits, 10)
    if (!Number.isFinite(num) || num < 1) return digits === '0' ? '1' : digits
    return String(num)
  }

  function applyMaterialDimensionClamp(material: OptiSheetMaterialOption) {
    const gMax = maxGrainMm(material)
    const cMax = maxCrossMm(material)
    setGrainRaw((prev) => clampDimensionRaw(prev, gMax))
    setCrossRaw((prev) => clampDimensionRaw(prev, cMax))
  }

  const edgeOptions = useMemo(() => {
    const hasFavourites = edgeMaterials.some(
      (e) => e.favourite_priority !== null
    )
    const pinned =
      lastEdgeId && edgeMaterials.some((e) => e.id === lastEdgeId)
        ? lastEdgeId
        : ''

    function toOption(
      edge: OptiEdgeMaterialOption,
      group?: string
    ): { value: string; label: string; group?: string } {
      const star = edge.favourite_priority !== null ? '★ ' : ''
      return {
        value: edge.id,
        label: `${star}${formatEdgeMaterialLabel(edge)}`,
        ...(group ? { group } : {})
      }
    }

    const options: Array<{ value: string; label: string; group?: string }> = []
    if (pinned) {
      const edge = edgeMaterials.find((e) => e.id === pinned)
      if (edge) options.push(toOption(edge, 'Most'))
    }

    for (const edge of edgeMaterials) {
      if (edge.id === pinned) continue
      const group = hasFavourites
        ? edge.favourite_priority !== null
          ? 'Kedvencek'
          : 'Többi élzáró'
        : pinned
          ? 'Többi élzáró'
          : undefined
      options.push(toOption(edge, group))
    }
    return options
  }, [edgeMaterials, lastEdgeId])

  const grainMm = Number.parseInt(grainRaw, 10)
  const crossMm = Number.parseInt(crossRaw, 10)
  const previewGrain =
    Number.isFinite(grainMm) && grainMm > 0 ? grainMm : null
  const previewCross =
    Number.isFinite(crossMm) && crossMm > 0 ? crossMm : null
  const panthelyPreviewQty = parsePanthelyQuantity(panthelyRaw) ?? 0
  const panthelyActive = panthelyPreviewQty >= PANTHELY_MIN
  const panthelySquare =
    previewGrain != null && previewGrain === previewCross
  const panthelyEdgePreviewMm =
    previewGrain != null && previewCross != null
      ? panthelyEdgeMm(previewGrain, previewCross, panthelyOldal)
      : null

  useEffect(() => {
    if (!szogvagas) return
    if (previewGrain == null || previewCross == null) {
      setSzogvagas(false)
      setSzogCorners(emptySzogCorners())
      setEdgeFerdeId('')
    }
  }, [szogvagas, previewGrain, previewCross])

  // Ghost él: 0 mm kész oldalra ne maradjon élzáró (ferde helyettesíti)
  useEffect(() => {
    if (!szogvagas || previewGrain == null || previewCross == null) return
    if (countSzogCuts(szogCorners) === 0) return
    const alive = livingEdgeSlots(
      true,
      previewGrain,
      previewCross,
      szogCorners
    )
    const nextA = alive.a ? edgeAId : ''
    const nextB = alive.b ? edgeBId : ''
    const nextC = alive.c ? edgeCId : ''
    const nextD = alive.d ? edgeDId : ''
    if (nextA !== edgeAId) setEdgeAId(nextA)
    if (nextB !== edgeBId) setEdgeBId(nextB)
    if (nextC !== edgeCId) setEdgeCId(nextC)
    if (nextD !== edgeDId) setEdgeDId(nextD)
    const nextAround = resolveAroundId(
      nextA,
      nextB,
      nextC,
      nextD,
      edgeFerdeId,
      alive,
      true
    )
    if (nextAround !== edgeAroundId) setEdgeAroundId(nextAround)
  }, [
    szogvagas,
    szogCorners,
    previewGrain,
    previewCross,
    edgeAId,
    edgeBId,
    edgeCId,
    edgeDId,
    edgeFerdeId,
    edgeAroundId
  ])

  function clearSzogError() {
    if (!errors.szog) return
    setErrors((prev) => {
      const next = { ...prev }
      delete next.szog
      return next
    })
  }

  function handleSzogvagasChange(checked: boolean) {
    if (!checked) {
      setSzogvagas(false)
      setSzogCorners(emptySzogCorners())
      setEdgeFerdeId('')
      setEdgeAroundId((around) => {
        if (!around) return around
        return resolveAroundId(
          edgeAId,
          edgeBId,
          edgeCId,
          edgeDId,
          '',
          { a: true, b: true, c: true, d: true },
          false
        )
      })
      clearSzogError()
      return
    }
    if (previewGrain == null || previewCross == null) return
    const starter =
      defaultSzogCornerCut('TL', [], previewGrain, previewCross) ??
      ({
        corner: 'TL' as const,
        alongGrainMm: Math.max(20, Math.round(previewGrain * 0.3)),
        alongCrossMm: Math.max(20, Math.round(previewCross * 0.3))
      } satisfies SzogCornerCut)
    setSzogCorners([starter])
    setSzogvagas(true)
    // Körbe eddig A–D volt — szögön a ferde(k) is a kész alakhoz tartoznak
    if (edgeAroundId) {
      setEdgeFerdeId(edgeAroundId)
    }
    clearSzogError()
  }

  /** Preview sarok katt — v1: max 1, új választás lecseréli (nem kapcsolja ki). */
  function handleSelectSzogCorner(corner: SzogCornerId) {
    if (previewGrain == null || previewCross == null) return
    setSzogCorners((prev) => {
      const existing = prev.find((c) => c.corner === corner)
      if (existing) return [existing]
      const nextCut = defaultSzogCornerCut(
        corner,
        [],
        previewGrain,
        previewCross
      )
      if (!nextCut) return prev
      return [nextCut]
    })
    clearSzogError()
  }

  function handleChangeSzogCorner(
    corner: SzogCornerId,
    field: 'remainGrainMm' | 'remainCrossMm',
    raw: string
  ) {
    if (previewGrain == null || previewCross == null) return
    const remain =
      raw === '' ? 0 : Number.parseInt(raw, 10)
    if (raw !== '' && !Number.isFinite(remain)) return
    const remainSafe = raw === '' ? 0 : Math.max(0, remain)
    setSzogCorners((prev) =>
      prev.map((c) => {
        if (c.corner !== corner) return c
        const remainGrain =
          field === 'remainGrainMm'
            ? remainSafe
            : remainFromCut(previewGrain, c.alongGrainMm)
        const remainCross =
          field === 'remainCrossMm'
            ? remainSafe
            : remainFromCut(previewCross, c.alongCrossMm)
        return {
          corner,
          alongGrainMm: cutFromRemain(previewGrain, remainGrain),
          alongCrossMm: cutFromRemain(previewCross, remainCross)
        }
      })
    )
    clearSzogError()
  }

  function edgeLabel(id: string): string {
    if (!id) return ''
    const edge = edgeMaterials.find((e) => e.id === id)
    return edge ? formatEdgeMaterialLabel(edge) : ''
  }

  function invalidateOpti() {
    setOptiResult(null)
    setOptiError(null)
  }

  function clearDimensionAndEdges() {
    setGrainRaw('')
    setCrossRaw('')
    setQuantityRaw('1')
    setMarking('')
    setEdgeAId('')
    setEdgeBId('')
    setEdgeCId('')
    setEdgeDId('')
    setEdgeFerdeId('')
    setEdgeAroundId('')
    setDuplungolas(false)
    setSzogvagas(false)
    setSzogCorners(emptySzogCorners())
    setPanthelyRaw('')
    setPanthelyOldal(PANTHELY_DEFAULT_OLDAL)
    qtyBeforeDuplungRef.current = null
    setErrors({})
  }

  function handleDuplungolasChange(checked: boolean) {
    const qty = Number.parseInt(quantityRaw, 10)
    if (checked) {
      if (Number.isFinite(qty) && qty >= 1) {
        qtyBeforeDuplungRef.current = qty
        setQuantityRaw(String(qty * 2))
        toast.message(`Darabszám megduplázva: ${qty} → ${qty * 2}`)
      }
      setDuplungolas(true)
      return
    }
    const base = qtyBeforeDuplungRef.current
    if (base != null && Number.isFinite(qty) && qty === base * 2) {
      setQuantityRaw(String(base))
    } else if (Number.isFinite(qty) && qty >= 2 && qty % 2 === 0) {
      setQuantityRaw(String(qty / 2))
    }
    qtyBeforeDuplungRef.current = null
    setDuplungolas(false)
  }

  function focusGrain() {
    window.setTimeout(() => {
      grainInputRef.current?.focus()
      grainInputRef.current?.select()
    }, 0)
  }

  function focusAddPanelButton() {
    window.setTimeout(() => {
      addPanelButtonRef.current?.focus()
    }, 0)
  }

  function focusFirstEntryError(nextErrors: FormErrors) {
    const order: Array<[keyof FormErrors, string]> = [
      ['grain', 'opti-grain'],
      ['cross', 'opti-cross'],
      ['quantity', 'opti-qty'],
      ['marking', 'opti-mark'],
      ['panthely', 'opti-panthely'],
      ['szog', 'opti-szogvagas']
    ]
    for (const [key, id] of order) {
      if (nextErrors[key]) {
        window.setTimeout(() => {
          const el = document.getElementById(id)
          if (el instanceof HTMLElement) el.focus()
        }, 0)
        return
      }
    }
  }

  function loadPanelForEdit(panel: OptiPanelDraft) {
    setEditingPanelId(panel.id)
    setChangingMaterial(false)
    setSheetMaterialId(panel.sheetMaterialId)
    setGrainRaw(String(panel.grainMm))
    setCrossRaw(String(panel.crossMm))
    setQuantityRaw(String(panel.quantity))
    setMarking(panel.marking)
    setEdgeAId(panel.edgeAId ?? '')
    setEdgeBId(panel.edgeBId ?? '')
    setEdgeCId(panel.edgeCId ?? '')
    setEdgeDId(panel.edgeDId ?? '')
    const nextSzog = Boolean(panel.szogvagas)
    const nextFerde = nextSzog ? panel.edgeFerdeId ?? '' : ''
    setEdgeFerdeId(nextFerde)
    setEdgeAroundId(
      resolveAroundId(
        panel.edgeAId ?? '',
        panel.edgeBId ?? '',
        panel.edgeCId ?? '',
        panel.edgeDId ?? '',
        nextFerde,
        { a: true, b: true, c: true, d: true },
        nextSzog && Boolean(nextFerde)
      )
    )
    setDuplungolas(Boolean(panel.duplungolas))
    setSzogvagas(nextSzog)
    if (nextSzog) {
      const fromPanel = normalizeSzogCorners(panel.szogCorners)
      setSzogCorners(
        fromPanel.length > 0
          ? fromPanel
          : cornersFromLegacyShapeFields(
              panel.grainMm,
              panel.crossMm,
              panel.szogKind,
              panel.szogTrapShortMm,
              panel.szogTrapAxis
            )
      )
    } else {
      setSzogCorners(emptySzogCorners())
    }
    setPanthelyRaw(
      panel.panthelyfurasQuantity > 0
        ? String(panel.panthelyfurasQuantity)
        : ''
    )
    setPanthelyOldal(panel.panthelyfurasOldal ?? PANTHELY_DEFAULT_OLDAL)
    qtyBeforeDuplungRef.current =
      panel.duplungolas && panel.quantity >= 2 && panel.quantity % 2 === 0
        ? panel.quantity / 2
        : null
    setErrors({})
    focusGrain()
  }

  function cancelEdit() {
    setEditingPanelId(null)
    clearDimensionAndEdges()
    focusGrain()
  }

  function selectMaterial(
    id: string,
    picked: OptiSheetMaterialOption | null = null
  ) {
    const prevId = sheetMaterialId
    if (picked && !sheetMaterials.some((m) => m.id === picked.id)) {
      setExtraSheets((prev) =>
        prev.some((m) => m.id === picked.id) ? prev : [...prev, picked]
      )
    }
    setSheetMaterialId(id)
    setChangingMaterial(false)
    setErrors((prev) => ({ ...prev, material: undefined }))

    const material =
      picked ??
      allSheetMaterials.find((m) => m.id === id) ??
      sheetMaterials.find((m) => m.id === id) ??
      null

    if (id && id !== prevId && !editingPanelId) {
      clearDimensionAndEdges()
    } else if (material && id && id !== prevId && editingPanelId) {
      // Szerkesztés közben anyagváltás: méretek clamp az új maxra
      applyMaterialDimensionClamp(material)
      setErrors((prev) => ({
        ...prev,
        grain: undefined,
        cross: undefined
      }))
    }

    if (id) {
      focusGrain()
    }
  }

  function currentAliveEdges() {
    return livingEdgeSlots(
      szogvagas,
      previewGrain,
      previewCross,
      szogCorners
    )
  }

  function handleAroundChange(value: string) {
    setEdgeAroundId(value)
    if (value) {
      const alive = currentAliveEdges()
      setEdgeAId(alive.a ? value : '')
      setEdgeBId(alive.b ? value : '')
      setEdgeCId(alive.c ? value : '')
      setEdgeDId(alive.d ? value : '')
      if (szogvagas && countSzogCuts(szogCorners) > 0) {
        setEdgeFerdeId(value)
      }
      setLastEdgeId(value)
    }
    edgeFocusAfterRef.current = () => focusAddPanelButton()
  }

  function syncAroundAfterEdges(
    next: {
      a: string
      b: string
      c: string
      d: string
      ferde: string
    },
    alive = currentAliveEdges()
  ) {
    setEdgeAroundId((around) => {
      if (!around) return around
      return resolveAroundId(
        next.a,
        next.b,
        next.c,
        next.d,
        next.ferde,
        alive,
        szogvagas && countSzogCuts(szogCorners) > 0
      ) === around
        ? around
        : ''
    })
  }

  function setEdge(side: EdgeSlot, value: string) {
    const alive = currentAliveEdges()
    if (!alive[side]) return

    if (side === 'a') setEdgeAId(value)
    if (side === 'b') setEdgeBId(value)
    if (side === 'c') setEdgeCId(value)
    if (side === 'd') setEdgeDId(value)

    if (value) setLastEdgeId(value)

    const next = {
      a: side === 'a' ? value : edgeAId,
      b: side === 'b' ? value : edgeBId,
      c: side === 'c' ? value : edgeCId,
      d: side === 'd' ? value : edgeDId,
      ferde: edgeFerdeId
    }
    if (!alive.a) next.a = ''
    if (!alive.b) next.b = ''
    if (!alive.c) next.c = ''
    if (!alive.d) next.d = ''

    // Egyedi él → Körbe helper ne legyen félrevezető
    syncAroundAfterEdges(next, alive)

    // Választás után: következő üres *létező* él, különben ferde / Add.
    const order = (['a', 'c', 'd', 'b'] as const).filter((s) => alive[s])
    const start = order.indexOf(side)
    let focusId: string | null = null
    if (value && start >= 0) {
      for (let i = 1; i <= order.length; i++) {
        const s = order[(start + i) % order.length]!
        if (!next[s]) {
          focusId = `opti-edge-${s}`
          break
        }
      }
      if (
        !focusId &&
        szogvagas &&
        countSzogCuts(szogCorners) > 0 &&
        !next.ferde
      ) {
        focusId = 'opti-edge-ferde'
      }
    }
    edgeFocusAfterRef.current = () => {
      if (focusId) {
        const el = document.getElementById(focusId)
        if (el instanceof HTMLElement) {
          el.focus()
          return
        }
      }
      focusAddPanelButton()
    }
  }

  function setEdgeFerde(value: string) {
    setEdgeFerdeId(value)
    if (value) setLastEdgeId(value)
    const alive = currentAliveEdges()
    syncAroundAfterEdges(
      {
        a: alive.a ? edgeAId : '',
        b: alive.b ? edgeBId : '',
        c: alive.c ? edgeCId : '',
        d: alive.d ? edgeDId : '',
        ferde: value
      },
      alive
    )
    edgeFocusAfterRef.current = () => focusAddPanelButton()
  }

  function focusAfterEdgeClose() {
    const fn = edgeFocusAfterRef.current
    edgeFocusAfterRef.current = null
    if (fn) fn()
    else focusAddPanelButton()
  }

  function handleTextImportCommit(rows: OptiTextImportCommitRow[]) {
    if (!selectedMaterial || rows.length === 0) return
    const nextPanels = rows.map((row) =>
      createPanelDraft({
        sheetMaterialId: selectedMaterial.id,
        sheetMaterialName: selectedMaterial.name,
        grainMm: row.grainMm,
        crossMm: row.crossMm,
        quantity: row.quantity,
        marking: '',
        edgeAId,
        edgeBId,
        edgeCId,
        edgeDId,
        edgeALabel: edgeLabel(edgeAId),
        edgeBLabel: edgeLabel(edgeBId),
        edgeCLabel: edgeLabel(edgeCId),
        edgeDLabel: edgeLabel(edgeDId)
      })
    )
    setPanels((prev) => [...prev, ...nextPanels])
    invalidateOpti()
    focusGrain()
    toast.success(
      nextPanels.length === 1
        ? '1 panel hozzáadva az Opti listához.'
        : `${nextPanels.length} panel hozzáadva az Opti listához.`
    )
  }

  function handleSavePanel() {
    const nextErrors: FormErrors = {}

    if (!selectedMaterial) {
      nextErrors.material = 'Válassz táblás anyagot.'
      setChangingMaterial(true)
    }

    const grain = Number.parseInt(grainRaw, 10)
    const cross = Number.parseInt(crossRaw, 10)
    const quantity = Number.parseInt(quantityRaw, 10)

    if (!Number.isFinite(grain) || grain <= 0) {
      nextErrors.grain = 'Adj meg 0-nál nagyobb méretet.'
    } else if (maxGrain !== null && grain > maxGrain) {
      nextErrors.grain = `A max. ${maxGrain} mm.`
    }

    if (!Number.isFinite(cross) || cross <= 0) {
      nextErrors.cross = 'Adj meg 0-nál nagyobb méretet.'
    } else if (maxCross !== null && cross > maxCross) {
      nextErrors.cross = `A max. ${maxCross} mm.`
    }

    if (!Number.isFinite(quantity) || quantity < 1 || !Number.isInteger(quantity)) {
      nextErrors.quantity = 'A darabszám legalább 1 legyen (egész szám).'
    }

    if (marking.trim().length > 50) {
      nextErrors.marking = 'A jelölés legfeljebb 50 karakter.'
    }

    const panthely = parsePanthelyQuantity(panthelyRaw)
    if (panthely == null) {
      nextErrors.panthely = `Pánthely: 0 (nincs) vagy ${PANTHELY_MIN}–${PANTHELY_MAX} db.`
    }

    if (
      szogvagas &&
      Number.isFinite(grain) &&
      grain > 0 &&
      Number.isFinite(cross) &&
      cross > 0
    ) {
      if (countSzogCuts(szogCorners) === 0) {
        nextErrors.szog = 'Kattints egy sarokra a rajzon.'
      } else if (countSzogCuts(szogCorners) > 1) {
        nextErrors.szog = 'Csak egy sarok vágható — válassz másikat a rajzon.'
      } else {
        const cornerErrs = validateSzogCorners(szogCorners, grain, cross)
        if (cornerErrs.length > 0) {
          nextErrors.szog = cornerErrs[0]!.message
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      focusFirstEntryError(nextErrors)
      return
    }

    if (!selectedMaterial || panthely == null) return

    const aliveForSave = livingEdgeSlots(
      szogvagas,
      grain,
      cross,
      szogCorners
    )
    const ferdeForSave =
      szogvagas && countSzogCuts(szogCorners) > 0 ? edgeFerdeId : ''
    const edgeAForSave = aliveForSave.a ? edgeAId : ''
    const edgeBForSave = aliveForSave.b ? edgeBId : ''
    const edgeCForSave = aliveForSave.c ? edgeCId : ''
    const edgeDForSave = aliveForSave.d ? edgeDId : ''
    const legacyShape = szogvagas
      ? inferLegacyShapeFromCorners(szogCorners, grain, cross)
      : {
          szogKind: null,
          szogTrapShortMm: null,
          szogTrapAxis: null
        }
    const payload = {
      sheetMaterialId: selectedMaterial.id,
      sheetMaterialName: selectedMaterial.name,
      grainMm: grain,
      crossMm: cross,
      quantity,
      marking: marking.trim().slice(0, 50),
      edgeAId: edgeAForSave,
      edgeBId: edgeBForSave,
      edgeCId: edgeCForSave,
      edgeDId: edgeDForSave,
      edgeFerdeId: ferdeForSave,
      edgeALabel: edgeLabel(edgeAForSave),
      edgeBLabel: edgeLabel(edgeBForSave),
      edgeCLabel: edgeLabel(edgeCForSave),
      edgeDLabel: edgeLabel(edgeDForSave),
      edgeFerdeLabel: edgeLabel(ferdeForSave),
      duplungolas,
      szogvagas,
      szogCorners: szogvagas
        ? normalizeSzogCorners(szogCorners).slice(0, 1)
        : [],
      szogKind: legacyShape.szogKind,
      szogTrapShortMm: legacyShape.szogTrapShortMm,
      szogTrapAxis: legacyShape.szogTrapAxis,
      panthelyfurasQuantity: panthely,
      panthelyfurasOldal: panthely > 0 ? panthelyOldal : null
    }

    if (editingPanelId) {
      setPanels((prev) =>
        prev.map((p) =>
          p.id === editingPanelId
            ? {
                ...p,
                ...payload,
                edgeAId: payload.edgeAId || null,
                edgeBId: payload.edgeBId || null,
                edgeCId: payload.edgeCId || null,
                edgeDId: payload.edgeDId || null,
                edgeFerdeId: payload.edgeFerdeId || null,
                edgeFerdeLabel: payload.edgeFerdeLabel,
                marking: payload.marking.trim(),
                duplungolas: payload.duplungolas,
                szogvagas: payload.szogvagas,
                szogCorners: payload.szogCorners,
                szogKind: payload.szogKind,
                szogTrapShortMm: payload.szogTrapShortMm,
                szogTrapAxis: payload.szogTrapAxis,
                panthelyfurasQuantity: payload.panthelyfurasQuantity,
                panthelyfurasOldal: payload.panthelyfurasOldal
              }
            : p
        )
      )
      setEditingPanelId(null)
    } else {
      setPanels((prev) => [...prev, createPanelDraft(payload)])
    }

    invalidateOpti()
    clearDimensionAndEdges()
    focusGrain()
  }

  function handleDeletePanel(panel: OptiPanelDraft) {
    if (editingPanelId === panel.id) {
      setEditingPanelId(null)
      clearDimensionAndEdges()
    }
    setPanels((prev) => prev.filter((p) => p.id !== panel.id))
    invalidateOpti()
    toast.message(
      `Panel törölve (${panel.grainMm} × ${panel.crossMm} mm).`
    )
  }

  const handleOptimize = useCallback(async () => {
    if (panels.length === 0 || isOptimizing) return
    setIsOptimizing(true)
    setOptiError(null)
    try {
      if (!savosProfile) {
        setOptiError(
          isPartner ? OPTI_GABBIANI_HIANYZIK_PARTNER : OPTI_GABBIANI_HIANYZIK
        )
        return
      }
      const body = buildSavosOptimizeRequest(
        panels,
        allSheetMaterials,
        savosProfile,
        edgeMaterials
      )
      if (body.materials.length === 0) {
        setOptiError(
          'Nincs érvényes táblás anyag a panelekhez. Válassz újra anyagot.'
        )
        return
      }
      const response = await fetch('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      const data = (await response.json()) as
        | OptimizationResult[]
        | { error?: string; detail?: string }

      if (!response.ok) {
        setOptiError(
          !Array.isArray(data)
            ? data.detail || data.error || 'Az optimalizálás sikertelen.'
            : 'Az optimalizálás sikertelen.'
        )
        return
      }

      if (!Array.isArray(data)) {
        setOptiError('Érvénytelen válasz az optimalizálástól.')
        return
      }

      const kimaradt = data.flatMap((r) =>
        (r.unplaced ?? []).map((u) => {
          const meret = `${Math.round(u.w_mm)} × ${Math.round(u.h_mm)} mm`
          return u.reason ? `${meret}: ${u.reason}` : meret
        })
      )
      if (kimaradt.length) {
        setOptiResult(null)
        setOptiError(
          `Nem fér fel a táblára. ${kimaradt.join(' · ')}`
        )
        return
      }

      shouldScrollToResultsRef.current = true
      setOptiResult(summarizeOptimizeResults(data))
    } catch {
      setOptiError('Nem sikerült elérni az optimalizálást. Próbáld újra.')
    } finally {
      setIsOptimizing(false)
    }
  }, [panels, allSheetMaterials, edgeMaterials, savosProfile, isOptimizing])

  function handleEntryKeyDown(e: React.KeyboardEvent) {
    if (e.key !== 'Enter') return
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    handleSavePanel()
  }

  useEffect(() => {
    function onWindowKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return
      if (panels.length === 0 || isOptimizing) return
      const target = e.target
      if (
        target instanceof HTMLElement &&
        target.closest('[data-menu-select]')
      ) {
        return
      }
      e.preventDefault()
      void handleOptimize()
    }
    window.addEventListener('keydown', onWindowKeyDown)
    return () => window.removeEventListener('keydown', onWindowKeyDown)
  }, [panels.length, isOptimizing, handleOptimize])

  if (sheetMaterials.length === 0) {
    return (
      <div>
        <PageHeader
          title="Opti"
          description="Válassz anyagot, majd add meg a méreteket egymás után."
          icon={isPartner ? ScanSearch : undefined}
        />
        <section className="max-w-xl rounded-md border border-dashed border-border bg-subtle p-4">
          <p className="text-body font-medium text-ink">
            Még nincs táblás anyag.
          </p>
          <p className="mt-1 text-body text-ink-secondary">
            {isPartner
              ? 'A kapcsolt cégnek nincs aktív táblás anyaga. Kérdezd meg a céget, vagy válassz másik céget.'
              : 'Adj hozzá egyet a törzsadatokban, majd frissítsd ezt az oldalt.'}
          </p>
          {!isPartner ? (
            <Link
              href="/torzsadatok/alapanyagok/tablas-anyagok"
              className="mt-3 inline-flex h-8 items-center justify-center rounded-md border border-border bg-surface px-3 text-[13px] font-medium text-ink hover:bg-subtle"
            >
              Táblás anyagok
            </Link>
          ) : null}
        </section>
      </div>
    )
  }

  const entryEnabled = Boolean(selectedMaterial) && !changingMaterial
  const szogUnlocked =
    entryEnabled && previewGrain != null && previewCross != null
  const ferdeEdgeVisible =
    szogvagas && szogUnlocked && countSzogCuts(szogCorners) > 0
  const ferdeEdgeMm = ferdeEdgeVisible
    ? Math.round(szogDiagonalFinishedMm(szogCorners))
    : 0
  const aliveEdges = livingEdgeSlots(
    szogvagas && szogUnlocked,
    previewGrain,
    previewCross,
    szogCorners
  )
  const livingEdgeCount = (
    ['a', 'b', 'c', 'd'] as const
  ).filter((s) => aliveEdges[s]).length

  return (
    <div
      className={cn('space-y-3', panels.length > 0 && 'pb-24')}
    >
      <PageHeader
        title="Opti"
        description={headerDescription}
        icon={isPartner ? ScanSearch : undefined}
      />

      {editLoadError ? (
        <p
          className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-body text-danger-ink"
          role="alert"
        >
          {editLoadError}
          {initialEdit ? (
            <>
              {' '}
              <Link
                href={`/ajanlatok/${initialEdit.id}`}
                className="font-medium underline underline-offset-2"
              >
                Vissza az árajánlathoz
              </Link>
            </>
          ) : (
            <>
              {' '}
              <Link
                href="/ajanlatok"
                className="font-medium underline underline-offset-2"
              >
                Árajánlatok
              </Link>
            </>
          )}
        </p>
      ) : null}

      {isEditMode && initialEdit ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-subtle px-3 py-2">
          <p className="text-body text-ink">
            Szerkesztés:{' '}
            <span className="font-semibold tabular-nums">
              {initialEdit.quote_number}
            </span>
            <span className="text-ink-secondary">
              {' '}
              — a nesting nincs visszatöltve, optimalizálj újra.
            </span>
          </p>
          <Link
            href={`/ajanlatok/${initialEdit.id}`}
            className="inline-flex h-8 shrink-0 items-center justify-center rounded-md border border-border bg-surface px-3 text-[13px] font-medium text-ink hover:bg-subtle"
          >
            Vissza az árajánlathoz
          </Link>
        </div>
      ) : null}

      {isEditMode && initialEdit && initialEdit.warnings.length > 0 ? (
        <div
          className="space-y-1 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-body text-warning-ink"
          role="status"
        >
          {initialEdit.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </div>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Mobil: előnézet/anyag előbb */}
        <MaterialPreviewColumn
          className="order-1 lg:order-2 lg:sticky lg:top-14 lg:self-start"
          sheetMaterialId={sheetMaterialId}
          selectedMaterial={selectedMaterial}
          seedMaterials={
            selectedMaterial ? [selectedMaterial] : []
          }
          changing={changingMaterial}
          materialError={errors.material}
          grainMm={previewGrain}
          crossMm={previewCross}
          edgeAId={edgeAId}
          edgeBId={edgeBId}
          edgeCId={edgeCId}
          edgeDId={edgeDId}
          edgeFerdeId={edgeFerdeId}
          panthely={
            panthelyActive
              ? { count: panthelyPreviewQty, oldal: panthelyOldal }
              : null
          }
          szogvagas={szogvagas}
          szogCorners={szogCorners}
          onSelectSzogCorner={
            szogvagas && szogUnlocked ? handleSelectSzogCorner : undefined
          }
          szogCornerSelectDisabled={!entryEnabled}
          onChangeMaterialId={selectMaterial}
          onStartChange={() => setChangingMaterial(true)}
          onCancelChange={() => setChangingMaterial(false)}
        />

        <section
          className={
            entryEnabled
              ? 'order-2 rounded-md border border-border bg-surface p-3 lg:order-1'
              : 'order-2 rounded-md border border-dashed border-border bg-subtle p-3 opacity-70 lg:order-1'
          }
        >
          <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-h3 text-ink">
                {editingPanelId ? 'Panel szerkesztése' : 'Panel felvitele'}
              </h2>
              {editingPanelId ? (
                <p className="text-hint text-ink-secondary">
                  A kiválasztott sor adatai a formban. Mentés után új panelt
                  adhatsz hozzá.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {!entryEnabled ? (
                <p className="text-hint text-ink-secondary">
                  Előbb válassz anyagot
                  <span className="hidden lg:inline"> jobbra</span>
                  <span className="lg:hidden"> felül</span>.
                </p>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={Boolean(editingPanelId)}
                  onClick={() => setTextImportOpen(true)}
                >
                  Import…
                </Button>
              )}
            </div>
          </div>

          <fieldset
            disabled={!entryEnabled}
            className="min-w-0 space-y-2.5 disabled:pointer-events-none"
          >
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <FormField
                label="Szálirány"
                htmlFor="opti-grain"
                required
                error={errors.grain}
                hint={grainHint}
              >
                <div className="relative">
                  <Input
                    ref={grainInputRef}
                    id="opti-grain"
                    value={grainRaw}
                    onChange={(e) => {
                      setGrainRaw(clampDimensionRaw(e.target.value, maxGrain))
                      setErrors((prev) => ({ ...prev, grain: undefined }))
                    }}
                    onKeyDown={handleEntryKeyDown}
                    inputMode="numeric"
                    className="pr-10"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-hint text-ink-muted">
                    mm
                  </span>
                </div>
              </FormField>

              <FormField
                label="Keresztirány"
                htmlFor="opti-cross"
                required
                error={errors.cross}
                hint={crossHint}
              >
                <div className="relative">
                  <Input
                    id="opti-cross"
                    value={crossRaw}
                    onChange={(e) => {
                      setCrossRaw(clampDimensionRaw(e.target.value, maxCross))
                      setErrors((prev) => ({ ...prev, cross: undefined }))
                    }}
                    onKeyDown={handleEntryKeyDown}
                    inputMode="numeric"
                    className="pr-10"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-hint text-ink-muted">
                    mm
                  </span>
                </div>
              </FormField>

              <FormField
                label="Darab"
                htmlFor="opti-qty"
                required
                error={errors.quantity}
                hint={
                  !errors.quantity ? 'Egész szám, legalább 1' : undefined
                }
              >
                <Input
                  id="opti-qty"
                  value={quantityRaw}
                  onChange={(e) => {
                    setQuantityRaw(clampQuantityRaw(e.target.value))
                    setErrors((prev) => ({ ...prev, quantity: undefined }))
                  }}
                  onKeyDown={handleEntryKeyDown}
                  inputMode="numeric"
                />
              </FormField>

              <FormField
                label="Jelölés"
                htmlFor="opti-mark"
                optionalLabel
                error={errors.marking}
                hint={
                  !errors.marking
                    ? `${marking.length}/50`
                    : undefined
                }
              >
                <Input
                  id="opti-mark"
                  value={marking}
                  onChange={(e) => {
                    setMarking(e.target.value.slice(0, 50))
                    setErrors((prev) => ({ ...prev, marking: undefined }))
                  }}
                  onKeyDown={handleEntryKeyDown}
                  placeholder="pl. A1"
                  autoComplete="off"
                  maxLength={50}
                />
              </FormField>
            </div>

            <div className="border-t border-border pt-2.5">
              <div
                className={cn(
                  'grid gap-2',
                  livingEdgeCount <= 2
                    ? 'sm:grid-cols-2'
                    : 'sm:grid-cols-2 xl:grid-cols-4'
                )}
              >
                {aliveEdges.a ? (
                  <EdgeSelect
                    id="opti-edge-a"
                    label="Hosszú felső"
                    value={edgeAId}
                    options={edgeOptions}
                    disabled={edgeMaterials.length === 0}
                    onChange={(v) => setEdge('a', v)}
                    submitOnEnter={handleSavePanel}
                    focusAfterClose={focusAfterEdgeClose}
                  />
                ) : null}
                {aliveEdges.c ? (
                  <EdgeSelect
                    id="opti-edge-c"
                    label="Hosszú alsó"
                    value={edgeCId}
                    options={edgeOptions}
                    disabled={edgeMaterials.length === 0}
                    onChange={(v) => setEdge('c', v)}
                    submitOnEnter={handleSavePanel}
                    focusAfterClose={focusAfterEdgeClose}
                  />
                ) : null}
                {aliveEdges.d ? (
                  <EdgeSelect
                    id="opti-edge-d"
                    label="Széles bal"
                    value={edgeDId}
                    options={edgeOptions}
                    disabled={edgeMaterials.length === 0}
                    onChange={(v) => setEdge('d', v)}
                    submitOnEnter={handleSavePanel}
                    focusAfterClose={focusAfterEdgeClose}
                  />
                ) : null}
                {aliveEdges.b ? (
                  <EdgeSelect
                    id="opti-edge-b"
                    label="Széles jobb"
                    value={edgeBId}
                    options={edgeOptions}
                    disabled={edgeMaterials.length === 0}
                    onChange={(v) => setEdge('b', v)}
                    submitOnEnter={handleSavePanel}
                    focusAfterClose={focusAfterEdgeClose}
                  />
                ) : null}
              </div>
              {ferdeEdgeVisible ? (
                <div className="mt-2 max-w-sm">
                  <EdgeSelect
                    id="opti-edge-ferde"
                    label="Ferde él"
                    value={edgeFerdeId}
                    options={edgeOptions}
                    disabled={edgeMaterials.length === 0}
                    onChange={setEdgeFerde}
                    submitOnEnter={handleSavePanel}
                    focusAfterClose={focusAfterEdgeClose}
                  />
                  <p className="mt-1 text-hint text-ink-muted">
                    Az átló / ferde élzárása · {ferdeEdgeMm} mm
                  </p>
                </div>
              ) : null}
            </div>

            <div className="border-t border-border pt-2.5">
              <FormField
                label="Élzárás körbe"
                htmlFor="opti-edge-around"
                optionalLabel
                className="max-w-sm"
                hint={
                  ferdeEdgeVisible
                    ? 'Kész alak összes éle, ferde is.'
                    : undefined
                }
              >
                <MenuSelect
                  id="opti-edge-around"
                  value={edgeAroundId}
                  options={edgeOptions}
                  placeholder="Nincs"
                  emptyLabel="Nincs"
                  disabled={edgeMaterials.length === 0}
                  searchable
                  searchPlaceholder="Keresés élzáró…"
                  onChange={handleAroundChange}
                  submitOnEnter={handleSavePanel}
                  focusAfterClose={focusAfterEdgeClose}
                />
              </FormField>
            </div>

            <div className="space-y-1.5 border-t border-border pt-3">
              <p className="text-hint font-medium text-ink-secondary">
                Megmunkálás
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Switch
                  id="opti-duplungolas"
                  checked={duplungolas}
                  onCheckedChange={handleDuplungolasChange}
                  disabled={!entryEnabled}
                  label="Duplung"
                  title="Bekapcsoláskor a darabszám ×2 (kikapcsoláskor vissza)."
                />
                <Switch
                  id="opti-szogvagas"
                  checked={szogvagas}
                  onCheckedChange={handleSzogvagasChange}
                  disabled={!szogUnlocked}
                  label="Szögvágás"
                  title={
                    szogUnlocked
                      ? 'Sarok a rajzon, majd a két kész él.'
                      : 'Előbb add meg a szál × kereszt méretet.'
                  }
                />
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="opti-panthely"
                    className="text-label text-ink"
                  >
                    Pánthely
                  </label>
                  <Input
                    id="opti-panthely"
                    inputMode="numeric"
                    value={panthelyRaw}
                    disabled={!entryEnabled}
                    placeholder="0"
                    aria-invalid={Boolean(errors.panthely)}
                    aria-describedby={
                      errors.panthely
                        ? 'opti-panthely-error'
                        : 'opti-panthely-hint'
                    }
                    className="h-8 w-14 tabular-nums"
                    onKeyDown={handleEntryKeyDown}
                    onChange={(e) => {
                      setPanthelyRaw(e.target.value)
                      if (errors.panthely) {
                        setErrors((prev) => {
                          const next = { ...prev }
                          delete next.panthely
                          return next
                        })
                      }
                    }}
                  />
                  <PanthelyOldalPicker
                    value={panthelyOldal}
                    square={panthelySquare}
                    disabled={!entryEnabled || !panthelyActive}
                    onChange={setPanthelyOldal}
                    onEnter={handleSavePanel}
                  />
                  <span
                    className="text-hint tabular-nums text-ink-secondary"
                    aria-live="polite"
                  >
                    {panthelyActive && panthelyEdgePreviewMm != null
                      ? `${panthelySideText(
                          panthelyOldal,
                          previewGrain ?? undefined,
                          previewCross ?? undefined
                        ).replace(/^./, (ch) => ch.toUpperCase())}: ${panthelyEdgePreviewMm} mm`
                      : null}
                  </span>
                </div>
              </div>
              <p id="opti-panthely-hint" className="text-hint text-ink-muted">
                Pánthely: 0 = nincs, {PANTHELY_MIN}–{PANTHELY_MAX} db / panel ·
                {panthelySquare
                  ? ' négyzetnél a szálirányú vagy a keresztirányú él'
                  : ' oldal a panel hosszabb vagy rövidebb oldala'}
              </p>
              {errors.panthely ? (
                <p
                  id="opti-panthely-error"
                  className="text-hint text-danger-ink"
                  role="alert"
                >
                  {errors.panthely}
                </p>
              ) : null}

              {errors.szog && !(szogvagas && szogUnlocked) ? (
                <p className="text-hint text-danger-ink" role="alert">
                  {errors.szog}
                </p>
              ) : null}
              {szogvagas && szogUnlocked && previewGrain != null && previewCross != null ? (
                <SzogvagasEdgeFields
                  grainMm={previewGrain}
                  crossMm={previewCross}
                  corners={szogCorners}
                  disabled={!entryEnabled}
                  onChangeCorner={handleChangeSzogCorner}
                  onEnter={handleSavePanel}
                />
              ) : null}
              {errors.szog && szogvagas && szogUnlocked ? (
                <p className="text-hint text-danger-ink" role="alert">
                  {errors.szog}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col items-end gap-1 pt-0.5">
              <div className="flex justify-end gap-2">
                {editingPanelId ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={cancelEdit}
                  >
                    Mégse
                  </Button>
                ) : null}
                <Button
                  ref={addPanelButtonRef}
                  type="button"
                  onClick={handleSavePanel}
                  disabled={!entryEnabled}
                >
                  {editingPanelId ? 'Panel mentése' : 'Panel hozzáadása'}
                </Button>
              </div>
              <p className="text-hint text-ink-muted">
                Enter ment · él után következő üres él · lista: Space / ↓ · X
                töröl
              </p>
            </div>
          </fieldset>
        </section>
      </div>

      {panels.length > 0 ? (
        <>
          <PanelsTable
            panels={panels}
            editingPanelId={editingPanelId}
            onEdit={loadPanelForEdit}
            onDelete={handleDeletePanel}
            onClearAll={() => setClearListOpen(true)}
          />

          {optiError ? (
            <p
              className="mx-auto max-w-lg rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-center text-body text-danger-ink"
              role="alert"
            >
              {optiError}
            </p>
          ) : null}
        </>
      ) : null}

      {optiResult ? (
        <div ref={resultsRef} className="space-y-4 scroll-mt-4">
          <OptiResultsStrip
            result={optiResult}
            sheetMaterials={allSheetMaterials}
            panels={panels}
            edgeMaterials={edgeMaterials}
            csikok={savosProfile?.csikok}
            eltehetoMin={
              savosProfile
                ? eltehetoMinFromProfile(savosProfile)
                : ELTEHETO_ALAP
            }
          />
          {isPartner ? (
            <p
              role="note"
              className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-body text-warning-ink"
            >
              <span className="font-semibold">A táblakiosztás csak tájékoztató.</span>{' '}
              A cég saját gépe és programja szerint szab — a végleges kiosztás
              eltérhet.
            </p>
          ) : null}
          {quoteResult ? <OptiQuoteStrip quote={quoteResult} /> : null}
          {quoteResult && isPartner && partnerCustomer ? (
            <PartnerOptiSaveStrip
              customer={partnerCustomer}
              companyLabel={companyLabel}
              panels={panels}
              quote={quoteResult}
              sheetMaterials={allSheetMaterials}
              quoteId={editingQuoteId}
              initialProjectName={
                isEditMode ? initialEdit?.project_name ?? null : null
              }
              initialSessionProjectName={
                persistSession ? sessionProjectName : null
              }
              onSessionProjectNameChange={
                persistSession ? setSessionProjectName : undefined
              }
              onSaveSuccess={
                persistSession ? handleSessionClearedAfterSave : undefined
              }
              onPanelsPersisted={(panelIds) =>
                setPanels((prev) => applyPersistedPanelIds(prev, panelIds))
              }
            />
          ) : null}
          {quoteResult && !isPartner ? (
            <OptiCustomerStrip
              customers={customers}
              panels={panels}
              quote={quoteResult}
              sheetMaterials={allSheetMaterials}
              quoteId={editingQuoteId}
              initialCustomer={isEditMode ? initialEdit?.customer ?? null : null}
              initialProjectName={
                isEditMode ? initialEdit?.project_name ?? null : null
              }
              initialDraft={persistSession ? sessionCustomer : null}
              initialSessionProjectName={
                persistSession ? sessionProjectName : null
              }
              onSessionCustomerChange={
                persistSession ? handleSessionCustomerChange : undefined
              }
              onSaveSuccess={
                persistSession ? handleSessionClearedAfterSave : undefined
              }
              onPanelsPersisted={(panelIds) =>
                setPanels((prev) => applyPersistedPanelIds(prev, panelIds))
              }
            />
          ) : null}
        </div>
      ) : null}

      {panels.length > 0 ? (
        <div
          className={cn(
            'fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/95 px-3 py-2.5',
            'backdrop-blur-sm supports-[backdrop-filter]:bg-surface/90',
            'md:left-[var(--sidebar-width)]'
          )}
        >
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
            <p className="text-body text-ink-secondary">
              <span className="font-medium tabular-nums text-ink">
                {panels.length}
              </span>{' '}
              panel a listában
              <span className="ml-2 text-hint text-ink-muted">
                Ctrl/⌘+Enter
              </span>
            </p>
            <Button
              type="button"
              variant="primary"
              onClick={() => void handleOptimize()}
              disabled={isOptimizing}
              loading={isOptimizing}
              className="min-w-[10rem]"
            >
              {isOptimizing
                ? 'Optimalizálás…'
                : optiResult
                  ? 'Újraoptimalizálás'
                  : 'Optimalizálás'}
            </Button>
          </div>
        </div>
      ) : null}

      {selectedMaterial ? (
        <OptiPanelTextImportDialog
          open={textImportOpen}
          onOpenChange={setTextImportOpen}
          materialLabel={selectedMaterial.name}
          maxGrainMm={maxGrain}
          maxCrossMm={maxCross}
          onCommit={handleTextImportCommit}
        />
      ) : null}

      <ConfirmDialog
        open={clearListOpen}
        onOpenChange={setClearListOpen}
        title="Lista ürítése"
        description={
          isEditMode
            ? `Biztosan törlöd a(z) ${panels.length} panelt? Az optimalizálás eredménye is elveszik. A mentett árajánlatot ez nem törli — csak az Opti listát.`
            : `Biztosan törlöd a(z) ${panels.length} panelt? Az optimalizálás eredménye is elveszik. A félkész munka a böngészőből is törlődik.`
        }
        confirmLabel="Lista ürítése"
        onConfirm={handleClearListConfirm}
      />
    </div>
  )
}

function EdgeSelect({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
  submitOnEnter,
  focusAfterClose
}: {
  id: string
  label: string
  value: string
  options: Array<{ value: string; label: string; hint?: string; group?: string }>
  disabled?: boolean
  onChange: (value: string) => void
  submitOnEnter?: () => void
  focusAfterClose?: () => void
}) {
  return (
    <FormField label={label} htmlFor={id} optionalLabel>
      <MenuSelect
        id={id}
        value={value}
        options={options}
        placeholder="Nincs"
        emptyLabel="Nincs"
        clearable
        disabled={disabled}
        searchable
        searchPlaceholder="Keresés élzáró…"
        onChange={onChange}
        submitOnEnter={submitOnEnter}
        focusAfterClose={focusAfterClose}
      />
    </FormField>
  )
}
