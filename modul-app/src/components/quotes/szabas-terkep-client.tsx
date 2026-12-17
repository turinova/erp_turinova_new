'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Undo2, X } from 'lucide-react'

import {
  VagasiTerkep,
  type VagasiNezet
} from '@/components/opti/vagasi-terkep'
import {
  SzabasTerkepBoardCanvas,
  type SzabasDragPiece
} from '@/components/quotes/szabas-terkep-board-canvas'
import { SzabasTerkepLeftRail } from '@/components/quotes/szabas-terkep-left-rail'
import { Button, buttonVariants } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { SavosResult } from '@/lib/opti/engine/savos-adapter'
import {
  elhelyez,
  meretSzinek,
  tablaBeallitas,
  type AnyagTerv,
  type Maradek,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import {
  forditHelyben,
  csoportEgyezik,
  helyek,
  holVan,
  legjobbHely,
  lerak,
  miertNem,
  nelkul,
  tapad,
  ujCsoport,
  ujTabla,
  varolistara,
  type Csoport,
  type Hely
} from '@/lib/opti/engine/szerkeszto'
import {
  anyagTervFromPlan,
  syncMaterialPlanFromAnyagTerv
} from '@/lib/opti/szabas-terv-sync'
import {
  alapFingerprint,
  clearAllKeziSessionsForQuote,
  clearKeziSession,
  hydrateKeziMaterials,
  saveKeziSession
} from '@/lib/opti/szabas-kezi-session'
import {
  buildSavosOptimizeRequest,
  describeMaterialOverride,
  summarizeOptimizeResults,
  type SavosPlanMaterialOverride
} from '@/lib/opti/build-optimize-request'
import { SzabasAnyagBeallitasokDialog } from '@/components/quotes/szabas-anyag-beallitasok-dialog'
import { SzabasCsikModositottDialog } from '@/components/quotes/szabas-csik-modositott-dialog'
import { listModositottSorok } from '@/lib/opti/csik-modositott'
import type { CsikBeallitas } from '@/lib/opti/engine/csikok'
import {
  buildGyartasiSorok,
  resolveGyartasiSor
} from '@/lib/opti/gyartasi-sorok'
import {
  canExportMachineFiles,
  eltehetoMinFromProfile,
  FURESZ_VALTOZOTT_UZENET,
  planKerfMatchesProfile,
  resolveCutMachineProfile,
  type CutMachineKind,
  type CutMachineProfile
} from '@/lib/opti/machine-profile'
import { ELTEHETO_ALAP } from '@/lib/quotes/szabas-terkep-design'
import { resolveOrderPanel } from '@/lib/opti/szabas-cimke'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type {
  OptimizationResult,
  Placement
} from '@/lib/opti/optimization-types'
import type { OptiSheetMaterialOption } from '@/lib/opti/queries'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import {
  buildSavedPlan,
  clearPlanStorage,
  downloadExportFilesAsZip,
  exportAllMachineFilesFromPlan,
  exportMachineFilesFromPlan,
  listUnplacedFromPlan,
  loadPlanFromStorage,
  planHasTervHiba,
  planHasUnplaced,
  planMatchesPanels,
  planMaterialTervHibak,
  planMotorVerzioOk,
  REGI_MOTOR_UZENET,
  savePlanToStorage,
  slugMunkaNev,
  zipNameFromExportFiles,
  type SzabasSavedPlan
} from '@/lib/opti/szabas-plan'
import { SZABAS } from '@/lib/quotes/szabas-terkep-design'
import { cn } from '@/lib/utils'

export type SzabasMachineOption = {
  id: string
  name: string
  machine_type: 'manual' | 'auto'
  cut_controller?: CutMachineKind | null
  cut_settings?: Record<string, unknown> | null
}

export type SzabasTerkepClientProps = {
  quoteId: string
  customerName: string
  projectName: string | null
  exitHref: string
  panels: OptiPanelDraft[]
  sheetMaterials: OptiSheetMaterialOption[]
  edgeMaterials?: OptiEdgeMaterialOption[]
  machines: SzabasMachineOption[]
  /** Céges műhelyszabályok → profil csikok. */
  workshopCsikok?: CsikBeallitas | null
}

type OptimizeStatus = 'loading' | 'ready' | 'error' | 'empty'

/** Várakozó megjelenítés (AnyagTerv.varakozo). */
type WaitingPiece = {
  id: string
  wMm: number
  hMm: number
  sizeText: string
  fill: string
}

type DragState = {
  piece: SzabasDragPiece
  x: number
  y: number
  overWaiting: boolean
  /** Aktív húzás (5 px után). */
  active: boolean
  fromWaiting: boolean
  /** Kiindulási tábla index, -1 = várakozó. */
  fromTabla: number
  /** Aktuális cél tábla index (húzás közben válthat). */
  targetTabla: number
  /** Snapshot visszaállításhoz. */
  eredeti: AnyagTerv
  helyLista: Hely[]
  hely: Hely | null
  okText: string | null
  fordulva: boolean
  /** Régi hely a táblán (halvány keret). */
  regiCel: Maradek | null
  /** Pointer → darab közép offset (mm, bal alsó). */
  grabOffX: number
  grabOffY: number
  /** Darab méret a húzott állásban. */
  dragSzel: number
  dragMag: number
  /** Thumb fölött (board_id), 0,5 mp után vált. */
  hoverBoardId: number | null
}

/** Egy lépés: terv + csoportok (szálegybefutó). */
type EditSnapshot = {
  terv: AnyagTerv
  csoportok: Csoport[]
}

/** Anyagonkénti visszavonás (Zustand helyett — nincs a stackben). */
type EditHistory = {
  mult: EditSnapshot[]
  jelen: EditSnapshot
  jovo: EditSnapshot[]
}

const HISTORY_MAX = 100

export function SzabasTerkepClient({
  quoteId,
  customerName,
  projectName,
  exitHref,
  panels,
  sheetMaterials,
  edgeMaterials = [],
  machines,
  workshopCsikok = null
}: SzabasTerkepClientProps) {
  const projectLabel = projectName?.trim() || null

  const cutMachines = useMemo(
    () =>
      machines.filter((m) => resolveCutMachineProfile(m) != null),
    [machines]
  )

  const [machineId, setMachineId] = useState<string | null>(
    () => cutMachines[0]?.id ?? null
  )
  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === machineId) ?? null,
    [machines, machineId]
  )
  const selectedCutSettingsKey = selectedMachine?.cut_settings
    ? JSON.stringify(selectedMachine.cut_settings)
    : ''
  const profile: CutMachineProfile | null = useMemo(
    () =>
      selectedMachine
        ? resolveCutMachineProfile(
            selectedMachine,
            selectedMachine.cut_settings,
            workshopCsikok
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      selectedMachine?.id,
      selectedMachine?.cut_controller,
      selectedCutSettingsKey,
      workshopCsikok
    ]
  )
  const canExportThisMachine = Boolean(
    selectedMachine && canExportMachineFiles(selectedMachine) && profile
  )
  const eltehetoMin = profile
    ? eltehetoMinFromProfile(profile)
    : ELTEHETO_ALAP

  const [status, setStatus] = useState<OptimizeStatus>(() =>
    panels.length === 0 ? 'empty' : 'loading'
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [materials, setMaterials] = useState<OptimizationResult[]>([])
  const [savedPlan, setSavedPlan] = useState<SzabasSavedPlan | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(
    null
  )
  const [selectedBoardId, setSelectedBoardId] = useState<number | null>(null)
  /** Szabásterv anyagonkénti felülírások (CURSOR 12.). */
  const [overridesByMaterialId, setOverridesByMaterialId] = useState<
    Record<string, SavosPlanMaterialOverride>
  >({})
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [modositottOpen, setModositottOpen] = useState(false)
  /** Műhelyszabály kikapcsolva ezeken a rendeléssorokon (panel id). */
  const [csikokKihagy, setCsikokKihagy] = useState<string[]>([])
  /** Kézi átrendezés anyagonként — újraszámolás előtt rákérdez. */
  const [editedMaterialIds, setEditedMaterialIds] = useState<
    Record<string, boolean>
  >({})
  /** Anyagonkénti kézi terv (tablak + varakozo). Hiányzik → mentett terv. */
  const [anyagTervById, setAnyagTervById] = useState<
    Record<string, AnyagTerv>
  >({})
  /** Szálegybefutó csoportok anyagonként. */
  const [csoportokById, setCsoportokById] = useState<
    Record<string, Csoport[]>
  >({})
  /** Várakozó kijelölés sorrendben (csoportkészítéshez). */
  const [waitingSel, setWaitingSel] = useState<string[]>([])
  /** Optimalizált alap (Eredeti terv). */
  const [alapTervById, setAlapTervById] = useState<Record<string, AnyagTerv>>(
    {}
  )
  const [historyById, setHistoryById] = useState<Record<string, EditHistory>>(
    {}
  )
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null)
  const [editNotice, setEditNotice] = useState<string | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [vagasiNezet, setVagasiNezet] = useState<VagasiNezet>('terv')
  const waitingZoneRef = useRef<HTMLDivElement>(null)
  const boardSurfaceRef = useRef<HTMLDivElement>(null)
  const dragRafRef = useRef<number | null>(null)
  const dragRef = useRef<DragState | null>(null)
  dragRef.current = drag
  const boardHoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const boardHoverTargetRef = useRef<number | null>(null)
  const selectedBoardIdRef = useRef(selectedBoardId)
  selectedBoardIdRef.current = selectedBoardId
  const overridesRef = useRef(overridesByMaterialId)
  overridesRef.current = overridesByMaterialId
  const csikokKihagyRef = useRef(csikokKihagy)
  csikokKihagyRef.current = csikokKihagy

  const applyResults = useCallback(
    (
      data: OptimizationResult[],
      activeProfile: CutMachineProfile,
      mId: string,
      mName: string,
      opts?: {
        overrides?: Record<string, SavosPlanMaterialOverride>
        previousMaterials?: SzabasSavedPlan['materials']
        keepSelection?: boolean
        csikokKihagy?: string[]
      }
    ) => {
      const summarized = summarizeOptimizeResults(data)
      const overrides = opts?.overrides ?? overridesRef.current
      const kihagy = opts?.csikokKihagy ?? csikokKihagyRef.current

      if (summarized.materials.length === 0 && !opts?.previousMaterials?.length) {
        setMaterials([])
        setAnyagTervById({})
        setCsoportokById({})
        setWaitingSel([])
        setEditedMaterialIds({})
        setHistoryById({})
        setExportError(null)
        setStatus('empty')
        setSavedPlan(null)
        setCsikokKihagy([])
        clearPlanStorage(quoteId)
        clearAllKeziSessionsForQuote(quoteId)
        setSelectedMaterialId(null)
        setSelectedBoardId(null)
        return
      }

      const plan = buildSavedPlan({
        quoteId,
        machineId: mId,
        machineName: mName,
        profile: activeProfile,
        results: summarized.materials,
        overridesByMaterialId: overrides,
        previousMaterials: opts?.previousMaterials,
        csikokKihagy: kihagy
      })
      setCsikokKihagy(kihagy)
      const alapMap = Object.fromEntries(
        plan.materials.map((m) => [m.material_id, anyagTervFromPlan(m)])
      )
      setAlapTervById(alapMap)
      setHistoryById({})
      setSelectedPieceId(null)
      const hydrated = hydrateKeziMaterials(
        quoteId,
        mId,
        plan.materials,
        (m) => alapMap[m.material_id] ?? anyagTervFromPlan(m),
        syncMaterialPlanFromAnyagTerv
      )
      const nextPlan = { ...plan, materials: hydrated.materials }
      setAnyagTervById(hydrated.anyagById)
      setCsoportokById(hydrated.csoportokById)
      setWaitingSel([])
      setEditedMaterialIds(hydrated.edited)
      setSavedPlan(nextPlan)
      savePlanToStorage(nextPlan)
      setMaterials(nextPlan.materials.map((m) => m.result))
      setExportError(null)
      setStatus('ready')
      setOverridesByMaterialId((prev) => {
        const next = overrides
        if (
          Object.keys(prev).length === Object.keys(next).length &&
          Object.keys(next).every(
            (k) => JSON.stringify(prev[k]) === JSON.stringify(next[k])
          )
        ) {
          return prev
        }
        return next
      })

      if (!opts?.keepSelection) {
        const first = plan.materials[0]
        setSelectedMaterialId(first.material_id)
        const firstBoard =
          first.result.placements
            .map((p) => p.board_id || 1)
            .sort((a, b) => a - b)[0] ?? 1
        setSelectedBoardId(firstBoard)
      }
    },
    [quoteId]
  )

  useEffect(() => {
    if (panels.length === 0) {
      setStatus('empty')
      setMaterials([])
      setAnyagTervById({})
      setSavedPlan(null)
      setCsikokKihagy([])
      return
    }

    if (!profile || !selectedMachine) {
      setStatus('error')
      setErrorMessage(
        cutMachines.length === 0
          ? 'Nincs Gabbiani/Sigma gép a tenantnál. Add hozzá a gyártási gépekhez.'
          : 'Válassz Gabbiani vagy Sigma gépet.'
      )
      setMaterials([])
      setSavedPlan(null)
      return
    }

    // Mentett terv: ugyanaz a gép + placement ID-k a jelenlegi panelekre mutatnak.
    const cached = loadPlanFromStorage(quoteId)
    if (
      cached &&
      cached.machineId === selectedMachine.id &&
      cached.materials.length > 0 &&
      planMatchesPanels(cached, panels) &&
      planMotorVerzioOk(cached)
    ) {
      setSavedPlan(cached)
      setMaterials(cached.materials.map((m) => m.result))
      const cachedOv = cached.overridesByMaterialId ?? {}
      setOverridesByMaterialId((prev) => {
        if (
          Object.keys(prev).length === Object.keys(cachedOv).length &&
          Object.keys(cachedOv).every(
            (k) => JSON.stringify(prev[k]) === JSON.stringify(cachedOv[k])
          )
        ) {
          return prev
        }
        return cachedOv
      })
      const alapMap = Object.fromEntries(
        cached.materials.map((m) => [m.material_id, anyagTervFromPlan(m)])
      )
      setAlapTervById(alapMap)
      setHistoryById({})
      setSelectedPieceId(null)
      const hydrated = hydrateKeziMaterials(
        quoteId,
        selectedMachine.id,
        cached.materials,
        (m) => alapMap[m.material_id] ?? anyagTervFromPlan(m),
        syncMaterialPlanFromAnyagTerv
      )
      const nextPlan = { ...cached, materials: hydrated.materials }
      setAnyagTervById(hydrated.anyagById)
      setCsoportokById(hydrated.csoportokById)
      setWaitingSel([])
      setEditedMaterialIds(hydrated.edited)
      setCsikokKihagy(nextPlan.csikokKihagy ?? [])
      setSavedPlan(nextPlan)
      setMaterials(nextPlan.materials.map((m) => m.result))
      setStatus('ready')
      const first = nextPlan.materials[0]
      setSelectedMaterialId(first.material_id)
      const firstBoard =
        first.result.placements
          .map((p) => p.board_id || 1)
          .sort((a, b) => a - b)[0] ?? 1
      setSelectedBoardId(firstBoard)
      return
    }
    if (cached) clearPlanStorage(quoteId)

    let cancelled = false
    const overridesSnapshot = overridesRef.current

    async function run() {
      setStatus('loading')
      setErrorMessage(null)
      setSavedPlan(null)
      clearPlanStorage(quoteId)
      try {
        const body = buildSavosOptimizeRequest(
          panels,
          sheetMaterials,
          profile!,
          edgeMaterials,
          {
            overridesByMaterialId: overridesSnapshot,
            csikokKihagy: csikokKihagyRef.current
          }
        )
        if (body.materials.length === 0) {
          if (!cancelled) {
            setStatus('empty')
            setMaterials([])
            setAnyagTervById({})
          }
          return
        }

        // Szabástérkép: sávos motor. Árajánlat /opti továbbra is ensemble.
        const response = await fetch('/api/optimize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        })
        const data = (await response.json()) as
          | OptimizationResult[]
          | { error?: string; detail?: string }

        if (cancelled) return

        if (!response.ok) {
          setStatus('error')
          setErrorMessage(
            !Array.isArray(data)
              ? data.detail || data.error || 'Az optimalizálás sikertelen.'
              : 'Az optimalizálás sikertelen.'
          )
          setMaterials([])
          return
        }

        if (!Array.isArray(data)) {
          setStatus('error')
          setErrorMessage('Érvénytelen válasz az optimalizálástól.')
          setMaterials([])
          return
        }

        applyResults(data, profile!, selectedMachine!.id, selectedMachine!.name, {
          overrides: overridesSnapshot
        })
        setEditedMaterialIds({})
      } catch {
        if (!cancelled) {
          setStatus('error')
          setErrorMessage('Nem sikerült elérni az optimalizálást.')
          setMaterials([])
          setAnyagTervById({})
        }
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [
    panels,
    sheetMaterials,
    edgeMaterials,
    profile,
    selectedMachine?.id,
    selectedMachine?.name,
    cutMachines.length,
    quoteId,
    applyResults,
    machineId
  ])

  async function reoptimizeMaterials(
    materialIds: string[] | undefined,
    nextOverrides: Record<string, SavosPlanMaterialOverride>,
    nextKihagy?: string[]
  ) {
    if (!profile || !selectedMachine) return
    setStatus('loading')
    setErrorMessage(null)
    const kihagy = nextKihagy ?? csikokKihagyRef.current
    const clearIds =
      materialIds ??
      savedPlan?.materials.map((m) => m.material_id) ??
      []
    for (const id of clearIds) {
      clearKeziSession(quoteId, id, selectedMachine.id)
    }
    try {
      const body = buildSavosOptimizeRequest(
        panels,
        sheetMaterials,
        profile,
        edgeMaterials,
        {
          overridesByMaterialId: nextOverrides,
          onlyMaterialIds: materialIds,
          csikokKihagy: kihagy
        }
      )
      if (body.materials.length === 0) {
        setStatus('error')
        setErrorMessage('Nincs optimalizálható anyag.')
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
      if (!response.ok || !Array.isArray(data)) {
        setStatus('error')
        setErrorMessage(
          !Array.isArray(data)
            ? data.detail || data.error || 'Az optimalizálás sikertelen.'
            : 'Az optimalizálás sikertelen.'
        )
        return
      }
      applyResults(data, profile, selectedMachine.id, selectedMachine.name, {
        overrides: nextOverrides,
        previousMaterials:
          materialIds && savedPlan
            ? savedPlan.materials.filter(
                (m) => !materialIds.includes(m.material_id)
              )
            : undefined,
        keepSelection: Boolean(materialIds),
        csikokKihagy: kihagy
      })
      if (materialIds) {
        setEditedMaterialIds((prev) => {
          const n = { ...prev }
          for (const id of materialIds) delete n[id]
          return n
        })
      } else {
        setEditedMaterialIds({})
      }
    } catch {
      setStatus('error')
      setErrorMessage('Nem sikerült elérni az optimalizálást.')
    }
  }

  async function handleCsikToggle(forrasId: string, active: boolean) {
    if (!selectedMaterialId) return
    if (editedMaterialIds[selectedMaterialId]) {
      const ok = window.confirm(
        'A kézi átrendezés elvész. Újraszámoljuk?'
      )
      if (!ok) return
    }
    const next = active
      ? csikokKihagy.filter((id) => id !== forrasId)
      : [...new Set([...csikokKihagy, forrasId])]
    csikokKihagyRef.current = next
    setCsikokKihagy(next)
    await reoptimizeMaterials(
      [selectedMaterialId],
      overridesByMaterialId,
      next
    )
  }

  function handleMachineChange(nextId: string) {
    if (nextId === machineId) return
    // Gépváltás: átállított értékek maradnak, minden anyag újraszámolódik.
    clearPlanStorage(quoteId)
    clearAllKeziSessionsForQuote(quoteId)
    setSavedPlan(null)
    setCsikokKihagy([])
    setMaterials([])
    setExportError(null)
    setEditedMaterialIds({})
    setAnyagTervById({})
    setCsoportokById({})
    setWaitingSel([])
    setHistoryById({})
    setVagasiNezet('terv')
    setMachineId(nextId)
  }

  async function applyMaterialOverride(
    materialId: string,
    next: SavosPlanMaterialOverride | null
  ) {
    if (editedMaterialIds[materialId]) {
      const ok = window.confirm(
        'A kézi átrendezés elvész. Újraszámoljuk?'
      )
      if (!ok) return
    }
    const nextOverrides = { ...overridesByMaterialId }
    if (!next || Object.keys(next).length === 0) {
      delete nextOverrides[materialId]
    } else {
      nextOverrides[materialId] = next
    }
    setOverridesByMaterialId(nextOverrides)
    await reoptimizeMaterials([materialId], nextOverrides)
  }

  useEffect(() => {
    setVagasiNezet('terv')
  }, [selectedMaterialId, selectedBoardId])

  async function handleDownloadMachineFiles() {
    setExportError(null)
    if (!savedPlan || !machineId || !selectedMaterialId || !profile) {
      setExportError('Nincs mentett terv ehhez a géphez.')
      return
    }
    if (editedMaterialIds[selectedMaterialId]) {
      setExportError('Próba, nincs mentve — gépfájl tilos')
      return
    }
    if (!canExportThisMachine) {
      setExportError('Ehhez a géphez nem készül gépfájl (nincs vezérlés).')
      return
    }
    if (!planMotorVerzioOk(savedPlan)) {
      setExportError(REGI_MOTOR_UZENET)
      return
    }
    const mat = savedPlan.materials.find(
      (m) => m.material_id === selectedMaterialId
    )
    if (
      !mat ||
      !planKerfMatchesProfile(mat.beallitas?.furesz, profile.kerfMm)
    ) {
      setExportError(FURESZ_VALTOZOTT_UZENET)
      return
    }
    if (planHasUnplaced(savedPlan)) {
      const u = listUnplacedFromPlan(savedPlan)
      setExportError(
        `Kimaradt darabok (${u.length}): ${u
          .slice(0, 6)
          .map((x) => `${x.h_mm}×${x.w_mm}${x.reason ? ` (${x.reason})` : ''}`)
          .join(', ')}${u.length > 6 ? '…' : ''}`
      )
      return
    }
    if (planHasTervHiba(savedPlan, selectedMaterialId)) {
      const hibak = planMaterialTervHibak(savedPlan, selectedMaterialId).filter(
        (h) => h.suly === 'hiba'
      )
      setExportError(
        hibak.map((h) => `${h.tabla}. tábla: ${h.szoveg}`).join(' · ')
      )
      return
    }
    const figyelmeztetesek = planMaterialTervHibak(
      savedPlan,
      selectedMaterialId
    ).filter((h) => h.suly === 'figyelmeztetes')
    if (figyelmeztetesek.length) {
      const ok = window.confirm(
        `Figyelmeztetés a tervben:\n${figyelmeztetesek
          .map((h) => `• ${h.tabla}. tábla: ${h.szoveg}`)
          .join('\n')}\n\nMégis letöltöd a gépfájlt?`
      )
      if (!ok) return
    }
    try {
      const { files, warnings } = exportMachineFilesFromPlan({
        plan: savedPlan,
        machineId,
        materialId: selectedMaterialId,
        panels,
        sheetMaterials,
        customerName,
        edgeMaterials
      })
      const zipBase = zipNameFromExportFiles(
        files,
        slugMunkaNev(customerName, 'anyag')
      )
      await downloadExportFilesAsZip(files, `${zipBase}.zip`)
      if (warnings.length) {
        setExportError(warnings.slice(0, 3).join(' · '))
      }
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'A gépfájl letöltése sikertelen.'
      )
    }
  }

  async function handleDownloadAllMachineFiles() {
    setExportError(null)
    if (!savedPlan || !machineId || !profile) {
      setExportError('Nincs mentett terv ehhez a géphez.')
      return
    }
    if (anyKeziEdit) {
      setExportError('Próba, nincs mentve — gépfájl tilos')
      return
    }
    if (!canExportThisMachine) {
      setExportError('Ehhez a géphez nem készül gépfájl (nincs vezérlés).')
      return
    }
    if (!planMotorVerzioOk(savedPlan)) {
      setExportError(REGI_MOTOR_UZENET)
      return
    }
    if (
      !savedPlan.materials.every((m) =>
        planKerfMatchesProfile(m.beallitas?.furesz, profile.kerfMm)
      )
    ) {
      setExportError(FURESZ_VALTOZOTT_UZENET)
      return
    }
    if (planHasUnplaced(savedPlan)) {
      const u = listUnplacedFromPlan(savedPlan)
      setExportError(
        `Kimaradt darabok (${u.length}): ${u
          .slice(0, 6)
          .map((x) => `${x.h_mm}×${x.w_mm}${x.reason ? ` (${x.reason})` : ''}`)
          .join(', ')}${u.length > 6 ? '…' : ''}`
      )
      return
    }
    if (planHasTervHiba(savedPlan)) {
      setExportError('A tervben hiba van — gépfájl nem tölthető le.')
      return
    }
    const figyelmeztetesek = savedPlan.materials.flatMap((m) =>
      planMaterialTervHibak(savedPlan, m.material_id)
        .filter((h) => h.suly === 'figyelmeztetes')
        .map((h) => `${m.material_name}: ${h.tabla}. tábla: ${h.szoveg}`)
    )
    if (figyelmeztetesek.length) {
      const ok = window.confirm(
        `Figyelmeztetés a tervben:\n${figyelmeztetesek
          .slice(0, 8)
          .map((s) => `• ${s}`)
          .join('\n')}${figyelmeztetesek.length > 8 ? '\n…' : ''}\n\nMégis letöltöd az összes gépfájlt?`
      )
      if (!ok) return
    }
    try {
      const { files, warnings } = exportAllMachineFilesFromPlan({
        plan: savedPlan,
        machineId,
        panels,
        sheetMaterials,
        customerName,
        edgeMaterials
      })
      const zipBase = slugMunkaNev(customerName, 'osszes')
      await downloadExportFilesAsZip(files, `${zipBase}.zip`)
      if (warnings.length) {
        setExportError(warnings.slice(0, 3).join(' · '))
      }
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'Az összes gépfájl letöltése sikertelen.'
      )
    }
  }

  const hasUnplaced = savedPlan ? planHasUnplaced(savedPlan) : false
  const motorVerzioOk = savedPlan ? planMotorVerzioOk(savedPlan) : false
  const hasTervHiba = savedPlan ? planHasTervHiba(savedPlan) : false
  const kerfMatchesProfile = Boolean(
    savedPlan &&
      profile &&
      savedPlan.materials.every((m) =>
        planKerfMatchesProfile(m.beallitas?.furesz, profile.kerfMm)
      )
  )
  const selectedAnyagTerv = useMemo((): AnyagTerv | null => {
    if (!selectedMaterialId || !savedPlan) return null
    const mat = savedPlan.materials.find(
      (m) => m.material_id === selectedMaterialId
    )
    if (!mat) return null
    return anyagTervById[selectedMaterialId] ?? anyagTervFromPlan(mat)
  }, [anyagTervById, savedPlan, selectedMaterialId])

  const waitingCount = selectedAnyagTerv?.varakozo.length ?? 0
  const selectedIsEdited = Boolean(
    selectedMaterialId && editedMaterialIds[selectedMaterialId]
  )
  const anyKeziEdit = Object.values(editedMaterialIds).some(Boolean)

  const canExportBase =
    Boolean(savedPlan) &&
    canExportThisMachine &&
    !hasUnplaced &&
    !hasTervHiba &&
    motorVerzioOk &&
    kerfMatchesProfile &&
    savedPlan?.machineId === machineId &&
    waitingCount === 0
  /** Módosított (próba) tervből gépfájl tilos — mentés bekötéséig. */
  const canExportThisMaterial = canExportBase && !selectedIsEdited
  const canExportMachine = canExportBase && !anyKeziEdit
  const trimReduced = savedPlan?.materials.some((m) => m.szelezesCsokkentve) ?? false

  function isOverWaiting(clientX: number, clientY: number): boolean {
    const el = waitingZoneRef.current
    if (!el) return false
    const r = el.getBoundingClientRect()
    return (
      clientX >= r.left &&
      clientX <= r.right &&
      clientY >= r.top &&
      clientY <= r.bottom
    )
  }

  function boardIdUnderPoint(clientX: number, clientY: number): number | null {
    const el = document.elementFromPoint(clientX, clientY)
    const node = el?.closest?.('[data-szabas-board]') as HTMLElement | null
    if (!node) return null
    const n = Number(node.getAttribute('data-szabas-board'))
    return Number.isFinite(n) && n > 0 ? n : null
  }

  function clearBoardHoverTimer() {
    if (boardHoverTimerRef.current != null) {
      clearTimeout(boardHoverTimerRef.current)
      boardHoverTimerRef.current = null
    }
    boardHoverTargetRef.current = null
  }

  function syncPlanFromAnyagTerv(
    materialId: string,
    next: AnyagTerv,
    nextCsoportok: Csoport[]
  ) {
    if (!savedPlan || !machineId) return
    const mat = savedPlan.materials.find((m) => m.material_id === materialId)
    if (!mat) return
    const synced = syncMaterialPlanFromAnyagTerv(mat, next)
    setAnyagTervById((prev) => ({ ...prev, [materialId]: next }))
    setCsoportokById((prev) => ({ ...prev, [materialId]: nextCsoportok }))
    setSavedPlan({
      ...savedPlan,
      materials: savedPlan.materials.map((m) =>
        m.material_id === materialId ? synced : m
      )
    })
    setMaterials((prev) =>
      prev.map((m) => (m.material_id === materialId ? synced.result : m))
    )

    const alap =
      alapTervById[materialId] ?? anyagTervFromPlan(mat)
    const sameAsAlap =
      alapFingerprint(next) === alapFingerprint(alap) &&
      nextCsoportok.length === 0
    if (sameAsAlap) {
      setEditedMaterialIds((prev) => {
        if (!prev[materialId]) return prev
        const n = { ...prev }
        delete n[materialId]
        return n
      })
      clearKeziSession(quoteId, materialId, machineId)
    } else {
      setEditedMaterialIds((prev) => ({ ...prev, [materialId]: true }))
      saveKeziSession(
        quoteId,
        materialId,
        machineId,
        alap,
        next,
        nextCsoportok
      )
    }
  }

  /** Egy szerkesztő lépés + előzmény. */
  function applyAnyagTerv(
    materialId: string,
    next: AnyagTerv,
    nextCsoportok?: Csoport[]
  ) {
    if (!savedPlan) return
    const mat = savedPlan.materials.find((m) => m.material_id === materialId)
    if (!mat) return
    const current =
      anyagTervById[materialId] ?? anyagTervFromPlan(mat)
    const currentCsoportok = csoportokById[materialId] ?? []
    const csoportok = nextCsoportok ?? currentCsoportok
    const snapJelen: EditSnapshot = {
      terv: structuredClone(current),
      csoportok: structuredClone(currentCsoportok)
    }
    const snapNext: EditSnapshot = {
      terv: structuredClone(next),
      csoportok: structuredClone(csoportok)
    }
    setHistoryById((prev) => {
      const h = prev[materialId] ?? {
        mult: [],
        jelen: snapJelen,
        jovo: []
      }
      const mult = [...h.mult, structuredClone(h.jelen)].slice(-HISTORY_MAX)
      return {
        ...prev,
        [materialId]: {
          mult,
          jelen: snapNext,
          jovo: []
        }
      }
    })
    if (!alapTervById[materialId]) {
      setAlapTervById((prev) => ({
        ...prev,
        [materialId]: structuredClone(current)
      }))
    }
    syncPlanFromAnyagTerv(materialId, next, csoportok)
    setEditNotice(null)
  }

  function undoEdit() {
    if (!selectedMaterialId) return
    const h = historyById[selectedMaterialId]
    if (!h?.mult.length) return
    const prev = h.mult[h.mult.length - 1]!
    setHistoryById((all) => ({
      ...all,
      [selectedMaterialId]: {
        mult: h.mult.slice(0, -1),
        jelen: structuredClone(prev),
        jovo: [structuredClone(h.jelen), ...h.jovo].slice(0, HISTORY_MAX)
      }
    }))
    syncPlanFromAnyagTerv(
      selectedMaterialId,
      prev.terv,
      prev.csoportok
    )
  }

  function redoEdit() {
    if (!selectedMaterialId) return
    const h = historyById[selectedMaterialId]
    if (!h?.jovo.length) return
    const next = h.jovo[0]!
    setHistoryById((all) => ({
      ...all,
      [selectedMaterialId]: {
        mult: [...h.mult, structuredClone(h.jelen)].slice(-HISTORY_MAX),
        jelen: structuredClone(next),
        jovo: h.jovo.slice(1)
      }
    }))
    syncPlanFromAnyagTerv(
      selectedMaterialId,
      next.terv,
      next.csoportok
    )
  }

  function restoreOriginalPlan() {
    if (!selectedMaterialId) return
    const alap = alapTervById[selectedMaterialId]
    if (!alap) return
    applyAnyagTerv(selectedMaterialId, structuredClone(alap), [])
    setWaitingSel([])
  }

  function materialCsoportok(materialId: string): Csoport[] {
    return csoportokById[materialId] ?? []
  }

  function findCsoport(
    materialId: string,
    pieceId: string
  ): Csoport | undefined {
    return materialCsoportok(materialId).find((c) =>
      c.darabok.some((d) => d.id === pieceId)
    )
  }

  function rotateSelectedInPlace() {
    if (!selectedMaterialId || !selectedPlanMaterial || !selectedPieceId) return
    if (!selectedPlanMaterial.beallitas.forgathato) {
      setEditNotice('Szálirányos anyag, nem forgatható')
      return
    }
    if (findCsoport(selectedMaterialId, selectedPieceId)) {
      setEditNotice('Csoporttagot előbb bontsd szét')
      return
    }
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const out = forditHelyben(
      anyag,
      selectedPieceId,
      selectedPlanMaterial.beallitas,
      selectedPlanMaterial.hatarok
    )
    if (typeof out === 'string') {
      setEditNotice(out)
      return
    }
    setEditNotice(null)
    applyAnyagTerv(selectedMaterialId, out)
  }

  function clientToBoardMm(
    clientX: number,
    clientY: number,
    tb: { hossz: number; szel: number }
  ): { x: number; y: number } | null {
    const el = boardSurfaceRef.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return null
    const x = ((clientX - r.left) / r.width) * tb.hossz
    const ySvg = ((clientY - r.top) / r.height) * tb.szel
    return { x, y: tb.szel - ySvg }
  }

  function handlePieceDragStart(
    piece: SzabasDragPiece,
    event: { clientX: number; clientY: number; pointerId: number },
    opts?: { fromWaiting?: boolean }
  ) {
    if (!selectedMaterialId || !selectedPlanMaterial || selectedBoardId == null)
      return
    const fromWaiting = Boolean(opts?.fromWaiting)
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const fromTabla = fromWaiting ? -1 : holVan(anyag, piece.id)
    if (!fromWaiting && fromTabla < 0) return
    if (fromWaiting && holVan(anyag, piece.id) >= 0) return

    const beallitas = selectedPlanMaterial.beallitas
    const hatarok = selectedPlanMaterial.hatarok
    const dragCsoportok = materialCsoportok(selectedMaterialId)
    const dragCsoport = findCsoport(selectedMaterialId, piece.id)
    const dragMit: string | Csoport = dragCsoport ?? piece.id
    const dragIdk = dragCsoport
      ? dragCsoport.darabok.map((d) => d.id)
      : [piece.id]
    const ti = selectedBoardId - 1
    const tabla = anyag.tablak[ti]
    if (!tabla && !fromWaiting) return

    function tbFor(tiIdx: number) {
      const t = anyag.tablak[tiIdx]
      return t
        ? tablaBeallitas(t, beallitas)
        : { hossz: beallitas.hossz, szel: beallitas.szel }
    }
    const tb0 = tbFor(ti)

    const pt = clientToBoardMm(event.clientX, event.clientY, tb0)
    let regiCel: Maradek | null = null
    if (!fromWaiting && fromTabla === ti && tabla) {
      const rajz = elhelyez(tabla, beallitas)
      const cells = dragIdk
        .map((id) => rajz.darabok.find((q) => q.id === id))
        .filter(Boolean) as { x: number; y: number; szel: number; mag: number }[]
      if (cells.length) {
        const x = Math.min(...cells.map((c) => c.x))
        const y = Math.min(...cells.map((c) => c.y))
        regiCel = {
          x,
          y,
          szel: Math.max(...cells.map((c) => c.x + c.szel)) - x,
          mag: Math.max(...cells.map((c) => c.y + c.mag)) - y
        }
      }
    }

    const grabOffX = pt && regiCel ? pt.x - (regiCel.x + regiCel.szel / 2) : 0
    const grabOffY = pt && regiCel ? pt.y - (regiCel.y + regiCel.mag / 2) : 0

    const start: DragState = {
      piece,
      x: event.clientX,
      y: event.clientY,
      overWaiting: isOverWaiting(event.clientX, event.clientY),
      active: false,
      fromWaiting,
      fromTabla,
      targetTabla: ti,
      eredeti: structuredClone(anyag),
      helyLista: [],
      hely: null,
      okText: null,
      fordulva: false,
      regiCel,
      grabOffX,
      grabOffY,
      dragSzel: piece.wMm,
      dragMag: piece.hMm,
      hoverBoardId: null
    }
    setDrag(start)
    dragRef.current = start
    setSelectedPieceId(piece.id)
    setEditNotice(null)

    const pointerId = event.pointerId
    const startX = event.clientX
    const startY = event.clientY

    function switchTargetBoard(curr: DragState, newTi: number): DragState {
      if (newTi === curr.targetTabla) return curr
      const lista = helyek(
        curr.eredeti,
        newTi,
        dragMit,
        beallitas,
        hatarok,
        dragCsoportok
      )
      setSelectedBoardId(newTi + 1)
      return {
        ...curr,
        targetTabla: newTi,
        helyLista: lista,
        hely: null,
        okText: null,
        hoverBoardId: newTi + 1
      }
    }

    function activate(curr: DragState): DragState {
      const lista = helyek(
        curr.eredeti,
        curr.targetTabla,
        dragMit,
        beallitas,
        hatarok,
        dragCsoportok
      )
      return { ...curr, active: true, helyLista: lista }
    }

    function updateFromPointer(e: PointerEvent, curr: DragState): DragState {
      const overWaiting = isOverWaiting(e.clientX, e.clientY)
      let next: DragState = {
        ...curr,
        x: e.clientX,
        y: e.clientY,
        overWaiting
      }
      if (!next.active) {
        const dist = Math.hypot(e.clientX - startX, e.clientY - startY)
        if (dist < 5) return next
        next = activate(next)
      }

      const hoverBid = overWaiting ? null : boardIdUnderPoint(e.clientX, e.clientY)
      next = { ...next, hoverBoardId: hoverBid }

      if (hoverBid != null && hoverBid !== next.targetTabla + 1) {
        if (boardHoverTargetRef.current !== hoverBid) {
          clearBoardHoverTimer()
          boardHoverTargetRef.current = hoverBid
          boardHoverTimerRef.current = setTimeout(() => {
            const c = dragRef.current
            if (!c?.active) return
            const switched = switchTargetBoard(c, hoverBid - 1)
            dragRef.current = switched
            setDrag(switched)
          }, 500)
        }
      } else {
        clearBoardHoverTimer()
      }

      if (overWaiting) {
        return { ...next, hely: null, okText: null }
      }

      const tb = tbFor(next.targetTabla)
      const boardPt = clientToBoardMm(e.clientX, e.clientY, tb)
      if (!boardPt) {
        // Másik tábla thumb fölött: nincs főtábla mm — csak várjuk a váltást / elengedést.
        if (hoverBid != null) {
          return { ...next, hely: null, okText: null }
        }
        return { ...next, hely: null, okText: 'Ide nem fér' }
      }
      const kx = boardPt.x - next.grabOffX
      const ky = boardPt.y - next.grabOffY
      const kozel =
        40 *
        Math.max(
          tb.hossz / Math.max(boardSurfaceRef.current?.clientWidth ?? 1, 1),
          0.5
        )
      const hely = tapad(
        next.helyLista,
        kx,
        ky,
        next.hely,
        kozel,
        next.fordulva
      )
      const okText = hely ? null : miertNem(next.helyLista, kx, ky)
      let dragSzel = next.dragSzel
      let dragMag = next.dragMag
      if (hely) {
        dragSzel = hely.cel.szel
        dragMag = hely.cel.mag
      } else if (next.fordulva && !hely) {
        // R után a húzott kép fordítható, ha még nincs tapadás.
        dragSzel = Math.abs(piece.hMm)
        dragMag = Math.abs(piece.wMm)
      }
      return { ...next, hely, okText, dragSzel, dragMag }
    }

    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      if (dragRafRef.current != null) cancelAnimationFrame(dragRafRef.current)
      dragRafRef.current = requestAnimationFrame(() => {
        const curr = dragRef.current
        if (!curr) return
        const next = updateFromPointer(e, curr)
        dragRef.current = next
        setDrag(next)
      })
    }

    function finish(e: PointerEvent, cancelled: boolean) {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey)
      clearBoardHoverTimer()
      if (dragRafRef.current != null) {
        cancelAnimationFrame(dragRafRef.current)
        dragRafRef.current = null
      }
      const curr = dragRef.current
      setDrag(null)
      dragRef.current = null
      if (!curr || !selectedMaterialId) return
      if (cancelled) return
      if (!curr.active) {
        setSelectedPieceId(piece.id)
        return
      }

      if (isOverWaiting(e.clientX, e.clientY)) {
        if (curr.fromWaiting) return
        // Csoport: minden tag várakozóba, csoport megmarad.
        let next = curr.eredeti
        for (const id of dragIdk) next = varolistara(next, id)
        applyAnyagTerv(selectedMaterialId, next)
        return
      }
      if (curr.hely) {
        applyAnyagTerv(selectedMaterialId, lerak(curr.eredeti, curr.hely))
        return
      }
      // Elengedés másik tábla thumb fölött, mielőtt megnyílt volna.
      const hoverBid = boardIdUnderPoint(e.clientX, e.clientY)
      if (hoverBid != null) {
        const hely = legjobbHely(
          curr.eredeti,
          dragMit,
          beallitas,
          hatarok,
          hoverBid - 1,
          dragCsoportok
        )
        if (hely) {
          setSelectedBoardId(hoverBid)
          applyAnyagTerv(selectedMaterialId, lerak(curr.eredeti, hely))
        } else {
          setEditNotice(
            dragCsoport
              ? 'Egyben sehová nem fér, kell hozzá új tábla'
              : 'Ide nem fér'
          )
        }
      }
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      finish(e, false)
    }
    function onCancel(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      finish(e, true)
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        finish(
          {
            pointerId,
            clientX: dragRef.current?.x ?? 0,
            clientY: dragRef.current?.y ?? 0
          } as PointerEvent,
          true
        )
        return
      }
      if (
        (e.key === 'r' || e.key === 'R') &&
        beallitas.forgathato &&
        dragRef.current?.active
      ) {
        e.preventDefault()
        const c = dragRef.current
        if (!c) return
        const next = {
          ...c,
          fordulva: !c.fordulva,
          hely: null
        }
        dragRef.current = next
        setDrag(next)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
  }

  function toggleWaitingSel(id: string) {
    setWaitingSel((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      return [...prev, id]
    })
  }

  function handleCreateCsoport(irany: Csoport['irany']) {
    if (!selectedMaterialId || !selectedPlanMaterial) return
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const c = ujCsoport(
      anyag,
      crypto.randomUUID(),
      waitingSel,
      irany
    )
    if (typeof c === 'string') {
      setEditNotice(c)
      return
    }
    if (!csoportEgyezik(c)) {
      setEditNotice('A darabok közös oldala nem egyforma')
    } else {
      setEditNotice(null)
    }
    const prev = materialCsoportok(selectedMaterialId).filter(
      (g) => !g.darabok.some((d) => waitingSel.includes(d.id))
    )
    applyAnyagTerv(selectedMaterialId, anyag, [...prev, c])
    setWaitingSel([])
  }

  function handleBreakCsoport(groupId: string) {
    if (!selectedMaterialId || !selectedPlanMaterial) return
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const next = materialCsoportok(selectedMaterialId).filter(
      (g) => g.id !== groupId
    )
    applyAnyagTerv(selectedMaterialId, anyag, next)
  }

  function handleSetCsoportIrany(
    groupId: string,
    irany: Csoport['irany']
  ) {
    if (!selectedMaterialId || !selectedPlanMaterial) return
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const next = materialCsoportok(selectedMaterialId).map((g) =>
      g.id === groupId ? { ...g, irany } : g
    )
    const g = next.find((x) => x.id === groupId)
    if (g && !csoportEgyezik(g)) {
      setEditNotice('A darabok közös oldala nem egyforma')
    }
    applyAnyagTerv(selectedMaterialId, anyag, next)
  }

  function handleReturnFromWaiting(pieceId: string) {
    if (!selectedMaterialId || !selectedPlanMaterial) return
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const csoportok = materialCsoportok(selectedMaterialId)
    const g = findCsoport(selectedMaterialId, pieceId)
    const mit: string | Csoport = g ?? pieceId
    const hely = legjobbHely(
      anyag,
      mit,
      selectedPlanMaterial.beallitas,
      selectedPlanMaterial.hatarok,
      undefined,
      csoportok
    )
    if (!hely) {
      setExportError(
        g
          ? 'Egyben sehová nem fér, kell hozzá új tábla'
          : 'Egyik táblára sem fér'
      )
      return
    }
    setExportError(null)
    applyAnyagTerv(selectedMaterialId, lerak(anyag, hely))
  }

  function handleAddEmptyBoard() {
    if (!selectedMaterialId || !selectedAnyagTerv) return
    /** Gép allas=fekvo vagy szálirányos: csak fekvő új tábla. */
    const onlyFekvo =
      (savedPlan?.profile.allas ?? 'vegyes') === 'fekvo'
    applyAnyagTerv(
      selectedMaterialId,
      ujTabla(selectedAnyagTerv, onlyFekvo ? false : false)
    )
    setExportError(null)
    setSelectedBoardId(selectedAnyagTerv.tablak.length + 1)
  }

  function boardIdsForMaterial(
    result: OptimizationResult,
    tervLength?: number
  ): number[] {
    // Motor sorrendje: terv index → board_id; ne rendezgessük át (állók egymás után).
    if (tervLength && tervLength > 0) {
      return Array.from({ length: tervLength }, (_, i) => i + 1)
    }
    const fromPlacements = result.placements.map((p) => p.board_id || 1)
    return [...new Set(fromPlacements)].sort((a, b) => a - b)
  }

  function handleSelectMaterial(materialId: string) {
    setSelectedMaterialId(materialId)
    setWaitingSel([])
    const result = materials.find((m) => m.material_id === materialId)
    if (!result) {
      setSelectedBoardId(null)
      return
    }
    const tervLen =
      (result as SavosResult).terv?.length ??
      savedPlan?.materials.find((m) => m.material_id === materialId)?.terv
        .length
    const boardIds = boardIdsForMaterial(result, tervLen)
    setSelectedBoardId(boardIds[0] ?? null)
  }

  const selectedResult = useMemo(
    () => materials.find((m) => m.material_id === selectedMaterialId) ?? null,
    [materials, selectedMaterialId]
  )

  const selectedSheet = useMemo(
    () =>
      selectedResult
        ? (sheetMaterials.find((s) => s.id === selectedResult.material_id) ??
          null)
        : null,
    [selectedResult, sheetMaterials]
  )

  const selectedPlanMaterial = useMemo(
    () =>
      savedPlan?.materials.find((m) => m.material_id === selectedMaterialId) ??
      null,
    [savedPlan, selectedMaterialId]
  )

  const waitingPieces = useMemo((): WaitingPiece[] => {
    if (!selectedAnyagTerv?.varakozo.length) return []
    const colors = meretSzinek(
      selectedAnyagTerv.varakozo.map((d) => `${d.mag} × ${d.szel}`)
    )
    return selectedAnyagTerv.varakozo.map((d) => {
      const sizeText = `${Math.round(d.mag)} × ${Math.round(d.szel)}`
      return {
        id: d.id,
        wMm: d.szel,
        hMm: d.mag,
        sizeText,
        fill: colors[`${d.mag} × ${d.szel}`] ?? '#FFFFFF'
      }
    })
  }, [selectedAnyagTerv])

  const selectedBoardIds = useMemo(() => {
    if (selectedAnyagTerv?.tablak.length) {
      return Array.from(
        { length: selectedAnyagTerv.tablak.length },
        (_, i) => i + 1
      )
    }
    if (!selectedResult) return [] as number[]
    const tervLen =
      (selectedResult as SavosResult).terv?.length ??
      selectedPlanMaterial?.terv.length
    return boardIdsForMaterial(selectedResult, tervLen)
  }, [selectedAnyagTerv, selectedResult, selectedPlanMaterial])

  const boardPlacements = useMemo((): Placement[] => {
    if (!selectedResult || selectedBoardId == null) return []
    return selectedResult.placements.filter(
      (p) => (p.board_id || 1) === selectedBoardId
    )
  }, [selectedResult, selectedBoardId])

  const selectedTabla = useMemo((): Tabla | null => {
    if (selectedBoardId == null || !selectedAnyagTerv) return null
    const ti = selectedBoardId - 1
    const base = selectedAnyagTerv.tablak[ti] ?? null
    if (!base) return null
    if (drag?.active && drag.piece.id) {
      const showTi = drag.targetTabla
      if (showTi !== ti) return base
      const g = selectedMaterialId
        ? findCsoport(selectedMaterialId, drag.piece.id)
        : undefined
      const ids = g ? g.darabok.map((d) => d.id) : drag.piece.id
      return nelkul(drag.eredeti, showTi, ids)
    }
    return base
  }, [selectedAnyagTerv, selectedBoardId, drag, selectedMaterialId, csoportokById])

  const selectedCsoportok = selectedMaterialId
    ? materialCsoportok(selectedMaterialId)
    : []

  const selectedBeallitas = selectedPlanMaterial?.beallitas ?? null

  /** Lerakott csoportok kerete a főtáblán (elhelyez koordináták). */
  const boardGroupFrames = useMemo(() => {
    if (!selectedTabla || !selectedBeallitas || !selectedCsoportok.length) {
      return [] as { id: string; cells: (Maradek & { id: string })[] }[]
    }
    const rajz = elhelyez(selectedTabla, selectedBeallitas)
    return selectedCsoportok
      .map((g) => {
        const cells = g.darabok
          .map((d) => {
            const q = rajz.darabok.find((x) => x.id === d.id)
            return q
              ? { id: d.id, x: q.x, y: q.y, szel: q.szel, mag: q.mag }
              : null
          })
          .filter(Boolean) as (Maradek & { id: string })[]
        return cells.length === g.darabok.length
          ? { id: g.id, cells }
          : null
      })
      .filter(Boolean) as { id: string; cells: (Maradek & { id: string })[] }[]
  }, [selectedTabla, selectedBeallitas, selectedCsoportok])

  const dragGroupIds = useMemo(() => {
    if (!drag?.active || !selectedMaterialId) return [] as string[]
    const g = findCsoport(selectedMaterialId, drag.piece.id)
    return g ? g.darabok.map((d) => d.id) : [drag.piece.id]
  }, [drag, selectedMaterialId, csoportokById])

  const canUndo = Boolean(
    selectedMaterialId && (historyById[selectedMaterialId]?.mult.length ?? 0) > 0
  )
  const canRedo = Boolean(
    selectedMaterialId && (historyById[selectedMaterialId]?.jovo.length ?? 0) > 0
  )
  const canRestoreOriginal = Boolean(
    selectedMaterialId && alapTervById[selectedMaterialId]
  )
  const forgathatoAnyag = Boolean(selectedBeallitas?.forgathato)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (dragRef.current?.active) return
      const meta = e.metaKey || e.ctrlKey
      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redoEdit()
        else undoEdit()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!selectedMaterialId || !selectedPieceId || !selectedPlanMaterial)
          return
        const t =
          document.activeElement?.tagName?.toLowerCase() ?? ''
        if (t === 'input' || t === 'textarea' || t === 'select') return
        e.preventDefault()
        const anyag =
          anyagTervById[selectedMaterialId] ??
          anyagTervFromPlan(selectedPlanMaterial)
        if (holVan(anyag, selectedPieceId) < 0) return
        const g = findCsoport(selectedMaterialId, selectedPieceId)
        let next = anyag
        if (g) {
          for (const d of g.darabok) next = varolistara(next, d.id)
        } else {
          next = varolistara(next, selectedPieceId)
        }
        applyAnyagTerv(selectedMaterialId, next)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectedMaterialId,
    selectedPieceId,
    selectedPlanMaterial,
    anyagTervById,
    csoportokById,
    historyById
  ])

  const selectedTablaBeallitas = useMemo(
    () =>
      selectedTabla && selectedBeallitas
        ? tablaBeallitas(selectedTabla, selectedBeallitas)
        : selectedBeallitas,
    [selectedTabla, selectedBeallitas]
  )

  const effectiveCsikok = useMemo(() => {
    if (!profile) return undefined
    return csikokKihagy.length
      ? { ...profile.csikok, kihagy: csikokKihagy }
      : profile.csikok
  }, [profile, csikokKihagy])

  const materialPanels = useMemo(
    () =>
      selectedMaterialId
        ? panels.filter((p) => p.sheetMaterialId === selectedMaterialId)
        : [],
    [panels, selectedMaterialId]
  )

  const modositottSorok = useMemo(() => {
    if (!effectiveCsikok || materialPanels.length === 0) return []
    return listModositottSorok(
      materialPanels,
      edgeMaterials,
      effectiveCsikok
    )
  }, [materialPanels, edgeMaterials, effectiveCsikok])

  const vagasiAdat = useMemo(() => {
    const out: Record<string, { hossz: number; szel: number }> = {}
    const gyartasi =
      effectiveCsikok != null
        ? buildGyartasiSorok(panels, edgeMaterials, effectiveCsikok)
        : null
    for (const p of boardPlacements) {
      if (gyartasi) {
        try {
          const sor = resolveGyartasiSor(p.id, gyartasi)
          out[p.id] = { hossz: sor.hossz, szel: sor.szel }
          continue
        } catch {
          /* fallback */
        }
      }
      try {
        const panel = resolveOrderPanel(p.id, panels)
        out[p.id] = { hossz: panel.grainMm, szel: panel.crossMm }
      } catch {
        out[p.id] = { hossz: p.h_mm, szel: p.w_mm }
      }
    }
    return out
  }, [boardPlacements, panels, edgeMaterials, effectiveCsikok])

  const vagasiSzinek = useMemo(
    () =>
      meretSzinek(
        Object.values(vagasiAdat).map((a) => `${a.hossz} × ${a.szel}`)
      ),
    [vagasiAdat]
  )

  const cutViewActive = vagasiNezet !== 'terv'

  const boardW =
    selectedTablaBeallitas?.hossz ||
    selectedResult?.debug?.board_width ||
    selectedSheet?.width_mm ||
    1
  const boardH =
    selectedTablaBeallitas?.szel ||
    selectedResult?.debug?.board_height ||
    selectedSheet?.length_mm ||
    1

  const showGrain = Boolean(selectedSheet?.grain_direction)

  /** Élő összesítő: tábla + vágáshossz, Δ az optimalizálthoz (várakozó nélkül). */
  const anyagOsszesito = useMemo(() => {
    if (!selectedResult || !selectedBeallitas || !selectedAnyagTerv) {
      if (!selectedResult) return null
      return {
        boards: selectedResult.metrics.boards_used,
        cutM: selectedResult.metrics.total_cut_length_mm / 1000,
        name: selectedResult.material_name,
        deltaBoards: null as number | null,
        deltaCutM: null as number | null
      }
    }
    let cutM = 0
    for (const t of selectedAnyagTerv.tablak) {
      cutM += elhelyez(t, selectedBeallitas).vagasM
    }
    const boards = selectedAnyagTerv.tablak.length
    let deltaBoards: number | null = null
    let deltaCutM: number | null = null
    const alap =
      selectedMaterialId != null
        ? alapTervById[selectedMaterialId]
        : undefined
    if (alap && waitingCount === 0) {
      let alapCut = 0
      for (const t of alap.tablak) {
        alapCut += elhelyez(t, selectedBeallitas).vagasM
      }
      deltaBoards = boards - alap.tablak.length
      deltaCutM = cutM - alapCut
    }
    return {
      boards,
      cutM,
      name: selectedResult.material_name,
      deltaBoards,
      deltaCutM
    }
  }, [
    selectedResult,
    selectedBeallitas,
    selectedAnyagTerv,
    selectedMaterialId,
    alapTervById,
    waitingCount
  ])

  /** Teljes projekt: minden anyag összevonva. */
  const projektOsszesito = useMemo(() => {
    if (!savedPlan?.materials.length) return null
    let boards = 0
    let cutMm = 0
    for (const mat of savedPlan.materials) {
      boards += mat.result.metrics.boards_used
      cutMm += mat.result.metrics.total_cut_length_mm
    }
    return {
      boards,
      cutM: cutMm / 1000,
      anyagok: savedPlan.materials.length
    }
  }, [savedPlan])

  const tablaAllasFelirat = selectedTabla?.allo
    ? 'ÁLLÓ TÁBLA'
    : selectedTabla
      ? 'FEKVŐ TÁBLA'
      : null

  const boardKnown =
    selectedBoardId != null && selectedBoardIds.includes(selectedBoardId)

  let centerMessage: string | null = null
  if (status === 'loading') centerMessage = 'Optimalizálás…'
  else if (status === 'error')
    centerMessage = errorMessage ?? 'Az optimalizálás sikertelen.'
  else if (status === 'empty')
    centerMessage = 'Nincs táblás anyag ezen az ajánlaton.'
  else if (!selectedResult || selectedBoardId == null || !boardKnown)
    centerMessage = 'Válassz anyagot és táblát a bal oldalon.'
  /** Empty board (Új tábla): show blank canvas — full eltehető remnant. */

  return (
    <div
      className={cn(
        'grid h-dvh min-h-[600px] overflow-hidden bg-app',
        '[grid-template-columns:var(--sidebar-width)_minmax(0,1fr)_180px]',
        'min-[1600px]:[grid-template-columns:260px_minmax(0,1fr)_180px]',
        '[grid-template-rows:var(--topbar-height)_minmax(0,1fr)]'
      )}
    >
      <header className="col-span-3 flex h-topbar items-center gap-2 border-b border-border bg-surface px-3 md:px-4">
        <Link
          href={exitHref}
          className={cn(
            buttonVariants({ variant: 'secondary', size: 'md' }),
            'shrink-0 no-underline'
          )}
        >
          <X className="size-3.5" aria-hidden />
          Kilépés
        </Link>

        <div className="min-w-0 flex-1 truncate">
          <span className="text-h1 text-ink">{customerName}</span>
          {projectLabel ? (
            <span className="ml-2 text-body font-normal text-ink-secondary">
              {projectLabel}
            </span>
          ) : null}
          <span
            className="ml-2 inline-flex align-middle rounded-md border border-border bg-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary"
            title="A sávos motor csak itt fut; az árajánlat Opti változatlan."
          >
            Teszt · sávos
          </span>
        </div>

        {cutMachines.length > 0 ? (
          <label className="hidden items-center gap-1.5 sm:flex">
            <span className="sr-only">Gép</span>
            <Select
              className="h-8 w-[min(11rem,28vw)]"
              value={machineId ?? ''}
              onChange={(e) => handleMachineChange(e.target.value)}
              aria-label="Vágógép"
            >
              {cutMachines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </label>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          size="md"
          disabled={!canUndo}
          title="Ctrl/Cmd+Z"
          onClick={undoEdit}
        >
          <Undo2 className="size-3.5" aria-hidden />
          Visszavonás
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          disabled={!canRedo}
          title="Shift+Ctrl/Cmd+Z"
          onClick={redoEdit}
        >
          Előre
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="md"
          disabled={!canRestoreOriginal}
          title="Vissza az optimalizált tervhez (visszavonható)"
          onClick={restoreOriginalPlan}
        >
          Eredeti terv
        </Button>
        {forgathatoAnyag ? (
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={!selectedPieceId && !drag?.active}
            title="R — forgatás húzás közben is"
            onClick={() => {
              if (dragRef.current?.active) {
                const c = dragRef.current
                const next = { ...c, fordulva: !c.fordulva, hely: null }
                dragRef.current = next
                setDrag(next)
                return
              }
              rotateSelectedInPlace()
            }}
          >
            Forgatás
          </Button>
        ) : null}

        <span
          className={cn(
            'hidden text-hint sm:inline',
            selectedIsEdited
              ? 'text-ink'
              : savedPlan
                ? 'text-ink-muted'
                : 'text-ink-disabled'
          )}
          title={
            selectedIsEdited
              ? 'Kézi próba — sessionStorage, nincs DB-mentés; gépfájl tilos'
              : savedPlan
                ? `Mentve · ${savedPlan.machineName} · ${new Date(savedPlan.savedAt).toLocaleString('hu-HU')}`
                : undefined
          }
        >
          {selectedIsEdited ? 'Próba, nincs mentve' : savedPlan ? 'Mentve' : '—'}
        </span>

        <Button
          type="button"
          variant="ghost"
          size="md"
          className="shrink-0"
          disabled={
            status !== 'ready' ||
            !canExportThisMaterial ||
            !profile ||
            !selectedMaterialId
          }
          title={
            selectedIsEdited
              ? 'Próba terv — gépfájl tilos, amíg nincs mentés'
              : savedPlan && !motorVerzioOk
                ? REGI_MOTOR_UZENET
                : savedPlan && !kerfMatchesProfile
                  ? FURESZ_VALTOZOTT_UZENET
                  : waitingCount > 0
                    ? `${waitingCount} darab még vár`
                    : hasUnplaced
                      ? 'Van kimaradt darab — gépfájl nem készíthető.'
                      : !savedPlan || savedPlan.machineId !== machineId
                        ? 'A gépfájl a mentett tervből készül; gépváltás után újra kell optimalizálni.'
                        : 'Kiválasztott anyag: ZIP xPrg/ + xMix/ (vagy Sigma prg/ + lst/)'
          }
          onClick={() => void handleDownloadMachineFiles()}
        >
          <Download className="size-3.5" aria-hidden />
          Ez az anyag
        </Button>

        <Button
          type="button"
          variant="primary"
          size="md"
          className="shrink-0"
          disabled={status !== 'ready' || !canExportMachine || !profile}
          title={
            anyKeziEdit
              ? 'Próba terv — gépfájl tilos, amíg nincs mentés'
              : savedPlan && !motorVerzioOk
                ? REGI_MOTOR_UZENET
                : savedPlan && !kerfMatchesProfile
                  ? FURESZ_VALTOZOTT_UZENET
                  : hasUnplaced
                    ? 'Van kimaradt darab — gépfájl nem készíthető.'
                    : !savedPlan || savedPlan.machineId !== machineId
                      ? 'A gépfájl a mentett tervből készül; gépváltás után újra kell optimalizálni.'
                      : 'Minden anyag: ZIP xPrg/ + xMix/ (munkalistákkal)'
          }
          onClick={() => void handleDownloadAllMachineFiles()}
        >
          <Download className="size-3.5" aria-hidden />
          Összes gépfájl
        </Button>
      </header>

      <aside
        className="min-h-0 overflow-hidden border-r border-border bg-surface"
        aria-label="Anyagok és táblák"
      >
        <SzabasTerkepLeftRail
          status={status}
          errorMessage={errorMessage}
          materials={materials}
          sheetMaterials={sheetMaterials}
          panels={panels}
          edgeMaterials={edgeMaterials}
          csikok={effectiveCsikok}
          eltehetoMin={eltehetoMin}
          selectedTerv={selectedAnyagTerv?.tablak ?? null}
          selectedBeallitas={selectedBeallitas}
          hatarok={selectedPlanMaterial?.hatarok ?? null}
          selectedMaterialId={selectedMaterialId}
          selectedBoardId={selectedBoardId}
          onSelectMaterial={handleSelectMaterial}
          onSelectBoard={setSelectedBoardId}
          overrideLabel={
            selectedMaterialId && selectedSheet && profile
              ? describeMaterialOverride(
                  overridesByMaterialId[selectedMaterialId],
                  {
                    trimMm: profile.trimMm,
                    maxForgatas: profile.maxForgatas,
                    lengthMm: selectedSheet.length_mm,
                    widthMm: selectedSheet.width_mm
                  }
                )
              : null
          }
          onOpenSettings={() => setSettingsOpen(true)}
          onResetOverride={() => {
            if (!selectedMaterialId) return
            void applyMaterialOverride(selectedMaterialId, null)
          }}
          modositottSorCount={modositottSorok.length}
          onOpenModositott={() => setModositottOpen(true)}
        />
      </aside>

      <main className="grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_32px] gap-0">
        {!centerMessage && status === 'ready' ? (
          <div className="mx-4 mt-3 flex flex-wrap items-center gap-3">
            <ToggleGroup
              type="single"
              value={vagasiNezet}
              onValueChange={(v) => {
                if (!v) return
                setVagasiNezet(v as VagasiNezet)
                if (v !== 'terv') setDrag(null)
              }}
              aria-label="Nézet"
            >
              <ToggleGroupItem value="terv">Terv</ToggleGroupItem>
              <ToggleGroupItem value="vagasok" className="px-3">
                Vágások
              </ToggleGroupItem>
              <ToggleGroupItem value="lepesek" className="px-3">
                Lépésenként
              </ToggleGroupItem>
            </ToggleGroup>
            {cutViewActive && !selectedTabla?.savok.length ? (
              <span className="text-hint text-ink-muted">
                Ehhez a táblához nincs mentett sávos terv (pl. üres új tábla).
              </span>
            ) : null}
          </div>
        ) : (
          <div />
        )}

        <div
          className="m-4 mb-1 flex min-h-0 min-w-0 flex-col items-center justify-center gap-2"
          style={{ containerType: 'size' }}
        >
          {!centerMessage && tablaAllasFelirat ? (
            <p className="shrink-0 text-center text-[22px] font-semibold tracking-[0.04em] text-ink">
              {tablaAllasFelirat}
            </p>
          ) : null}
          {centerMessage ? (
            <p
              className={cn(
                'text-body font-medium',
                status === 'error' ? 'text-danger-ink' : 'text-ink-secondary'
              )}
            >
              {centerMessage}
            </p>
          ) : cutViewActive && selectedTabla && selectedBeallitas ? (
            <div className="flex h-full min-h-0 w-full max-w-full flex-col overflow-hidden">
              <VagasiTerkep
                key={`${selectedMaterialId}-${selectedBoardId}-${vagasiNezet}`}
                tabla={selectedTabla}
                beallitas={selectedBeallitas}
                adat={vagasiAdat}
                szinek={vagasiSzinek}
                eltehetoMin={eltehetoMin}
                kezdoNezet={vagasiNezet}
                hideTervTab
                className="h-full"
              />
            </div>
          ) : (
            <div
              ref={boardSurfaceRef}
              className="max-h-full max-w-full overflow-hidden rounded-md"
              style={{
                aspectRatio: `${boardW} / ${boardH}`,
                width: `min(100cqw, calc(100cqh * ${boardW} / ${boardH}))`
              }}
            >
              <SzabasTerkepBoardCanvas
                boardWidthMm={boardW}
                boardHeightMm={boardH}
                placements={boardPlacements}
                colorSourcePlacements={selectedResult?.placements}
                panels={panels}
                material={selectedSheet}
                tabla={selectedTabla}
                beallitas={selectedBeallitas}
                edgeMaterials={edgeMaterials}
                csikok={effectiveCsikok}
                eltehetoMin={eltehetoMin}
                onPieceDragStart={
                  cutViewActive || vagasiNezet !== 'terv'
                    ? undefined
                    : (piece, e) => handlePieceDragStart(piece, e)
                }
                draggingPieceId={
                  drag?.active ? drag.piece.id : null
                }
                draggingPieceIds={drag?.active ? dragGroupIds : undefined}
                groupFrames={boardGroupFrames}
                dragOverlay={
                  drag?.active && !drag.overWaiting
                    ? (() => {
                        const tb = selectedTablaBeallitas
                        const cellak = drag.hely?.cellak
                        if (!tb) {
                          return {
                            regi: drag.regiCel,
                            cel: drag.hely?.cel ?? null,
                            mozgat: drag.hely?.mozgat,
                            ghost: drag.hely?.cel ?? null,
                            ghostOk: Boolean(drag.hely),
                            cellak
                          }
                        }
                        if (drag.hely) {
                          return {
                            regi: drag.regiCel,
                            cel: drag.hely.cel,
                            mozgat: drag.hely.mozgat,
                            ghost: drag.hely.cel,
                            ghostOk: true,
                            cellak
                          }
                        }
                        const pt = clientToBoardMm(drag.x, drag.y, tb)
                        const cx = pt
                          ? pt.x - drag.grabOffX
                          : tb.hossz / 2
                        const cy = pt
                          ? pt.y - drag.grabOffY
                          : tb.szel / 2
                        return {
                          regi: drag.regiCel,
                          cel: null,
                          mozgat: false,
                          ghost: {
                            x: cx - drag.dragSzel / 2,
                            y: cy - drag.dragMag / 2,
                            szel: drag.dragSzel,
                            mag: drag.dragMag
                          },
                          ghostOk: false
                        }
                      })()
                    : null
                }
              />
            </div>
          )}
        </div>

        <div className="mx-4 mb-1 flex h-8 items-center gap-3 truncate text-hint text-ink-secondary">
          {editNotice ? (
            <span className="truncate text-danger-ink" role="status">
              {editNotice}
            </span>
          ) : exportError ? (
            <span className="flex min-w-0 items-center gap-2" role="alert">
              <span className="truncate text-danger-ink">{exportError}</span>
              {exportError === 'Egyik táblára sem fér' ||
              exportError ===
                'Egyben sehová nem fér, kell hozzá új tábla' ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-7 shrink-0"
                  onClick={handleAddEmptyBoard}
                >
                  Új tábla
                </Button>
              ) : null}
            </span>
          ) : savedPlan && !motorVerzioOk ? (
            <span className="truncate text-danger-ink" role="status">
              {REGI_MOTOR_UZENET}
            </span>
          ) : waitingCount > 0 ? (
            <span className="truncate text-danger-ink" role="status">
              {waitingCount} darab még vár
            </span>
          ) : selectedIsEdited ? (
            <span className="truncate text-ink-secondary" role="status">
              Próba, nincs mentve — gépfájl tilos
            </span>
          ) : hasUnplaced ? (
            <span className="truncate text-danger-ink" role="status">
              Kimaradt darabok — gépfájl nem tölthető le.
            </span>
          ) : hasTervHiba ? (
            <span className="truncate text-danger-ink" role="status">
              Tervhiba — gépfájl nem tölthető le.
            </span>
          ) : trimReduced ? (
            <span className="truncate text-ink" role="status">
              Szélezés 10 mm (hosszú darab miatt)
              {!centerMessage ? (
                <span className="text-ink-muted">
                  {' '}
                  · {Math.round(boardW)} × {Math.round(boardH)} mm
                </span>
              ) : null}
            </span>
          ) : !centerMessage ? (
            <>
              <span className="tabular-nums font-medium text-ink">
                {Math.round(boardW)} × {Math.round(boardH)} mm
              </span>
              {showGrain ? (
                <span style={{ color: SZABAS.grainLabel }}>↔ Szálirány</span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-3 rounded-[2px]"
                  style={{ backgroundColor: SZABAS.szelezes }}
                  aria-hidden
                />
                Szélezés
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-3 rounded-[2px]"
                  style={{ backgroundColor: SZABAS.remnant }}
                  aria-hidden
                />
                Eltehető
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-3 rounded-[2px]"
                  style={{
                    backgroundColor: SZABAS.waste,
                    backgroundImage:
                      'repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(74,81,86,0.25) 2px, rgba(74,81,86,0.25) 3px)'
                  }}
                  aria-hidden
                />
                Hulladék
              </span>
            </>
          ) : null}
        </div>
      </main>

      <aside
        className="flex min-h-0 flex-col overflow-hidden border-l border-border bg-surface px-2 py-3"
        aria-label="Várakozó és anyagösszesítő"
      >
        <div className="mb-1 flex items-baseline gap-1.5 px-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
            Várakozó
          </p>
          {waitingPieces.length > 0 ? (
            <span className="text-hint tabular-nums text-ink-muted">
              {waitingPieces.length}
            </span>
          ) : null}
        </div>

        <div
          ref={waitingZoneRef}
          data-szabas-waiting
          className={cn(
            'flex min-h-0 flex-1 flex-col overflow-auto',
            waitingPieces.length === 0
              ? cn(
                  'mx-1 rounded-lg border border-dashed px-2 py-3',
                  drag?.overWaiting
                    ? 'border-primary bg-primary-soft'
                    : 'border-border bg-subtle'
                )
              : cn(
                  'gap-1.5 px-1',
                  drag?.overWaiting && 'rounded-md bg-primary-soft'
                )
          )}
        >
          {waitingPieces.length === 0 ? (
            <p className="m-auto px-1 text-center text-hint text-ink-secondary">
              {drag
                ? 'Engedd el ide'
                : 'Húzd ide a panelt a tábláról'}
            </p>
          ) : (
            <>
              {waitingSel.length >= 2 ? (
                <div className="mb-1 space-y-1.5 rounded-md border border-border bg-surface px-2 py-1.5">
                  <p className="text-[12px] text-ink">
                    {waitingSel.length} darab kijelölve
                  </p>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-7 flex-1"
                      title="Egymás alá — 1. felül (fekvő táblán)"
                      onClick={() => handleCreateCsoport('alatt')}
                    >
                      Egymás alá
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-7 flex-1"
                      title="Egymás mellé — 1. balra (fekvő táblán)"
                      onClick={() => handleCreateCsoport('mellett')}
                    >
                      Egymás mellé
                    </Button>
                  </div>
                </div>
              ) : null}

              {selectedCsoportok
                .filter((g) =>
                  g.darabok.every((d) =>
                    waitingPieces.some((w) => w.id === d.id)
                  )
                )
                .map((g) => {
                  const fills = g.darabok.map(
                    (d) =>
                      waitingPieces.find((w) => w.id === d.id)?.fill ??
                      '#ccc'
                  )
                  const first = waitingPieces.find(
                    (w) => w.id === g.darabok[0]?.id
                  )
                  if (!first) return null
                  return (
                    <div
                      key={g.id}
                      className="flex min-h-8 flex-col gap-1 rounded-md border border-border bg-surface px-2 py-1.5 text-ink shadow-sm"
                    >
                      <div
                        className="flex cursor-grab items-center gap-1.5 active:cursor-grabbing"
                        style={{ touchAction: 'none' }}
                        title="Csoport húzása a táblára"
                        onPointerDown={(e) => {
                          if (e.button !== 0) return
                          e.preventDefault()
                          try {
                            e.currentTarget.setPointerCapture(e.pointerId)
                          } catch {
                            /* ignore */
                          }
                          handlePieceDragStart(
                            {
                              id: first.id,
                              wMm: first.wMm,
                              hMm: first.hMm,
                              sizeText: `${g.darabok.length} db · ${g.irany === 'alatt' ? 'alá' : 'mellé'}`,
                              fill: fills[0] ?? first.fill
                            },
                            e,
                            { fromWaiting: true }
                          )
                        }}
                      >
                        <span className="text-[11px] font-medium text-ink-muted">
                          Csoport · {g.darabok.length}
                        </span>
                      </div>
                      <ol className="space-y-0.5 text-[12px] tabular-nums text-ink-secondary">
                        {g.darabok.map((d, i) => {
                          const w = waitingPieces.find((x) => x.id === d.id)
                          return (
                            <li key={d.id} className="flex items-center gap-1.5">
                              <span className="w-4 shrink-0 text-ink-muted">
                                {i + 1}.
                              </span>
                              <span
                                className="size-2.5 shrink-0 rounded-[2px] border border-border"
                                style={{
                                  backgroundColor: w?.fill ?? fills[i]
                                }}
                                aria-hidden
                              />
                              <span>
                                {w?.sizeText ??
                                  `${Math.round(d.mag)} × ${Math.round(d.szel)}`}
                              </span>
                            </li>
                          )
                        })}
                      </ol>
                      <div className="flex gap-1">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 flex-1"
                          onClick={() =>
                            handleSetCsoportIrany(g.id, 'alatt')
                          }
                        >
                          Alá
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="h-7 flex-1"
                          onClick={() =>
                            handleSetCsoportIrany(g.id, 'mellett')
                          }
                        >
                          Mellé
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-7 w-full"
                        onClick={() => handleReturnFromWaiting(first.id)}
                      >
                        Vissza a táblára
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-full"
                        onClick={() => handleBreakCsoport(g.id)}
                      >
                        Szétbontás
                      </Button>
                    </div>
                  )
                })}

              {waitingPieces
                .filter(
                  (w) =>
                    !selectedCsoportok.some((g) =>
                      g.darabok.some((d) => d.id === w.id)
                    )
                )
                .map((w) => {
                  const selIdx = waitingSel.indexOf(w.id)
                  return (
                    <div
                      key={w.id}
                      className="flex min-h-8 flex-col gap-1 rounded-md border border-border bg-surface px-2 py-1.5 text-ink shadow-sm"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          className="size-3.5 shrink-0 accent-primary"
                          checked={selIdx >= 0}
                          onChange={() => toggleWaitingSel(w.id)}
                          aria-label="Kijelölés csoporthoz"
                        />
                        {selIdx >= 0 ? (
                          <span className="w-4 shrink-0 text-[11px] tabular-nums text-ink-muted">
                            {selIdx + 1}.
                          </span>
                        ) : null}
                        <div
                          className="flex min-w-0 flex-1 cursor-grab items-center gap-1.5 active:cursor-grabbing"
                          style={{ touchAction: 'none' }}
                          title="Húzd vissza a táblára"
                          onPointerDown={(e) => {
                            if (e.button !== 0) return
                            e.preventDefault()
                            try {
                              e.currentTarget.setPointerCapture(e.pointerId)
                            } catch {
                              /* ignore */
                            }
                            handlePieceDragStart(
                              {
                                id: w.id,
                                wMm: w.wMm,
                                hMm: w.hMm,
                                sizeText: w.sizeText,
                                fill: w.fill
                              },
                              e,
                              { fromWaiting: true }
                            )
                          }}
                        >
                          <span
                            className="size-3.5 shrink-0 rounded-[2px] border border-border"
                            style={{ backgroundColor: w.fill }}
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug break-words tabular-nums">
                            {w.sizeText}
                          </span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-7 w-full"
                        onClick={() => handleReturnFromWaiting(w.id)}
                      >
                        Vissza a táblára
                      </Button>
                    </div>
                  )
                })}
            </>
          )}
        </div>

        {status === 'ready' && anyagOsszesito ? (
          <section
            className="mt-2 shrink-0 border-t border-border px-2 pt-2"
            aria-label="Anyag összesítő"
            title={`${anyagOsszesito.name}: ${anyagOsszesito.boards} db tábla, ${anyagOsszesito.cutM.toFixed(1)} m`}
          >
            <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
              Anyag
            </p>
            <dl className="space-y-1 tabular-nums text-ink">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-hint text-ink-muted">Tábla</dt>
                <dd className="text-[15px] font-semibold leading-none">
                  {anyagOsszesito.boards} db
                  {anyagOsszesito.deltaBoards != null &&
                  anyagOsszesito.deltaBoards !== 0 ? (
                    <span className="ml-1 text-[11px] font-medium text-ink-muted">
                      ({anyagOsszesito.deltaBoards > 0 ? '+' : ''}
                      {anyagOsszesito.deltaBoards})
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-hint text-ink-muted">Vágás</dt>
                <dd className="text-[13px] font-medium leading-none">
                  {anyagOsszesito.cutM.toFixed(1).replace('.', ',')} m
                  {anyagOsszesito.deltaCutM != null &&
                  Math.abs(anyagOsszesito.deltaCutM) >= 0.05 ? (
                    <span className="ml-1 text-[11px] font-medium text-ink-muted">
                      ({anyagOsszesito.deltaCutM > 0 ? '+' : ''}
                      {anyagOsszesito.deltaCutM.toFixed(1).replace('.', ',')} m)
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
            {selectedPlanMaterial?.szelezesCsokkentve ? (
              <p className="mt-1 text-[11px] leading-snug text-ink">
                Szélezés 10 mm
              </p>
            ) : null}
          </section>
        ) : null}

        {status === 'ready' && projektOsszesito ? (
          <section
            className="mt-2 shrink-0 border-t border-border px-1.5 pt-2"
            aria-label="Projekt összesítő"
            title={`Összes: ${projektOsszesito.boards} db tábla, ${projektOsszesito.cutM.toFixed(1)} m, ${projektOsszesito.anyagok} anyag`}
          >
            <div className="rounded-md bg-subtle px-2 py-2">
              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                Összes
              </p>
              <dl className="space-y-1 tabular-nums text-ink-secondary">
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-hint text-ink-muted">Tábla</dt>
                  <dd className="text-[13px] font-medium leading-none">
                    {projektOsszesito.boards} db
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-hint text-ink-muted">Vágás</dt>
                  <dd className="text-[13px] font-medium leading-none">
                    {projektOsszesito.cutM.toFixed(1).replace('.', ',')} m
                  </dd>
                </div>
              </dl>
              <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">
                {projektOsszesito.anyagok} anyag
              </p>
            </div>
          </section>
        ) : null}
      </aside>

      {drag?.active ? (
        <div
          className={cn(
            'pointer-events-none fixed z-50 flex max-w-xs items-center gap-1.5 rounded-md border bg-surface px-2.5 py-1.5 shadow-md',
            drag.hely || drag.overWaiting
              ? 'border-border'
              : 'border-danger-ink'
          )}
          style={{
            left: drag.x + 12,
            top: drag.y + 12
          }}
          aria-hidden
        >
          <span
            className="size-3.5 shrink-0 rounded-[2px] border border-border"
            style={{ backgroundColor: drag.piece.fill }}
          />
          <span className="text-[13px] font-medium tabular-nums text-ink">
            {drag.piece.sizeText}
          </span>
          {drag.okText && !drag.overWaiting ? (
            <span className="text-hint text-danger-ink">{drag.okText}</span>
          ) : null}
        </div>
      ) : null}

      {selectedMaterialId && selectedSheet && profile ? (
        <SzabasAnyagBeallitasokDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          materialName={selectedResult?.material_name ?? selectedSheet.name}
          defaults={{
            trimMm: profile.trimMm,
            maxForgatas: profile.maxForgatas,
            lengthMm: selectedSheet.length_mm,
            widthMm: selectedSheet.width_mm
          }}
          value={overridesByMaterialId[selectedMaterialId] ?? {}}
          onApply={(next) => {
            void applyMaterialOverride(selectedMaterialId, next)
          }}
          onReset={() => {
            void applyMaterialOverride(selectedMaterialId, null)
          }}
        />
      ) : null}

      <SzabasCsikModositottDialog
        open={modositottOpen}
        onOpenChange={setModositottOpen}
        rows={modositottSorok}
        kihagy={csikokKihagy}
        minElzart={profile?.csikok.minElzart ?? 130}
        onToggle={(forrasId, active) => {
          void handleCsikToggle(forrasId, active)
        }}
        busy={status === 'loading'}
      />
    </div>
  )
}
