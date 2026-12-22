'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  ArrowLeft,
  ChevronDown,
  Download,
  Factory,
  MoreHorizontal,
  Printer,
  Redo2,
  Send,
  Undo2,
  X
} from 'lucide-react'
import { toast } from 'sonner'

import {
  VagasiTerkep,
  type VagasiNezet
} from '@/components/opti/vagasi-terkep'
import { ConfirmDialog } from '@/components/patterns/confirm-dialog'
import { AssignProductionDialog } from '@/components/quotes/assign-production-dialog'
import {
  SzabasTerkepBoardCanvas,
  type SzabasDragPiece
} from '@/components/quotes/szabas-terkep-board-canvas'
import { SzabasTerkepLeftRail } from '@/components/quotes/szabas-terkep-left-rail'
import { Button, buttonVariants } from '@/components/ui/button'
import { MenuSelect } from '@/components/ui/menu-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { SavosResult } from '@/lib/opti/engine/savos-adapter'
import {
  anyagVagasHosszM,
  vagasHosszOsszegM,
  meretSzinek,
  tablaBeallitas,
  type AnyagTerv,
  type Maradek,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import { elhelyezCached } from '@/lib/opti/rajz-cache'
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
  clearAllKeziSessionsForQuote,
  clearKeziSession,
  hydrateKeziMaterials,
  mentettAlairasFrom,
  saveKeziSession
} from '@/lib/opti/szabas-kezi-session'
import {
  anyagModosult,
  kihagyModosult,
  tervAlairas
} from '@/lib/opti/engine/terv-alairas'
import { stableStringify } from '@/lib/opti/cutting-plan-hash'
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
  listCimkeEdgeErrors,
  resolveGyartasiSor
} from '@/lib/opti/gyartasi-sorok'
import {
  canExportMachineFiles,
  CUT_MACHINE_PROFILES,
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
import { panelsFingerprint } from '@/lib/opti/cutting-plan-hash'
import {
  buildSavedPlan,
  clearPlanStorage,
  downloadExportFilesAsZip,
  loadPlanFromStorage,
  planHasTervHiba,
  planHasUnplaced,
  planMatchesPanels,
  planMotorVerzioOk,
  REGI_MOTOR_UZENET,
  type SzabasSavedPlan
} from '@/lib/opti/szabas-plan'
import {
  clearGepreTorlesPendingAction,
  kiadSzabastervAction,
  loadGepreKuldveSentFilesAction,
  setGepreTorlesPendingAction
} from '@/lib/quotes/cutting-plan-actions'
import {
  szabasKiadasPrimaryVar,
  szabasKiadasValaszErvenyes,
  szabasUjraKiadasNeeded,
  szabasUjrakiadasKihagyMappa,
  type KiadasInfoAllapot,
  type LatestKiadas
} from '@/lib/quotes/szabas-terkep-primary'
import {
  cuttingPlanGyartasba,
  cuttingPlanListKiadas,
  cuttingPlanLoad,
  cuttingPlanLoadKiadasSnapshot,
  cuttingPlanMachineIds,
  cuttingPlanMarkSent,
  cuttingPlanSave,
  cuttingPlanSuggest
} from '@/lib/quotes/cutting-plan-client'
import {
  fetchSzabasElolegFrissen,
  fetchSzabasMunkalapAdatok
} from '@/lib/quotes/szabas-munkalap-client'
import type { SzabasMunkalapAdatok } from '@/lib/quotes/szabas-munkalap-adatok'
import type { SzabasTerkepInitialBoot } from '@/lib/quotes/szabas-terkep-page-load'
import type { QuoteGepreTorlesPending } from '@/lib/quotes/cutting-plan-types'
import type { SuggestProductionResult } from '@/lib/quotes/suggest-production-action'
import {
  gyartasbaPerfFinish,
  gyartasbaPerfMark,
  gyartasbaPerfStart
} from '@/lib/quotes/gyartasba-adas-perf'
import type { PlanMunkalapFejlec } from '@/lib/quotes/cutting-plan-embed'
import {
  exportMachineFilesFromKiadas,
  munkalapFromKiadasSnapshot,
  type CuttingPlanKiadasRow
} from '@/lib/quotes/cutting-plan-kiadas'
import {
  canPersistCuttingPlan,
  CONFLICT_MSG,
  describeExportBlock,
  describeSaveBlock,
  formatKiadasRelative,
  panelsStaleBlocksSave,
  PANELS_STALE_MSG,
  PREVIEW_STATUS_MSG
} from '@/lib/quotes/cutting-plan-ui'
import { gepfajlNevReszek, munkalapFajlnev } from '@/lib/opti/gepfajl-nev'
import {
  munkalapHtml,
  tetelTooltipById,
  type LapAnyag,
  type LapDarab
} from '@/lib/opti/engine/munkalap'
import { enrichMunkalapElIgeny } from '@/lib/opti/munkalap-el-igeny'
import { enrichMunkalapMegmunkalas } from '@/lib/opti/munkalap-megmunkalas'
import {
  applyElolegToMunkalap,
  applyMennyisegToMunkalap,
  applySzolgaltatasToMunkalap
} from '@/lib/quotes/munkalap-mennyiseg'
import {
  canUseDirectoryPicker,
  directoryHandleToAdapter,
  ensureDirPermission,
  exportFilesToSentEntries,
  formatSendSuccess,
  formatZipFallback,
  mappaEngedelySorban,
  removeExportFilesFromDirs,
  writeExportFilesToDirs
} from '@/lib/opti/machine-folder-send'
import { loadMachineFolders } from '@/lib/opti/machine-folder-store'
import { printHtmlDocument } from '@/lib/opti/print-html'
import {
  kicsinyitPrintLogo,
  MUNKALAP_FEJLEC_LOGO_PX,
  MUNKALAP_LABLEC_LOGO_PX
} from '@/lib/opti/print-logo'
import {
  fagyasEsemenyAllit,
  fagyasFigyeloIndit,
  fagyasValtasElsoRajz,
  fagyasValtasStart,
  fagyasValtasTervBetoltve
} from '@/lib/quotes/szabas-fagyas-log'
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
  quoteNumber: string
  orderNumber?: string | null
  productionDate?: string | null
  barcode?: string | null
  customerName: string
  customerMobile?: string | null
  customerEmail?: string | null
  projectName: string | null
  exitHref: string
  /** Mentés kapu: ordered / in_production. */
  quoteStatus: string
  /**
   * Staff: mentés + kiadás. Partner: false — nincs Mentés / auto-save / kiadás.
   * @default true
   */
  persistEnabled?: boolean
  /** RSC-n feloldott default gép — egy boot, nincs második load. */
  initialMachineId?: string | null
  /** Rendelés gyártási gépe — eltérésnél kiadáskor confirm. */
  productionMachineId?: string | null
  productionMachineName?: string | null
  /** Régi gép fájljai nem törölhetők — tartós figyelmeztetés. */
  gepreTorlesPending?: QuoteGepreTorlesPending | null
  panels: OptiPanelDraft[]
  sheetMaterials: OptiSheetMaterialOption[]
  edgeMaterials?: OptiEdgeMaterialOption[]
  machines: SzabasMachineOption[]
  /** Céges műhelyszabályok → profil csikok. */
  workshopCsikok?: CsikBeallitas | null
  companyName?: string | null
  companyLogoDataUrl?: string | null
  /** Vevői munkalap átvételi blokkja, a cégadatokból. */
  companyAtvetel?: import('@/lib/opti/munkalap-atvetel').MunkalapAtvetel | null
  turinovaLogoDataUrl?: string | null
  /** Ajánlat PDF élzáró összesítő (ugyanaz a sorrend). */
  elzarok?: Array<{
    anyag: string
    elzaro: string
    jel: string
    hosszM: number
  }>
  /** Ajánlat összesítő mennyiség — munkalap Tábla / m², régi snapshot pótlásához. */
  anyagMennyiseg?: Array<{
    sheetMaterialId: string
    boardsCharged: number
    chargedSqm: number
    wasteMulti: number
  }>
  /** Régi snapshot pótlása: komplett ajánlat bruttó végösszege. */
  bruttoOsszesen?: number | null
  /** Régi snapshot pótlása: ajánlat szolgáltatásmennyiségei. */
  szolgaltatasok?: import('@/lib/opti/engine/munkalap').MunkalapSzolgaltatas[] | null
  /** Nyomtatáskori élő befizetésösszeg. Hiányzik: 0. */
  elolegOsszesen?: number | null
  /** Szerveroldali első terv. Megnyitáskor nincs op:load. */
  initialBoot?: SzabasTerkepInitialBoot | null
}

type DbPlanMeta = {
  verzio: number
  kiadas: number
  panelsFingerprint: string
  tartalomHash: string
  alapPlan: SzabasSavedPlan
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

/** Mini ábra: egymás alá (1 felül), szálvonalakkal. */
function CsoportIranyIconAlatt({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 14 14"
      width="14"
      height="14"
      className={className}
      aria-hidden
    >
      <rect x="1.5" y="4" width="5" height="6" rx="0.8" fill="currentColor" opacity="0.35" />
      <rect x="7.5" y="4" width="5" height="6" rx="0.8" fill="currentColor" opacity="0.35" />
      <path
        d="M2.5 5.5h3M2.5 7h3M2.5 8.5h3M8.5 5.5h3M8.5 7h3M8.5 8.5h3"
        stroke="currentColor"
        strokeWidth="0.7"
        opacity="0.85"
      />
    </svg>
  )
}

/** Mini ábra: egymás mellé (1 balra), szálvonalakkal. */
function CsoportIranyIconMellett({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 14 14"
      width="14"
      height="14"
      className={className}
      aria-hidden
    >
      <rect x="2" y="1.5" width="10" height="4.5" rx="0.8" fill="currentColor" opacity="0.35" />
      <rect x="2" y="8" width="10" height="4.5" rx="0.8" fill="currentColor" opacity="0.35" />
      <path
        d="M3.5 3h7M3.5 4.5h7M3.5 9.5h7M3.5 11h7"
        stroke="currentColor"
        strokeWidth="0.7"
        opacity="0.85"
      />
    </svg>
  )
}

function formatMunkalapDatum(iso: string | null | undefined): string {
  if (!iso) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim())
  if (!m) return iso
  return `${m[1]}. ${m[2]}. ${m[3]}.`
}

function formatNyomtatva(d = new Date()): string {
  return `${d.getFullYear()}. ${String(d.getMonth() + 1).padStart(2, '0')}. ${String(d.getDate()).padStart(2, '0')}.`
}

export function SzabasTerkepClient({
  quoteId,
  quoteNumber,
  orderNumber = null,
  productionDate = null,
  barcode = null,
  customerName,
  customerMobile = null,
  customerEmail = null,
  projectName,
  exitHref,
  quoteStatus,
  persistEnabled = true,
  initialMachineId = null,
  productionMachineId = null,
  productionMachineName = null,
  gepreTorlesPending = null,
  panels,
  sheetMaterials,
  edgeMaterials = [],
  machines,
  workshopCsikok = null,
  companyName = null,
  companyLogoDataUrl = null,
  companyAtvetel = null,
  turinovaLogoDataUrl = null,
  elzarok = [],
  initialBoot = null
}: SzabasTerkepClientProps) {
  const printPackRef = useRef<SzabasMunkalapAdatok | null>(null)
  const printPackPromiseRef = useRef<Promise<SzabasMunkalapAdatok> | null>(
    null
  )
  const initialBootAppliedRef = useRef(false)
  const initialBootConsumedRef = useRef(false)
  const router = useRouter()
  const searchParams = useSearchParams()
  const projectLabel = projectName?.trim() || null
  const orderLabel = orderNumber?.trim() || quoteNumber
  /**
   * DB mentés / kiadás: staff + ordered/in_production.
   * Draft (és egyéb státusz) staffon: előnézet, nincs auto-mentés.
   * Partner (`persistEnabled` false): külön ág, nem draft-előnézet copy.
   */
  const dbPersistable =
    persistEnabled && canPersistCuttingPlan(quoteStatus)
  const isDraftPreview =
    persistEnabled && !canPersistCuttingPlan(quoteStatus)

  /** Sigma/Gabbiani + kézi (Gyuri) — kézinél csak munkalap/kiadás. */
  const cutMachines = useMemo(() => {
    const withProfile = machines.filter(
      (m) => resolveCutMachineProfile(m) != null
    )
    const manual = machines.filter(
      (m) =>
        m.machine_type === 'manual' ||
        (m.cut_controller !== 'sigma' && m.cut_controller !== 'gabbiani')
    )
    const byId = new Map<string, SzabasMachineOption>()
    for (const m of [...withProfile, ...manual]) byId.set(m.id, m)
    return [...byId.values()]
  }, [machines])

  const [machineId, setMachineId] = useState<string | null>(() => {
    if (
      initialMachineId &&
      cutMachines.some((m) => m.id === initialMachineId)
    ) {
      return initialMachineId
    }
    if (
      productionMachineId &&
      cutMachines.some((m) => m.id === productionMachineId)
    ) {
      return productionMachineId
    }
    return cutMachines[0]?.id ?? null
  })
  const [machineReady, setMachineReady] = useState(() =>
    Boolean(
      (initialMachineId &&
        cutMachines.some((m) => m.id === initialMachineId)) ||
        (productionMachineId &&
          cutMachines.some((m) => m.id === productionMachineId)) ||
        !persistEnabled
    )
  )
  const [suggestPrefetch, setSuggestPrefetch] =
    useState<SuggestProductionResult | null>(null)

  // Default gép: RSC initial → production_machine → legnagyobb kiadású terv → lista első
  useEffect(() => {
    if (machineReady) return
    if (
      productionMachineId &&
      cutMachines.some((m) => m.id === productionMachineId)
    ) {
      setMachineId((prev) =>
        prev === productionMachineId ? prev : productionMachineId
      )
      setMachineReady(true)
      return
    }
    if (!persistEnabled || cutMachines.length === 0) {
      setMachineReady(true)
      return
    }
    let cancelled = false
    void cuttingPlanMachineIds(quoteId).then((r) => {
      if (cancelled) return
      const pref = r.ok ? r.preferredMachineId : null
      if (pref && cutMachines.some((m) => m.id === pref)) {
        setMachineId((prev) => (prev === pref ? prev : pref))
      }
      setMachineReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [
    machineReady,
    productionMachineId,
    cutMachines,
    persistEnabled,
    quoteId
  ])

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === machineId) ?? null,
    [machines, machineId]
  )
  const selectedCutSettingsKey = selectedMachine?.cut_settings
    ? JSON.stringify(selectedMachine.cut_settings)
    : ''
  const profile: CutMachineProfile | null = useMemo(() => {
    if (!selectedMachine) return null
    const resolved = resolveCutMachineProfile(
      selectedMachine,
      selectedMachine.cut_settings,
      workshopCsikok
    )
    if (resolved) return resolved
    // Kézi gép: layout Gabbiani alapprofil + műhely csíkok
    return {
      ...CUT_MACHINE_PROFILES.gabbiani,
      csikok: workshopCsikok ?? CUT_MACHINE_PROFILES.gabbiani.csikok
    }
  }, [
    selectedMachine?.id,
    selectedMachine?.cut_controller,
    selectedCutSettingsKey,
    workshopCsikok,
    selectedMachine
  ])
  const isManualMachine = Boolean(
    selectedMachine &&
      !canExportMachineFiles(selectedMachine)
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

  /** DB mentés meta (verzió, kiadás, fingerprint). */
  const [dbMeta, setDbMeta] = useState<DbPlanMeta | null>(null)
  const [latestKiadas, setLatestKiadas] = useState<LatestKiadas | null>(() =>
    initialBoot?.kind === 'plan' ? initialBoot.latestKiadas : null
  )
  const [kiadasInfo, setKiadasInfo] = useState<KiadasInfoAllapot>(() => {
    if (!initialBoot) return 'loading'
    if (initialBoot.kind === 'error') return 'error'
    if (initialBoot.kind === 'plan' && initialBoot.latestKiadasError) {
      return 'error'
    }
    return 'ready'
  })
  const [kiadasInfoError, setKiadasInfoError] = useState<string | null>(() => {
    if (initialBoot?.kind === 'error') return initialBoot.message
    if (initialBoot?.kind === 'plan') return initialBoot.latestKiadasError
    return null
  })
  const [kiadasListaHiba, setKiadasListaHiba] = useState<string | null>(null)
  const [kiadasRowsMachineId, setKiadasRowsMachineId] = useState<string | null>(
    null
  )
  const [kiadasBetoltesKulcs, setKiadasBetoltesKulcs] = useState(0)
  /** Utoljára mentett / tiszta állapot — ehhez viszonyítjuk a módosulást. */
  const [cleanSnapshot, setCleanSnapshot] = useState<{
    plan: SzabasSavedPlan
    csoportok: Record<string, Csoport[]>
  } | null>(null)
  const [saveBusy, setSaveBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [panelsStale, setPanelsStale] = useState(false)
  const [kiadasRows, setKiadasRows] = useState<CuttingPlanKiadasRow[]>([])
  const [assignOpen, setAssignOpen] = useState(false)
  const [ujraKiadasOpen, setUjraKiadasOpen] = useState(false)
  const [reoptStaleOpen, setReoptStaleOpen] = useState(false)
  /** Módosítás dialógusból (?datum=) — Újra kiadás RPC-hez. */
  const [pendingUjraDate, setPendingUjraDate] = useState<string | null>(null)
  const [pendingOpenUjra, setPendingOpenUjra] = useState(false)
  const pendingUjraMachineRef = useRef<string | null>(null)
  const [torlesPending, setTorlesPending] =
    useState<QuoteGepreTorlesPending | null>(gepreTorlesPending ?? null)
  const [torlesDismissBusy, setTorlesDismissBusy] = useState(false)
  const [kiadasBusy, setKiadasBusy] = useState(false)
  const [kiadasExpanded, setKiadasExpanded] = useState(false)
  const [gepfajlMenuOpen, setGepfajlMenuOpen] = useState(false)
  const [zipMenuOpen, setZipMenuOpen] = useState(false)
  const [machineFoldersReady, setMachineFoldersReady] = useState(false)
  const [sendBusy, setSendBusy] = useState(false)
  const gepfajlMenuRef = useRef<HTMLDivElement>(null)
  const zipMenuRef = useRef<HTMLDivElement>(null)
  /** Utolsó sikeres DB mentés — Elvetéshez. */
  const lastSavedRef = useRef<{
    plan: SzabasSavedPlan
    csoportok: Record<string, Csoport[]>
    meta: DbPlanMeta
  } | null>(null)
  const dbVerzioRef = useRef<number | null>(null)
  /** Kattintáskor indított mappa-engedélykérés. */
  const mappaEngedelyRef = useRef<Promise<boolean> | null>(null)
  /** Gépenként a mappa-handle-ök, hogy kattintáskor await nélkül lehessen engedélyt kérni. */
  const mappaCacheRef = useRef<
    Map<string, import('@/lib/opti/machine-folder-store').StoredMachineFolders>
  >(new Map())
  const dirtyMasGepResolve = useRef<((ok: boolean) => void) | null>(null)
  const [dirtyMasGepOpen, setDirtyMasGepOpen] = useState(false)
  const [dirtyMasGepSzoveg, setDirtyMasGepSzoveg] = useState('')
  /** Másik gép kiadása után a képernyő nem mentett terve — refresh/boot ne dobja el. */
  const keptDirtyRef = useRef<{
    machineId: string
    plan: SzabasSavedPlan
    csoportok: Record<string, Csoport[]>
  } | null>(null)
  const loadGenRef = useRef(0)
  const machineIdRef = useRef(machineId)
  machineIdRef.current = machineId
  const optimizeAbortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return fagyasFigyeloIndit()
  }, [])

  useEffect(() => {
    if (!gepfajlMenuOpen && !zipMenuOpen) return
    function onDoc(e: MouseEvent) {
      const t = e.target as Node
      if (
        gepfajlMenuRef.current &&
        !gepfajlMenuRef.current.contains(t)
      ) {
        setGepfajlMenuOpen(false)
      }
      if (zipMenuRef.current && !zipMenuRef.current.contains(t)) {
        setZipMenuOpen(false)
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setGepfajlMenuOpen(false)
        setZipMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [gepfajlMenuOpen, zipMenuOpen])

  useEffect(() => {
    if (!canUseDirectoryPicker()) return
    let cancelled = false
    void (async () => {
      for (const m of machines) {
        if (!canExportMachineFiles(m)) continue
        try {
          const row = await loadMachineFolders(m.id)
          if (cancelled) return
          if (row) mappaCacheRef.current.set(m.id, row)
          else mappaCacheRef.current.delete(m.id)
        } catch {
          /* ignore */
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [machines])

  useEffect(() => {
    let cancelled = false
    async function checkFolders() {
      const gep = machines.find((m) => m.id === machineId)
      if (
        !machineId ||
        !canUseDirectoryPicker() ||
        (gep != null && !canExportMachineFiles(gep))
      ) {
        if (!cancelled) setMachineFoldersReady(false)
        return
      }
      try {
        const row = await loadMachineFolders(machineId)
        if (row) mappaCacheRef.current.set(machineId, row)
        else mappaCacheRef.current.delete(machineId)
        if (!cancelled) setMachineFoldersReady(Boolean(row))
      } catch {
        if (!cancelled) setMachineFoldersReady(false)
      }
    }
    void checkFolders()
    return () => {
      cancelled = true
    }
  }, [machineId, machines])

  const grainByMaterialId = useMemo(() => {
    const m: Record<string, boolean> = {}
    for (const s of sheetMaterials) m[s.id] = Boolean(s.grain_direction)
    return m
  }, [sheetMaterials])

  const currentPanelsFp = useMemo(
    () => panelsFingerprint({ panels, grainByMaterialId }),
    [panels, grainByMaterialId]
  )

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
        /** Partial opti: csak ezek cserélődnek az alapban. */
        replacedMaterialIds?: string[]
      }
    ): SzabasSavedPlan | null => {
      const summarized = summarizeOptimizeResults(data)
      const overrides = opts?.overrides ?? overridesRef.current
      const kihagy = opts?.csikokKihagy ?? csikokKihagyRef.current
      const replaced = opts?.replacedMaterialIds

      if (summarized.materials.length === 0 && !opts?.previousMaterials?.length) {
        setMaterials([])
        setAnyagTervById({})
        setCsoportokById({})
        setWaitingSel([])
        setHistoryById({})
        setExportError(null)
        setStatus('empty')
        setSavedPlan(null)
        setCleanSnapshot(null)
        setCsikokKihagy([])
        clearPlanStorage(quoteId)
        clearAllKeziSessionsForQuote(quoteId)
        setSelectedMaterialId(null)
        setSelectedBoardId(null)
        return null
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

      const freshAlap = Object.fromEntries(
        (replaced
          ? plan.materials.filter((m) => replaced.includes(m.material_id))
          : plan.materials
        ).map((m) => [m.material_id, anyagTervFromPlan(m)] as const)
      )
      setAlapTervById((prev) =>
        replaced ? { ...prev, ...freshAlap } : freshAlap
      )

      if (replaced) {
        setHistoryById((prev) => {
          const n = { ...prev }
          for (const id of replaced) delete n[id]
          return n
        })
      } else {
        setHistoryById({})
      }
      setSelectedPieceId(null)

      const mentettOf = (m: (typeof plan.materials)[number]) => ({
        terv: freshAlap[m.material_id] ?? anyagTervFromPlan(m),
        csoportok: [] as Csoport[]
      })

      const hydrated = hydrateKeziMaterials(
        quoteId,
        mId,
        plan.materials,
        mentettOf,
        syncMaterialPlanFromAnyagTerv
      )
      const nextPlan = { ...plan, materials: hydrated.materials }

      if (replaced) {
        setAnyagTervById((prev) => {
          const n = { ...prev }
          for (const id of replaced) delete n[id]
          return { ...n, ...hydrated.anyagById }
        })
        setCsoportokById((prev) => {
          const n = { ...prev }
          for (const id of replaced) delete n[id]
          return { ...n, ...hydrated.csoportokById }
        })
      } else {
        setAnyagTervById(hydrated.anyagById)
        setCsoportokById(hydrated.csoportokById)
      }

      setSavedPlan(nextPlan)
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
      return nextPlan
    },
    [quoteId]
  )

  function showPlanOnCanvas(
    plan: SzabasSavedPlan,
    opts: {
      /** false = ez a tiszta baseline; true = nincs tiszta mentés (local piszkozat). */
      dirty: boolean
      csoportok?: Record<string, Csoport[]>
      alapPlan?: SzabasSavedPlan | null
      hydrateKezi?: boolean
    }
  ) {
    const alapSource = opts.alapPlan ?? plan
    const alapMap = Object.fromEntries(
      alapSource.materials.map((m) => [m.material_id, anyagTervFromPlan(m)])
    )
    setAlapTervById(alapMap)
    setHistoryById({})
    setSelectedPieceId(null)
    setCsikokKihagy(plan.csikokKihagy ?? [])
    const ov = plan.overridesByMaterialId ?? {}
    setOverridesByMaterialId(ov)

    const baselineCsoportok = opts.csoportok ?? {}
    if (!opts.dirty) {
      setCleanSnapshot({
        plan: structuredClone(plan),
        csoportok: structuredClone(baselineCsoportok)
      })
    } else {
      setCleanSnapshot(null)
    }

    let nextPlan = plan
    let anyag: Record<string, AnyagTerv> = {}
    let csoportok: Record<string, Csoport[]> = { ...baselineCsoportok }

    if (opts.hydrateKezi && machineId) {
      const hydrated = hydrateKeziMaterials(
        quoteId,
        machineId,
        plan.materials,
        (m) => ({
          terv: anyagTervFromPlan(m),
          csoportok: baselineCsoportok[m.material_id] ?? []
        }),
        syncMaterialPlanFromAnyagTerv
      )
      nextPlan = { ...plan, materials: hydrated.materials }
      anyag = hydrated.anyagById
      csoportok = { ...csoportok, ...hydrated.csoportokById }
    } else {
      for (const m of plan.materials) {
        anyag[m.material_id] = anyagTervFromPlan(m)
      }
    }

    setAnyagTervById(anyag)
    setCsoportokById(csoportok)
    setWaitingSel([])
    setSavedPlan(nextPlan)
    setMaterials(nextPlan.materials.map((m) => m.result))
    setStatus('ready')
    setExportError(null)
    const first = nextPlan.materials[0]
    if (first) {
      setSelectedMaterialId(first.material_id)
      const firstBoard =
        first.result.placements
          .map((p) => p.board_id || 1)
          .sort((a, b) => a - b)[0] ?? 1
      setSelectedBoardId(firstBoard)
    }
  }

  function buildMunkalapFejlec(): PlanMunkalapFejlec {
    const gep =
      cutMachines.find((m) => m.id === machineId)?.name?.trim() ||
      selectedMachine?.name?.trim() ||
      '—'
    const pack = printPackRef.current
    const elzarokMost = pack?.elzarok?.length
      ? pack.elzarok
      : elzarok.length
        ? elzarok
        : undefined
    return {
      vevo: customerName,
      munka: projectName?.trim() || undefined,
      vevoTelefon: customerMobile?.trim() || undefined,
      vevoEmail: customerEmail?.trim() || undefined,
      rendeles: orderNumber?.trim() || quoteNumber,
      vonalkod: barcode?.trim() || '',
      gep,
      gyartas: formatMunkalapDatum(productionDate),
      gyartasIso: productionDate?.trim() || null,
      elzarok: elzarokMost,
      cegNev: pack?.companyName || companyName || undefined
    }
  }

  function ensurePrintPack(): Promise<SzabasMunkalapAdatok> {
    if (printPackRef.current) return Promise.resolve(printPackRef.current)
    if (!printPackPromiseRef.current) {
      printPackPromiseRef.current = fetchSzabasMunkalapAdatok(quoteId)
        .then((adatok) => {
          printPackRef.current = adatok
          return adatok
        })
        .catch((err) => {
          printPackPromiseRef.current = null
          throw err
        })
    }
    return printPackPromiseRef.current
  }

  async function persistPlan(args: {
    plan: SzabasSavedPlan
    csoportok: Record<string, Csoport[]>
    source: 'optimize' | 'manual'
    replacedMaterialIds?: string[] | 'all'
    confirmWarnings?: boolean
    expectedGen?: number
  }): Promise<boolean> {
    if (!persistEnabled || !dbPersistable) return false
    if (!machineId) return false
    // Újraopti a jelenlegi tételekre: a stale flag mentést ne blokkolja
    // (különben zsákutca — opti lefut, mentés forever PANELS_STALE).
    const block = describeSaveBlock({
      quoteStatus,
      plan: args.plan,
      panelsStale: panelsStaleBlocksSave(args.source, panelsStale)
    })
    if (block) {
      setSaveError(block)
      return false
    }
    setSaveBusy(true)
    setSaveError(null)
    try {
      if (persistEnabled) {
        await ensurePrintPack()
      }
      const result = await cuttingPlanSave({
        quoteId,
        machineId,
        plan: args.plan,
        csoportok: args.csoportok,
        source: args.source,
        expectedVerzio: dbVerzioRef.current,
        confirmWarnings: args.confirmWarnings,
        replacedMaterialIds: args.replacedMaterialIds,
        munkalap: buildMunkalapFejlec()
      })
      if (
        args.expectedGen != null &&
        loadGenRef.current !== args.expectedGen
      ) {
        return false
      }
      if (!result.ok) {
        if (result.code === 'warnings_need_confirm') {
          const ok = window.confirm(
            `${result.message}\n\nFigyelmeztetés ellenére is mented?`
          )
          if (ok) {
            setSaveBusy(false)
            return persistPlan({ ...args, confirmWarnings: true })
          }
          setSaveError(result.message)
          return false
        }
        if (result.code === 'conflict') {
          setSaveError(CONFLICT_MSG)
          return false
        }
        setSaveError(result.message)
        return false
      }
      const meta: DbPlanMeta = {
        verzio: result.verzio,
        kiadas: result.kiadas,
        panelsFingerprint: result.panelsFingerprint,
        tartalomHash: result.tartalomHash,
        alapPlan:
          args.source === 'optimize'
            ? args.plan
            : (lastSavedRef.current?.meta.alapPlan ?? args.plan)
      }
      // Manual: alap_plan unchanged on server — keep previous alap in meta
      if (args.source === 'manual' && lastSavedRef.current) {
        meta.alapPlan = lastSavedRef.current.meta.alapPlan
      } else if (args.source === 'optimize' && lastSavedRef.current) {
        const replaced = args.replacedMaterialIds ?? 'all'
        if (replaced !== 'all') {
          const byId = new Map(
            lastSavedRef.current.meta.alapPlan.materials.map((m) => [
              m.material_id,
              m
            ] as const)
          )
          for (const id of replaced) {
            const neu = args.plan.materials.find((m) => m.material_id === id)
            if (neu) byId.set(id, neu)
          }
          for (const m of args.plan.materials) {
            if (!byId.has(m.material_id)) byId.set(m.material_id, m)
          }
          meta.alapPlan = { ...args.plan, materials: [...byId.values()] }
        }
      }
      dbVerzioRef.current = result.verzio
      setDbMeta(meta)
      const cleanPlan = { ...args.plan, savedAt: result.savedAt }
      lastSavedRef.current = {
        plan: cleanPlan,
        csoportok: args.csoportok,
        meta
      }
      setCleanSnapshot({
        plan: structuredClone(cleanPlan),
        csoportok: structuredClone(args.csoportok)
      })
      setSaveError(null)
      if (args.source === 'optimize') {
        setPanelsStale(false)
      }
      clearPlanStorage(quoteId)
      clearAllKeziSessionsForQuote(quoteId)
      setSavedPlan(cleanPlan)
      if (keptDirtyRef.current?.machineId === machineId) {
        keptDirtyRef.current = null
      }
      if (result.unchanged) {
        toast.message('Nincs változás')
      }
      return true
    } catch (e) {
      setSaveError(
        e instanceof Error ? e.message : 'A mentés sikertelen.'
      )
      return false
    } finally {
      setSaveBusy(false)
    }
  }

  async function runOptimizeAndMaybeSave(opts?: {
    onlyMaterialIds?: string[]
    overrides?: Record<string, SavosPlanMaterialOverride>
    kihagy?: string[]
    previousMaterials?: SzabasSavedPlan['materials']
    keepSelection?: boolean
  }) {
    if (!profile || !selectedMachine) return
    const gen = loadGenRef.current
    optimizeAbortRef.current?.abort()
    const ac = new AbortController()
    optimizeAbortRef.current = ac
    fagyasEsemenyAllit('optimalizalas')
    setStatus('loading')
    setErrorMessage(null)
    setSaveError(null)
    const overridesSnapshot = opts?.overrides ?? overridesRef.current
    const kihagy = opts?.kihagy ?? csikokKihagyRef.current
    try {
      const body = buildSavosOptimizeRequest(
        panels,
        sheetMaterials,
        profile,
        edgeMaterials,
        {
          overridesByMaterialId: overridesSnapshot,
          onlyMaterialIds: opts?.onlyMaterialIds,
          csikokKihagy: kihagy
        }
      )
      if (body.materials.length === 0) {
        setStatus('empty')
        setMaterials([])
        setAnyagTervById({})
        return
      }
      const response = await fetch('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ac.signal
      })
      if (loadGenRef.current !== gen) return
      const data = (await response.json()) as
        | OptimizationResult[]
        | { error?: string; detail?: string }
      if (loadGenRef.current !== gen) return
      if (!response.ok || !Array.isArray(data)) {
        setStatus('error')
        setErrorMessage(
          !Array.isArray(data)
            ? data.detail || data.error || 'Az optimalizálás sikertelen.'
            : 'Az optimalizálás sikertelen.'
        )
        setMaterials([])
        return
      }
      if (loadGenRef.current !== gen) return
      const nextPlan = applyResults(
        data,
        profile,
        selectedMachine.id,
        selectedMachine.name,
        {
          overrides: overridesSnapshot,
          previousMaterials: opts?.previousMaterials,
          keepSelection: opts?.keepSelection,
          csikokKihagy: kihagy,
          replacedMaterialIds: opts?.onlyMaterialIds
        }
      )
      if (!nextPlan) return
      if (loadGenRef.current !== gen) return
      setPanelsStale(false)
      if (!dbPersistable) {
        setCleanSnapshot({
          plan: structuredClone(nextPlan),
          csoportok: {}
        })
        setSaveError(null)
        requestAnimationFrame(() => {
          requestAnimationFrame(() => fagyasValtasElsoRajz())
        })
        return
      }
      fagyasEsemenyAllit('mentes')
      await persistPlan({
        plan: nextPlan,
        csoportok: {},
        source: 'optimize',
        replacedMaterialIds: opts?.onlyMaterialIds ?? 'all',
        expectedGen: gen
      })
      if (loadGenRef.current !== gen) return
      requestAnimationFrame(() => {
        requestAnimationFrame(() => fagyasValtasElsoRajz())
      })
    } catch (e) {
      if (ac.signal.aborted || loadGenRef.current !== gen) return
      if (e instanceof DOMException && e.name === 'AbortError') return
      setStatus('error')
      setErrorMessage('Nem sikerült elérni az optimalizálást.')
      setMaterials([])
      setAnyagTervById({})
    }
  }

  useLayoutEffect(() => {
    if (initialBootAppliedRef.current) return
    if (!initialBoot || initialBoot.kind !== 'plan') return
    if (!machineId || initialBoot.machineId !== machineId) return
    initialBootAppliedRef.current = true
    const stale =
      initialBoot.panelsStale ||
      initialBoot.panelsFingerprint !== currentPanelsFp
    const meta: DbPlanMeta = {
      verzio: initialBoot.verzio,
      kiadas: initialBoot.kiadas,
      panelsFingerprint: initialBoot.panelsFingerprint,
      tartalomHash: initialBoot.tartalomHash,
      alapPlan: initialBoot.alapPlan
    }
    dbVerzioRef.current = initialBoot.verzio
    setDbMeta(meta)
    lastSavedRef.current = {
      plan: initialBoot.plan,
      csoportok: initialBoot.csoportok,
      meta
    }
    setLatestKiadas(initialBoot.latestKiadas)
    if (initialBoot.latestKiadasError) {
      setKiadasInfo('error')
      setKiadasInfoError(initialBoot.latestKiadasError)
    } else {
      setKiadasInfo('ready')
      setKiadasInfoError(null)
    }
    setPanelsStale(stale)
    clearPlanStorage(quoteId)
    showPlanOnCanvas(initialBoot.plan, {
      dirty: false,
      csoportok: initialBoot.csoportok,
      alapPlan: initialBoot.alapPlan,
      hydrateKezi: !stale
    })
    if (stale) setSaveError(PANELS_STALE_MSG)
    requestAnimationFrame(() => {
      requestAnimationFrame(() => fagyasValtasElsoRajz())
    })
    // Csak az első, szerverről jött terv.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (panels.length === 0) {
      setStatus('empty')
      setMaterials([])
      setAnyagTervById({})
      setSavedPlan(null)
      setCsikokKihagy([])
      setDbMeta(null)
      setLatestKiadas(null)
      setKiadasInfo('ready')
      setKiadasInfoError(null)
      setKiadasListaHiba(null)
      setKiadasRows([])
      setKiadasRowsMachineId(null)
      dbVerzioRef.current = null
      lastSavedRef.current = null
      return
    }

    if (!machineReady) return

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

    const gen = ++loadGenRef.current
    let cancelled = false
    const machine = selectedMachine

    async function boot() {
      if (
        !initialBootConsumedRef.current &&
        initialBoot &&
        initialBoot.machineId === machine.id &&
        initialBoot.kind === 'plan'
      ) {
        initialBootConsumedRef.current = true
        if (!initialBootAppliedRef.current) {
          initialBootAppliedRef.current = true
          const stale =
            initialBoot.panelsStale ||
            initialBoot.panelsFingerprint !== currentPanelsFp
          const meta: DbPlanMeta = {
            verzio: initialBoot.verzio,
            kiadas: initialBoot.kiadas,
            panelsFingerprint: initialBoot.panelsFingerprint,
            tartalomHash: initialBoot.tartalomHash,
            alapPlan: initialBoot.alapPlan
          }
          dbVerzioRef.current = initialBoot.verzio
          setDbMeta(meta)
          lastSavedRef.current = {
            plan: initialBoot.plan,
            csoportok: initialBoot.csoportok,
            meta
          }
          setLatestKiadas(initialBoot.latestKiadas)
          setPanelsStale(stale)
          showPlanOnCanvas(initialBoot.plan, {
            dirty: false,
            csoportok: initialBoot.csoportok,
            alapPlan: initialBoot.alapPlan,
            hydrateKezi: !stale
          })
          if (stale) setSaveError(PANELS_STALE_MSG)
        }
        const listPromise = dbPersistable
          ? cuttingPlanListKiadas(quoteId, machine.id)
          : null
        void applyKiadasLista(listPromise, gen, machine.id, cancelled)
        return
      }
      if (
        !initialBootConsumedRef.current &&
        initialBoot &&
        initialBoot.machineId === machine.id &&
        initialBoot.kind === 'error'
      ) {
        initialBootConsumedRef.current = true
        setKiadasInfo('error')
        setKiadasInfoError(initialBoot.message)
        setStatus('error')
        setErrorMessage(initialBoot.message)
        return
      }

      fagyasEsemenyAllit('terv-betoltes')
      setStatus('loading')
      setErrorMessage(null)
      setSaveError(null)
      setPanelsStale(false)
      setLatestKiadas(null)
      setKiadasInfo(dbPersistable ? 'loading' : 'ready')
      setKiadasInfoError(null)
      setKiadasListaHiba(null)
      setKiadasRows([])
      setKiadasRowsMachineId(null)

      const listPromise = dbPersistable
        ? cuttingPlanListKiadas(quoteId, machine.id)
        : null
      const skipLoad =
        !initialBootConsumedRef.current &&
        initialBoot?.kind === 'none' &&
        initialBoot.machineId === machine.id
      if (skipLoad) {
        initialBootAppliedRef.current = true
        initialBootConsumedRef.current = true
      }
      const loaded = skipLoad
        ? ({
            ok: false as const,
            code: 'not_found',
            message: 'Nincs mentett szabásterv.'
          })
        : await cuttingPlanLoad(quoteId, machine.id)
      if (
        !szabasKiadasValaszErvenyes({
          cancelled,
          requestGen: gen,
          currentGen: loadGenRef.current,
          requestMachineId: machine.id,
          currentMachineId: machineIdRef.current
        })
      ) {
        return
      }
      fagyasValtasTervBetoltve()

      if (loaded.ok) {
        setLatestKiadas(loaded.latestKiadas)
        if (loaded.latestKiadasError) {
          setKiadasInfo('error')
          setKiadasInfoError(loaded.latestKiadasError)
        } else {
          setKiadasInfo('ready')
          setKiadasInfoError(null)
        }
        const stale = loaded.panelsFingerprint !== currentPanelsFp
        setPanelsStale(stale)
        const meta: DbPlanMeta = {
          verzio: loaded.verzio,
          kiadas: loaded.kiadas,
          panelsFingerprint: loaded.panelsFingerprint,
          tartalomHash: loaded.tartalomHash,
          alapPlan: loaded.alapPlan
        }
        dbVerzioRef.current = loaded.verzio
        setDbMeta(meta)
        lastSavedRef.current = {
          plan: loaded.plan,
          csoportok: loaded.csoportok,
          meta
        }
        clearPlanStorage(quoteId)
        if (stale) {
          showPlanOnCanvas(loaded.plan, {
            dirty: false,
            csoportok: loaded.csoportok,
            alapPlan: loaded.alapPlan,
            hydrateKezi: false
          })
          setSaveError(PANELS_STALE_MSG)
          void applyKiadasLista(listPromise, gen, machine.id, cancelled)
          requestAnimationFrame(() => {
            requestAnimationFrame(() => fagyasValtasElsoRajz())
          })
          return
        }
        const kept = keptDirtyRef.current
        if (kept && kept.machineId === machine.id) {
          showPlanOnCanvas(kept.plan, {
            dirty: false,
            csoportok: kept.csoportok,
            alapPlan: loaded.alapPlan,
            hydrateKezi: false
          })
          setCleanSnapshot({
            plan: structuredClone(loaded.plan),
            csoportok: structuredClone(loaded.csoportok)
          })
          void applyKiadasLista(listPromise, gen, machine.id, cancelled)
          requestAnimationFrame(() => {
            requestAnimationFrame(() => fagyasValtasElsoRajz())
          })
          return
        }
        showPlanOnCanvas(loaded.plan, {
          dirty: false,
          csoportok: loaded.csoportok,
          alapPlan: loaded.alapPlan,
          hydrateKezi: true
        })
        void applyKiadasLista(listPromise, gen, machine.id, cancelled)
        requestAnimationFrame(() => {
          requestAnimationFrame(() => fagyasValtasElsoRajz())
        })
        return
      }

      if (loaded.code === 'db' || loaded.code === 'auth') {
        setKiadasInfo('error')
        setKiadasInfoError(loaded.message)
        setStatus('error')
        setErrorMessage(loaded.message)
        return
      }
      setLatestKiadas(null)
      setKiadasInfo('ready')
      setKiadasInfoError(null)

      // Nincs DB: localStorage — draft/előnézetben tiszta baseline, különben piszkozat
      const cached = loadPlanFromStorage(quoteId)
      if (
        cached &&
        cached.machineId === machine.id &&
        cached.materials.length > 0 &&
        planMatchesPanels(cached, panels) &&
        planMotorVerzioOk(cached)
      ) {
        dbVerzioRef.current = null
        setDbMeta(null)
        lastSavedRef.current = null
        showPlanOnCanvas(cached, {
          // Előnézet / partner: tiszta baseline. Menthető státusz: local = piszkozat.
          dirty: dbPersistable,
          hydrateKezi: dbPersistable,
          alapPlan: cached
        })
        requestAnimationFrame(() => {
          requestAnimationFrame(() => fagyasValtasElsoRajz())
        })
        return
      }
      if (cached) clearPlanStorage(quoteId)

      dbVerzioRef.current = null
      setDbMeta(null)
      lastSavedRef.current = null
      await runOptimizeAndMaybeSave()
    }

    const bootTimer = window.setTimeout(() => {
      void boot()
    }, 0)
    return () => {
      cancelled = true
      optimizeAbortRef.current?.abort()
      window.clearTimeout(bootTimer)
    }
    // machineId / profile váltáskor új boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    panels,
    currentPanelsFp,
    profile,
    selectedMachine?.id,
    selectedMachine?.name,
    cutMachines.length,
    quoteId,
    machineId,
    machineReady,
    dbPersistable,
    kiadasBetoltesKulcs,
    initialBoot
  ])

  async function reoptimizeMaterials(
    materialIds: string[] | undefined,
    nextOverrides: Record<string, SavosPlanMaterialOverride>,
    nextKihagy?: string[]
  ) {
    if (!profile || !selectedMachine) return
    const kihagy = nextKihagy ?? csikokKihagyRef.current
    const clearIds =
      materialIds ??
      savedPlan?.materials.map((m) => m.material_id) ??
      []
    for (const id of clearIds) {
      clearKeziSession(quoteId, id, selectedMachine.id)
    }
    // Partial: csoportok a nem cserélt anyagokon maradnak
    const csoportokKeep: Record<string, Csoport[]> = {
      ...(lastSavedRef.current?.csoportok ?? {}),
      ...csoportokById
    }
    if (materialIds) {
      for (const id of materialIds) delete csoportokKeep[id]
    } else {
      for (const k of Object.keys(csoportokKeep)) delete csoportokKeep[k]
    }

    if (!profile || !selectedMachine) return
    const gen = loadGenRef.current
    optimizeAbortRef.current?.abort()
    const ac = new AbortController()
    optimizeAbortRef.current = ac
    fagyasEsemenyAllit('optimalizalas')
    setStatus('loading')
    setErrorMessage(null)
    setSaveError(null)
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
        body: JSON.stringify(body),
        signal: ac.signal
      })
      if (loadGenRef.current !== gen) return
      const data = (await response.json()) as
        | OptimizationResult[]
        | { error?: string; detail?: string }
      if (loadGenRef.current !== gen) return
      if (!response.ok || !Array.isArray(data)) {
        setStatus('error')
        setErrorMessage(
          !Array.isArray(data)
            ? data.detail || data.error || 'Az optimalizálás sikertelen.'
            : 'Az optimalizálás sikertelen.'
        )
        return
      }
      if (loadGenRef.current !== gen) return
      const nextPlan = applyResults(
        data,
        profile,
        selectedMachine.id,
        selectedMachine.name,
        {
          overrides: nextOverrides,
          previousMaterials:
            materialIds && savedPlan
              ? savedPlan.materials.filter(
                  (m) => !materialIds.includes(m.material_id)
                )
              : undefined,
          keepSelection: Boolean(materialIds),
          csikokKihagy: kihagy,
          replacedMaterialIds: materialIds
        }
      )
      if (!nextPlan) return
      if (loadGenRef.current !== gen) return
      setCsoportokById(csoportokKeep)
      setPanelsStale(false)
      if (!dbPersistable) {
        setCleanSnapshot({
          plan: structuredClone(nextPlan),
          csoportok: structuredClone(csoportokKeep)
        })
        setSaveError(null)
        requestAnimationFrame(() => {
          requestAnimationFrame(() => fagyasValtasElsoRajz())
        })
        return
      }
      fagyasEsemenyAllit('mentes')
      await persistPlan({
        plan: nextPlan,
        csoportok: csoportokKeep,
        source: 'optimize',
        replacedMaterialIds: materialIds ?? 'all',
        expectedGen: gen
      })
      if (loadGenRef.current !== gen) return
      requestAnimationFrame(() => {
        requestAnimationFrame(() => fagyasValtasElsoRajz())
      })
    } catch (e) {
      if (ac.signal.aborted || loadGenRef.current !== gen) return
      if (e instanceof DOMException && e.name === 'AbortError') return
      setStatus('error')
      setErrorMessage('Nem sikerült elérni az optimalizálást.')
    }
  }

  async function handleCsikToggle(forrasId: string, active: boolean) {
    if (!selectedMaterialId) return
    if (materialDiffersFromAlap(selectedMaterialId)) {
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
    fagyasValtasStart()
    optimizeAbortRef.current?.abort()
    clearPlanStorage(quoteId)
    clearAllKeziSessionsForQuote(quoteId)
    setSavedPlan(null)
    setCleanSnapshot(null)
    setCsikokKihagy([])
    setMaterials([])
    setExportError(null)
    setAnyagTervById({})
    setCsoportokById({})
    setWaitingSel([])
    setHistoryById({})
    setVagasiNezet('terv')
    setDbMeta(null)
    setLatestKiadas(null)
    setKiadasInfo('loading')
    setKiadasInfoError(null)
    setKiadasListaHiba(null)
    setKiadasRows([])
    setKiadasRowsMachineId(null)
    dbVerzioRef.current = null
    lastSavedRef.current = null
    setSaveError(null)
    setPanelsStale(false)
    setMachineId(nextId)
  }

  async function applyMaterialOverride(
    materialId: string,
    next: SavosPlanMaterialOverride | null
  ) {
    if (materialDiffersFromAlap(materialId)) {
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

  function controllerLabel(gepId: string | null = machineId): string {
    const gep = machines.find((m) => m.id === gepId) ?? selectedMachine
    const k = gep?.cut_controller
    if (k === 'sigma') return 'Sigma'
    if (k === 'gabbiani') return 'Gabbiani'
    return gep?.name?.trim() || 'gép'
  }

  async function ensureKiadasRowSnapshot(
    row: CuttingPlanKiadasRow,
    gepId: string | null = machineId
  ): Promise<CuttingPlanKiadasRow | null> {
    if (
      row.snapshotLoaded !== false &&
      (row.plan?.materials?.length ?? 0) > 0
    ) {
      return row
    }
    if (!gepId) return null
    const loaded = await cuttingPlanLoadKiadasSnapshot(
      quoteId,
      gepId,
      row.kiadas
    )
    if (!loaded.ok) {
      setExportError(loaded.message)
      return null
    }
    setKiadasRows((prev) =>
      prev.map((r) => (r.kiadas === loaded.row.kiadas ? loaded.row : r))
    )
    return loaded.row
  }

  async function exportFilesFromKiadasRow(
    row: CuttingPlanKiadasRow,
    latestKiadas: number,
    materialId?: string,
    gepId: string | null = machineId
  ) {
    const full = await ensureKiadasRowSnapshot(row, gepId)
    if (!full) throw new Error('A kiadás snapshotja nem olvasható.')
    return exportMachineFilesFromKiadas({
      row: full,
      latestKiadas,
      materialId,
      sheetMaterials
    })
  }

  async function downloadZipFromKiadasRow(
    row: CuttingPlanKiadasRow,
    latestKiadas: number,
    materialId?: string,
    opts?: { fallbackReason?: string }
  ) {
    const { files, warnings, zipBase } = await exportFilesFromKiadasRow(
      row,
      latestKiadas,
      materialId
    )
    const zipName = `${zipBase ?? 'gepfajl'}.zip`
    await downloadExportFilesAsZip(files, zipName)
    if (opts?.fallbackReason) {
      const msg = formatZipFallback({
        reason: opts.fallbackReason,
        zipName
      })
      setExportError(msg)
      toast.message(msg)
    } else if (warnings.length) {
      setExportError(warnings.slice(0, 3).join(' · '))
    }
  }

  /**
   * Gépre írás, ha van mappa + engedély; különben ZIP tartalék.
   * Csak legutolsó kiadás.
   */
  function mappaEngedelyElore(gepId: string | null | undefined) {
    mappaEngedelyRef.current = null
    if (!gepId || !canUseDirectoryPicker()) return
    const gep = machines.find((m) => m.id === gepId)
    if (gep && !canExportMachineFiles(gep)) return
    fagyasEsemenyAllit('mappa')
    const cached = mappaCacheRef.current.get(gepId)
    mappaEngedelyRef.current = cached
      ? mappaEngedelySorban(cached)
      : loadMachineFolders(gepId)
          .then((row) => {
            if (!row) return false
            mappaCacheRef.current.set(gepId, row)
            return mappaEngedelySorban(row)
          })
          .catch(() => false)
  }

  function kerdezDirtyMasGep(szoveg: string): Promise<boolean> {
    setDirtyMasGepSzoveg(szoveg)
    setDirtyMasGepOpen(true)
    return new Promise((resolve) => {
      dirtyMasGepResolve.current = resolve
    })
  }

  function zarDirtyMasGep(ok: boolean) {
    setDirtyMasGepOpen(false)
    const resolve = dirtyMasGepResolve.current
    dirtyMasGepResolve.current = null
    resolve?.(ok)
  }

  async function sendOrZipFromKiadasRow(
    row: CuttingPlanKiadasRow,
    latestKiadas: number,
    materialId?: string,
    gepId: string | null = machineId
  ): Promise<'sent' | 'zip'> {
    if (row.kiadas < latestKiadas) {
      throw new Error('ÉRVÉNYTELEN, van újabb kiadás — küldés tilos.')
    }
    const { files, warnings, zipBase } = await exportFilesFromKiadasRow(
      row,
      latestKiadas,
      materialId,
      gepId
    )
    gyartasbaPerfMark('t4_export')
    const zipName = `${zipBase ?? 'gepfajl'}.zip`

    if (!gepId || !canUseDirectoryPicker()) {
      await downloadExportFilesAsZip(files, zipName)
      const reason = !canUseDirectoryPicker()
        ? 'böngésző nem támogatja'
        : 'nincs gép'
      const msg = formatZipFallback({ reason, zipName })
      setExportError(msg)
      toast.message(msg)
      return 'zip'
    }

    const stored = await loadMachineFolders(gepId)
    if (!stored) {
      await downloadExportFilesAsZip(files, zipName)
      const msg = formatZipFallback({
        reason: 'nincs beállított mappa',
        zipName
      })
      setExportError(msg)
      toast.message(msg)
      return 'zip'
    }

    if (mappaEngedelyRef.current) {
      await mappaEngedelyRef.current.catch(() => false)
      mappaEngedelyRef.current = null
    }
    const progOk = await ensureDirPermission(stored.program)
    const listOk = await ensureDirPermission(stored.list)
    if (!progOk || !listOk) {
      await downloadExportFilesAsZip(files, zipName)
      const msg = formatZipFallback({
        reason:
          'mappa engedélye kell — gyártógépeknél Engedélyezés (nem kell újra választani)',
        zipName
      })
      setExportError(msg)
      toast.message(msg)
      // Handle megvan; csak a gesture-es engedély hiányzik.
      setMachineFoldersReady(true)
      return 'zip'
    }

    fagyasEsemenyAllit('mappa')
    try {
      const result = await writeExportFilesToDirs(files, {
        program: directoryHandleToAdapter(stored.program),
        list: directoryHandleToAdapter(stored.list)
      })
      const ok = formatSendSuccess({
        machineLabel: controllerLabel(gepId),
        programCount: result.programCount
      })
      toast.success(ok)
      if (latestKiadas > 1) {
        toast.message('Az előző kiadás fájljai a gépen maradtak.')
      }
      if (warnings.length) setExportError(warnings.slice(0, 3).join(' · '))
      else setExportError(null)
      setMachineFoldersReady(true)
      gyartasbaPerfMark('t5_folder')
      const marked = await cuttingPlanMarkSent({
        quoteId,
        machineId: gepId,
        kiadas: row.kiadas,
        files: exportFilesToSentEntries(files)
      })
      if (!marked.ok) {
        console.warn('markGepreKuldve', marked.message)
      }
      return 'sent'
    } catch (e) {
      const detail =
        e instanceof Error ? e.message : 'A gépre írás sikertelen.'
      // Eltérő fájl / verify hiba: ne ZIP csendben — látható hiba + ZIP tartalék
      try {
        await downloadExportFilesAsZip(files, zipName)
        const msg = formatZipFallback({ reason: detail, zipName })
        setExportError(msg)
        toast.error(msg)
      } catch {
        setExportError(detail)
        toast.error(detail)
      }
      return 'zip'
    } finally {
      fagyasEsemenyAllit('idle')
    }
  }

  async function guardGepfajlReady(opts: {
    needMaterial: boolean
  }): Promise<boolean> {
    if (!persistEnabled) {
      setExportError('Partner nézet — kiadás a cégnél.')
      return false
    }
    if (!savedPlan || !machineId || !profile) {
      setExportError('Nincs mentett terv ehhez a géphez.')
      return false
    }
    if (isManualMachine || !canExportThisMachine) {
      setExportError('Ehhez a géphez nem készül gépfájl (nincs vezérlés).')
      return false
    }
    if (dirty) {
      setExportError('Nem mentett módosítás — gépfájl tilos')
      return false
    }
    if (
      opts.needMaterial &&
      selectedMaterialId &&
      materialModosultVsClean(selectedMaterialId)
    ) {
      setExportError('Nem mentett módosítás — gépfájl tilos')
      return false
    }
    return true
  }

  async function handleSendToMachine(scope: 'material' | 'all') {
    mappaEngedelyElore(machineId)
    setExportError(null)
    setSendBusy(true)
    try {
      if (
        !(await guardGepfajlReady({ needMaterial: scope === 'material' }))
      ) {
        return
      }
      if (scope === 'material' && !selectedMaterialId) {
        setExportError('Nincs kiválasztott anyag.')
        return
      }
      const latest =
        latestKiadas?.kiadas ??
        dbMeta?.kiadas ??
        (aktualisKiadasRows.length
          ? Math.max(...aktualisKiadasRows.map((r) => r.kiadas))
          : 0)
      const row =
        aktualisKiadasRows.find((r) => r.kiadas === latest) ?? null
      if (!row || latest < 1) {
        setExportError('Nincs kiadás — előbb add ki a tervet.')
        return
      }
      await sendOrZipFromKiadasRow(
        row,
        latest,
        scope === 'material' ? selectedMaterialId ?? undefined : undefined
      )
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'A kiküldés sikertelen.'
      )
    } finally {
      setSendBusy(false)
    }
  }

  async function handleDownloadMachineFiles() {
    setExportError(null)
    if (!(await guardGepfajlReady({ needMaterial: true }))) return
    if (!selectedMaterialId) {
      setExportError('Nincs kiválasztott anyag.')
      return
    }
    const row = await ensureKiadottSnapshot()
    if (!row) return
    try {
      await downloadZipFromKiadasRow(
        row,
        dbMeta?.kiadas ?? row.kiadas,
        selectedMaterialId
      )
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'A gépfájl letöltése sikertelen.'
      )
    }
  }

  async function handleDownloadAllMachineFiles() {
    setExportError(null)
    if (!(await guardGepfajlReady({ needMaterial: false }))) return
    const row = await ensureKiadottSnapshot()
    if (!row) return
    try {
      await downloadZipFromKiadasRow(row, dbMeta?.kiadas ?? row.kiadas)
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'Az összes gépfájl letöltése sikertelen.'
      )
    }
  }

  async function handlePrintMunkalap() {
    setExportError(null)
    if (!persistEnabled) {
      setExportError('Partner nézet — munkalap kiadás a cégnél.')
      return
    }
    if (!savedPlan || !machineId) {
      setExportError('Nincs mentett terv ehhez a géphez.')
      return
    }
    if (dirty) {
      setExportError('Nem mentett módosítás — munkalap tilos')
      return
    }
    const gyartasIso = (
      savedPlan?.munkalap?.gyartasIso ??
      productionDate?.trim() ??
      ''
    ).trim()
    if (!gyartasIso) {
      const ok = window.confirm(
        'Nincs megadva a gyártás napja.\nÍgy is kinyomtatod?'
      )
      if (!ok) return
    }
    // Vonalkód az első kiadáskor jön létre (R-T) — itt még lehet üres.
    const row = await ensureKiadottSnapshot()
    if (!row) return
    try {
      const nevInput = {
        vevo: row.plan.munkalap?.vevo ?? customerName,
        productionDate: row.plan.munkalap?.gyartasIso ?? productionDate,
        orderNumber,
        quoteNumber
      }
      const fajlnev = munkalapFajlnev(nevInput)
      const logok = await nyomtatasiLogok()
      const lap = munkalapFromKiadasSnapshot(row, {
        cegLogo: logok.ceg,
        turinovaLogo: logok.turinova,
        fajlnev,
        nyomtatva: formatNyomtatva(),
        vonalkodFallback: barcode,
        vevoTelefonFallback: customerMobile,
        vevoEmailFallback: customerEmail,
        atvetel: logok.pack.companyAtvetel ?? companyAtvetel
      })
      const html = munkalapHtml(
        enrichMunkalapMegmunkalas(
          enrichMunkalapElIgeny(
            applyElolegToMunkalap(
              applyMennyisegToMunkalap(
                applySzolgaltatasToMunkalap(
                  lap.bruttoOsszesen != null || logok.pack.bruttoOsszesen == null
                    ? lap
                    : { ...lap, bruttoOsszesen: logok.pack.bruttoOsszesen },
                  logok.pack.szolgaltatasok
                ),
                logok.pack.anyagMennyiseg
              ),
              logok.eloleg
            ),
            panels,
            edgeMaterials
          ),
          panels,
          sheetMaterials
        )
      )
      fagyasEsemenyAllit('nyomtatas')
      try {
        await printHtmlDocument(html, {
          fileTitle: fajlnev,
          rendeles: gepfajlNevReszek(nevInput).rendeles
        })
      } finally {
        fagyasEsemenyAllit('idle')
      }
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'A munkalap nyomtatása sikertelen.'
      )
    }
  }

  async function handleReprintKiadas(
    row: CuttingPlanKiadasRow,
    kind: 'munkalap' | 'gepfajl'
  ) {
    setExportError(null)
    const latest = dbMeta?.kiadas ?? row.kiadas
    const ervenytelen = row.kiadas < latest
    const full = await ensureKiadasRowSnapshot(row)
    if (!full) return
    if (kind === 'gepfajl') {
      if (ervenytelen || isManualMachine) {
        setExportError(
          ervenytelen
            ? 'ÉRVÉNYTELEN, van újabb kiadás — gépfájl nem tölthető le.'
            : 'Ehhez a géphez nem készül gépfájl.'
        )
        return
      }
      try {
        // Újranyomás: ZIP (küldés csak a topbar Kiküldésből, legutolsó).
        await downloadZipFromKiadasRow(full, latest)
      } catch (e) {
        setExportError(
          e instanceof Error ? e.message : 'A gépfájl letöltése sikertelen.'
        )
      }
      return
    }
    if (
      !(full.plan.munkalap?.vonalkod || '').trim() &&
      !barcode?.trim()
    ) {
      setExportError('Nincs rendelési vonalkód — munkalap nem nyomtatható.')
      return
    }
    const reprintGyartas = (
      full.plan.munkalap?.gyartasIso ??
      productionDate?.trim() ??
      ''
    ).trim()
    if (!reprintGyartas) {
      const ok = window.confirm(
        'Nincs megadva a gyártás napja.\nÍgy is kinyomtatod?'
      )
      if (!ok) return
    }
    try {
      const nevInput = {
        vevo: full.plan.munkalap?.vevo ?? customerName,
        productionDate: full.plan.munkalap?.gyartasIso ?? productionDate,
        orderNumber,
        quoteNumber
      }
      const fajlnev = munkalapFajlnev(nevInput)
      const logok = await nyomtatasiLogok()
      const lap = munkalapFromKiadasSnapshot(full, {
        cegLogo: logok.ceg,
        turinovaLogo: logok.turinova,
        fajlnev,
        ervenytelen,
        nyomtatva: formatNyomtatva(),
        vonalkodFallback: barcode,
        vevoTelefonFallback: customerMobile,
        vevoEmailFallback: customerEmail,
        atvetel: logok.pack.companyAtvetel ?? companyAtvetel
      })
      const html = munkalapHtml(
        enrichMunkalapMegmunkalas(
          enrichMunkalapElIgeny(
            applyElolegToMunkalap(
              applyMennyisegToMunkalap(
                applySzolgaltatasToMunkalap(
                  lap.bruttoOsszesen != null || logok.pack.bruttoOsszesen == null
                    ? lap
                    : { ...lap, bruttoOsszesen: logok.pack.bruttoOsszesen },
                  logok.pack.szolgaltatasok
                ),
                logok.pack.anyagMennyiseg
              ),
              logok.eloleg
            ),
            panels,
            edgeMaterials
          ),
          panels,
          sheetMaterials
        )
      )
      fagyasEsemenyAllit('nyomtatas')
      try {
        await printHtmlDocument(html, {
          fileTitle: fajlnev,
          rendeles: gepfajlNevReszek(nevInput).rendeles
        })
      } finally {
        fagyasEsemenyAllit('idle')
      }
    } catch (e) {
      setExportError(
        e instanceof Error ? e.message : 'A munkalap nyomtatása sikertelen.'
      )
    }
  }

  const hasUnplaced = savedPlan ? planHasUnplaced(savedPlan) : false
  const motorVerzioOk = savedPlan ? planMotorVerzioOk(savedPlan) : false
  const hasTervHiba = savedPlan ? planHasTervHiba(savedPlan) : false
  const hasWaitingAnyMaterial = Object.values(anyagTervById).some(
    (t) => (t.varakozo?.length ?? 0) > 0
  )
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
  function currentAnyagTerv(materialId: string): AnyagTerv | null {
    if (!savedPlan) return null
    const mat = savedPlan.materials.find((m) => m.material_id === materialId)
    if (!mat) return null
    return anyagTervById[materialId] ?? anyagTervFromPlan(mat)
  }

  function materialDiffersFromAlap(materialId: string): boolean {
    const jelen = currentAnyagTerv(materialId)
    if (!jelen) return false
    if (jelen.varakozo.length > 0) return true
    const alapMat =
      dbMeta?.alapPlan.materials.find((m) => m.material_id === materialId) ??
      null
    const alap =
      (alapMat ? anyagTervFromPlan(alapMat) : null) ??
      alapTervById[materialId]
    if (!alap) return false
    const mat = savedPlan?.materials.find((m) => m.material_id === materialId)
    const csoportok = csoportokById[materialId] ?? []
    return (
      tervAlairas(jelen.tablak, csoportok, mat?.adat) !==
      tervAlairas(alap.tablak, [], alapMat?.adat ?? mat?.adat)
    )
  }

  function materialModosultVsClean(materialId: string): boolean {
    if (!savedPlan || !cleanSnapshot) return Boolean(savedPlan && !cleanSnapshot)
    const mat = savedPlan.materials.find((m) => m.material_id === materialId)
    const mentettMat = cleanSnapshot.plan.materials.find(
      (m) => m.material_id === materialId
    )
    if (!mat || !mentettMat) return true
    const jelen = anyagTervById[materialId] ?? anyagTervFromPlan(mat)
    const mentett = anyagTervFromPlan(mentettMat)
    return anyagModosult({
      jelenlegi: jelen,
      mentett,
      csoportokJelen: csoportokById[materialId] ?? [],
      csoportokMentett: cleanSnapshot.csoportok[materialId] ?? [],
      adatJelen: mat.adat,
      adatMentett: mentettMat.adat,
      savosJelen: mat.savos ?? null,
      savosMentett: mentettMat.savos ?? null,
      beallitasJelen: mat.beallitas,
      beallitasMentett: mentettMat.beallitas
    })
  }

  const dirty = useMemo(() => {
    if (!dbPersistable || !savedPlan || status !== 'ready') return false
    if (!cleanSnapshot) return true
    if (kihagyModosult(csikokKihagy, cleanSnapshot.plan.csikokKihagy)) {
      return true
    }
    if (
      stableStringify(overridesByMaterialId) !==
      stableStringify(cleanSnapshot.plan.overridesByMaterialId ?? {})
    ) {
      return true
    }
    for (const mat of savedPlan.materials) {
      if (materialModosultVsClean(mat.material_id)) return true
    }
    return false
    // materialModosultVsClean closes over current state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    dbPersistable,
    savedPlan,
    status,
    cleanSnapshot,
    csikokKihagy,
    overridesByMaterialId,
    anyagTervById,
    csoportokById
  ])

  /** Piszkozat: csak ha eltér a cleanSnapshottól; különben törlés. */
  useEffect(() => {
    if (!machineId || !savedPlan || !dbPersistable) return
    for (const mat of savedPlan.materials) {
      const jelen = anyagTervById[mat.material_id] ?? anyagTervFromPlan(mat)
      const csoportok = csoportokById[mat.material_id] ?? []
      if (!cleanSnapshot) {
        clearKeziSession(quoteId, mat.material_id, machineId)
        continue
      }
      const mentettMat = cleanSnapshot.plan.materials.find(
        (m) => m.material_id === mat.material_id
      )
      if (!mentettMat) continue
      const mentettTerv = anyagTervFromPlan(mentettMat)
      const mentettCsop = cleanSnapshot.csoportok[mat.material_id] ?? []
      const baseline = mentettAlairasFrom(
        mentettTerv,
        mentettCsop,
        mentettMat.adat
      )
      const modosult = anyagModosult({
        jelenlegi: jelen,
        mentett: mentettTerv,
        csoportokJelen: csoportok,
        csoportokMentett: mentettCsop,
        adatJelen: mat.adat,
        adatMentett: mentettMat.adat,
        savosJelen: mat.savos ?? null,
        savosMentett: mentettMat.savos ?? null,
        beallitasJelen: mat.beallitas,
        beallitasMentett: mentettMat.beallitas
      })
      if (modosult) {
        saveKeziSession(
          quoteId,
          mat.material_id,
          machineId,
          baseline,
          jelen,
          csoportok
        )
      } else {
        clearKeziSession(quoteId, mat.material_id, machineId)
      }
    }
  }, [
    machineId,
    savedPlan,
    dbPersistable,
    cleanSnapshot,
    anyagTervById,
    csoportokById,
    quoteId
  ])

  const selectedIsEdited = Boolean(
    selectedMaterialId && materialModosultVsClean(selectedMaterialId)
  )
  const anyKeziEdit = dirty

  const kiadasExportBlock = !persistEnabled
    ? 'Partner nézet — kiadás / gépfájl a cégnél'
    : isDraftPreview
      ? PREVIEW_STATUS_MSG
      : describeExportBlock({
          kiadas: 1, // gomb: kiadás a kattintáskor; 0 nem blokkol
          dirty,
          panelsStale,
          saveError: saveError && !dirty ? saveError : null
        })
  const canExportBase =
    dbPersistable &&
    Boolean(savedPlan) &&
    canExportThisMachine &&
    !hasUnplaced &&
    !hasTervHiba &&
    motorVerzioOk &&
    kerfMatchesProfile &&
    savedPlan?.machineId === machineId &&
    waitingCount === 0 &&
    !dirty &&
    !panelsStale &&
    !saveError
  const cimkeEdgeErrors = useMemo(
    () => listCimkeEdgeErrors(panels, edgeMaterials),
    [panels, edgeMaterials]
  )
  const materialIdsWithCimkeError = useMemo(() => {
    const set = new Set<string>()
    for (const e of cimkeEdgeErrors) set.add(e.sheetMaterialId)
    for (const m of savedPlan?.materials ?? []) {
      if (m.cimkeHiba) set.add(m.material_id)
    }
    return set
  }, [cimkeEdgeErrors, savedPlan])
  const selectedCimkeErrors = useMemo(
    () =>
      selectedMaterialId
        ? cimkeEdgeErrors.filter(
            (e) => e.sheetMaterialId === selectedMaterialId
          )
        : [],
    [cimkeEdgeErrors, selectedMaterialId]
  )
  const selectedHasCimkeError =
    Boolean(selectedMaterialId) &&
    (selectedCimkeErrors.length > 0 ||
      materialIdsWithCimkeError.has(selectedMaterialId!))
  const selectedCimkeErrorMsg =
    selectedCimkeErrors[0]?.message ??
    (selectedMaterialId
      ? savedPlan?.materials.find((m) => m.material_id === selectedMaterialId)
          ?.cimkeHiba
      : undefined)

  const canExportThisMaterial =
    canExportBase && !selectedIsEdited && !selectedHasCimkeError
  const hasExportableMaterialWithoutCimke = (
    savedPlan?.materials ?? []
  ).some(
    (m) =>
      m.terv.length > 0 && !materialIdsWithCimkeError.has(m.material_id)
  )
  const canExportMachine =
    canExportBase && !anyKeziEdit && hasExportableMaterialWithoutCimke
  // Vonalkód az első kiadáskor jön létre (R-T) — nyomtatás előtt nem kötelező.
  const munkalapTiltasOk = !persistEnabled
    ? 'Partner nézet — munkalap kiadás a cégnél'
    : isDraftPreview
      ? PREVIEW_STATUS_MSG
      : dirty
        ? 'Nem mentett módosítás — munkalap tilos'
        : panelsStale
          ? PANELS_STALE_MSG
          : waitingCount > 0 || hasWaitingAnyMaterial
            ? 'Van várakozó darab — munkalap nem nyomtatható'
            : hasUnplaced
              ? 'Van kimaradt darab — munkalap nem nyomtatható'
              : hasTervHiba
                ? 'A tervben hiba van — munkalap nem nyomtatható'
                : !savedPlan || savedPlan.machineId !== machineId
                  ? 'Nincs mentett terv ehhez a géphez'
                  : !machineId
                    ? 'Válassz gépet'
                    : 'Munkalap nyomtatása (kiadással)'
  const canPrintMunkalap =
    dbPersistable &&
    status === 'ready' &&
    Boolean(savedPlan) &&
    savedPlan?.machineId === machineId &&
    !dirty &&
    !panelsStale &&
    waitingCount === 0 &&
    !hasWaitingAnyMaterial &&
    !hasUnplaced &&
    !hasTervHiba &&
    Boolean(machineId)

  const needGepfajlForKiadas = canExportThisMachine && !isManualMachine
  const canKiadas =
    canPrintMunkalap && (!needGepfajlForKiadas || canExportMachine)
  const kiadasTitle = !persistEnabled
    ? 'Partner nézet — kiadás a cégnél'
    : !canPrintMunkalap
      ? munkalapTiltasOk
      : needGepfajlForKiadas && !canExportMachine
        ? kiadasExportBlock ??
          (savedPlan && !motorVerzioOk
            ? REGI_MOTOR_UZENET
            : savedPlan && !kerfMatchesProfile
              ? FURESZ_VALTOZOTT_UZENET
              : 'Gépfájl most nem készíthető')
        : isManualMachine || !needGepfajlForKiadas
          ? 'Kiadás: munkalap nyomtatása'
          : 'Kiadás: gépfájl letöltése + munkalap nyomtatása'

  const saveBlockReason = describeSaveBlock({
    quoteStatus,
    plan: savedPlan,
    panelsStale
  })
  const showSaveActions = dbPersistable && dirty && status === 'ready'

  const waitingTotal = useMemo(() => {
    let n = 0
    for (const t of Object.values(anyagTervById)) {
      n += t.varakozo?.length ?? 0
    }
    return n > 0 ? n : waitingCount
  }, [anyagTervById, waitingCount])

  const aktualisKiadasRows = useMemo(
    () =>
      kiadasRowsMachineId && kiadasRowsMachineId === machineId ? kiadasRows : [],
    [kiadasRows, kiadasRowsMachineId, machineId]
  )

  const latestKiadasRow = useMemo(() => {
    if (!aktualisKiadasRows.length) return null
    const latest =
      latestKiadas?.kiadas ??
      dbMeta?.kiadas ??
      Math.max(...aktualisKiadasRows.map((r) => r.kiadas))
    return (
      aktualisKiadasRows.find((r) => r.kiadas === latest) ??
      aktualisKiadasRows[0] ??
      null
    )
  }, [aktualisKiadasRows, dbMeta?.kiadas, latestKiadas?.kiadas])

  /** in_production: nincs kiadás ezen a gépen VAGY a terv eltér → Újra kiadás */
  const needsUjraKiadas = szabasUjraKiadasNeeded({
    quoteStatus,
    hasSavedPlan: Boolean(savedPlan),
    dirty,
    kiadasInfo,
    planHash: dbMeta?.tartalomHash ?? null,
    latestKiadas
  })
  const kiadasPrimaryVar = szabasKiadasPrimaryVar({
    quoteStatus,
    persistEnabled: dbPersistable,
    kiadasInfo
  })

  type TopPrimary =
    | { kind: 'save' }
    | { kind: 'reoptimize' }
    | { kind: 'gyartasba' }
    | { kind: 'ujra_kiadas' }
    | { kind: 'munkalap' }
    | { kind: 'waiting'; count: number }
    | { kind: 'none' }

  const canGyartasbaPipeline =
    quoteStatus === 'ordered' &&
    status === 'ready' &&
    Boolean(savedPlan) &&
    Boolean(machineId) &&
    !panelsStale &&
    !hasUnplaced &&
    !hasTervHiba &&
    motorVerzioOk &&
    (isManualMachine || canExportMachine || !needGepfajlForKiadas)

  const topPrimary: TopPrimary =
    panelsStale && status === 'ready'
      ? { kind: 'reoptimize' }
      : !persistEnabled || isDraftPreview
        ? { kind: 'none' }
        : showSaveActions
          ? { kind: 'save' }
          : waitingCount > 0 || hasWaitingAnyMaterial
            ? { kind: 'waiting', count: waitingTotal }
            : kiadasPrimaryVar
              ? { kind: 'munkalap' }
              : needsUjraKiadas
                ? { kind: 'ujra_kiadas' }
                : quoteStatus === 'in_production'
                  ? { kind: 'munkalap' }
                : quoteStatus === 'ordered' && savedPlan && status === 'ready'
                  ? { kind: 'gyartasba' }
                  : { kind: 'none' }

  const statusLabel = isDraftPreview
    ? PREVIEW_STATUS_MSG
    : panelsStale
      ? PANELS_STALE_MSG
      : dirty
        ? 'Nem mentett módosítás'
        : dbMeta && dbMeta.kiadas >= 1 && latestKiadasRow
          ? `Kiadva · ${formatKiadasRelative(latestKiadasRow.kiadva)}`
          : dbMeta && dbMeta.kiadas >= 1
            ? 'Kiadva'
            : savedPlan
              ? 'Mentve'
              : '—'

  const machineOptions = useMemo(
    () =>
      cutMachines.map((m) => ({
        value: m.id,
        label: m.name,
        hint:
          m.machine_type === 'manual' ||
          (m.cut_controller !== 'sigma' && m.cut_controller !== 'gabbiani')
            ? 'kézi'
            : undefined
      })),
    [cutMachines]
  )

  const kiadasRowsSorted = useMemo(
    () => [...aktualisKiadasRows].sort((a, b) => b.kiadas - a.kiadas),
    [aktualisKiadasRows]
  )

  const assignMachines = useMemo(
    () => cutMachines.map((m) => ({ id: m.id, name: m.name })),
    [cutMachines]
  )
  const assignExisting = useMemo(
    () => ({
      // Csak a quote tényleges gyártógépe — NE a topbar machineId
      // (az isEdit-et true-ra állítaná, és kihagyná a Turinova pipeline-t).
      productionMachineId: productionMachineId ?? null,
      productionDate: productionDate ?? null,
      barcode: barcode ?? null
    }),
    [productionMachineId, productionDate, barcode]
  )

  async function applyKiadasLista(
    listPromise: ReturnType<typeof cuttingPlanListKiadas> | null,
    gen: number,
    gepId: string,
    cancelled: boolean
  ) {
    if (!listPromise) return
    const r = await listPromise
    if (
      !szabasKiadasValaszErvenyes({
        cancelled,
        requestGen: gen,
        currentGen: loadGenRef.current,
        requestMachineId: gepId,
        currentMachineId: machineIdRef.current
      })
    ) {
      return
    }
    if (!r.ok) {
      setKiadasListaHiba(r.message)
      return
    }
    setKiadasListaHiba(null)
    setKiadasRows(r.rows)
    setKiadasRowsMachineId(gepId)
    const utolso = r.rows[0]
    if (utolso) {
      setLatestKiadas({
        kiadas: utolso.kiadas,
        tartalomHash: utolso.tartalom_hash
      })
      setDbMeta((prev) =>
        prev ? { ...prev, kiadas: utolso.kiadas } : prev
      )
    }
  }

  async function refreshKiadasList() {
    if (!machineId || !persistEnabled) return
    const gen = loadGenRef.current
    const gepId = machineId
    const r = await cuttingPlanListKiadas(quoteId, gepId)
    if (
      !szabasKiadasValaszErvenyes({
        cancelled: false,
        requestGen: gen,
        currentGen: loadGenRef.current,
        requestMachineId: gepId,
        currentMachineId: machineIdRef.current
      })
    ) {
      return
    }
    if (r.ok) {
      setKiadasListaHiba(null)
      setKiadasRows(r.rows)
      setKiadasRowsMachineId(gepId)
      const utolso = r.rows[0]
      if (utolso) {
        setLatestKiadas({
          kiadas: utolso.kiadas,
          tartalomHash: utolso.tartalom_hash
        })
      }
      setDbMeta((prev) =>
        prev
          ? { ...prev, kiadas: utolso?.kiadas ?? r.latestKiadas }
          : prev
      )
    } else {
      setKiadasListaHiba(r.message)
    }
  }

  async function nyomtatasiLogok(): Promise<{
    ceg: string | null
    turinova: string | null
    pack: SzabasMunkalapAdatok
    eloleg: number
  }> {
    const pack = await ensurePrintPack()
    const eloleg = await fetchSzabasElolegFrissen(quoteId)
    const [ceg, turinova] = await Promise.all([
      kicsinyitPrintLogo(
        pack.companyLogoDataUrl ?? companyLogoDataUrl,
        MUNKALAP_FEJLEC_LOGO_PX
      ),
      kicsinyitPrintLogo(
        pack.turinovaLogoDataUrl ?? turinovaLogoDataUrl,
        MUNKALAP_LABLEC_LOGO_PX
      )
    ])
    return { ceg, turinova, pack, eloleg }
  }

  useEffect(() => {
    if (!persistEnabled) return
    const start = () => {
      void ensurePrintPack().catch(() => {
        /* A Munkalap kattintás újra megpróbálja. */
      })
    }
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(start)
      return () => cancelIdleCallback(id)
    }
    const t = window.setTimeout(start, 1)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persistEnabled, quoteId])

  async function printKiadasMunkalap(
    row: CuttingPlanKiadasRow,
    vonalkodFallback?: string | null,
    gepId: string | null = machineId
  ) {
    const full = await ensureKiadasRowSnapshot(row, gepId)
    if (!full) throw new Error('A kiadás snapshotja nem olvasható.')
    const nevInput = {
      vevo: full.plan.munkalap?.vevo ?? customerName,
      productionDate: full.plan.munkalap?.gyartasIso ?? productionDate,
      orderNumber,
      quoteNumber
    }
    const fajlnev = munkalapFajlnev(nevInput)
    const logok = await nyomtatasiLogok()
    const lap = munkalapFromKiadasSnapshot(full, {
      cegLogo: logok.ceg,
      turinovaLogo: logok.turinova,
      fajlnev,
      nyomtatva: formatNyomtatva(),
      vonalkodFallback: vonalkodFallback ?? barcode,
      vevoTelefonFallback: customerMobile,
      vevoEmailFallback: customerEmail,
      atvetel: logok.pack.companyAtvetel ?? companyAtvetel
    })
    const html = munkalapHtml(
      enrichMunkalapMegmunkalas(
        enrichMunkalapElIgeny(
          applyElolegToMunkalap(
            applyMennyisegToMunkalap(
              applySzolgaltatasToMunkalap(
                lap.bruttoOsszesen != null || logok.pack.bruttoOsszesen == null
                  ? lap
                  : { ...lap, bruttoOsszesen: logok.pack.bruttoOsszesen },
                logok.pack.szolgaltatasok
              ),
              logok.pack.anyagMennyiseg
            ),
            logok.eloleg
          ),
          panels,
          edgeMaterials
        ),
        panels,
        sheetMaterials
      )
    )
    fagyasEsemenyAllit('nyomtatas')
    try {
      await printHtmlDocument(html, {
        fileTitle: fajlnev,
        rendeles: gepfajlNevReszek(nevInput).rendeles
      })
    } finally {
      fagyasEsemenyAllit('idle')
    }
  }

  /** Turinova Gyártásba adás: Mentés → atomi kiadás+assign → mappa → munkalap. */
  async function runTurinovaGyartasbaPipeline(input: {
    productionMachineId: string
    productionDate: string
    suggestionSnapshot: import('@/lib/quotes/production-actions').SuggestionSnapshot | null
  }): Promise<
    { ok: true } | { ok: false; message: string; cancelled?: boolean }
  > {
    fagyasEsemenyAllit('gyartasba')
    gyartasbaPerfStart('gyartasba')
    mappaEngedelyElore(input.productionMachineId)
    const kiadottGepId = input.productionMachineId
    const masikGep = Boolean(machineId && kiadottGepId !== machineId)
    try {
      let expectedVerzio: number | null = null
      if (!masikGep) {
        if (!savedPlan) {
          return { ok: false, message: 'Nincs mentett terv ehhez a géphez.' }
        }
        if (dirty) {
          const saved = await persistPlan({
            plan: savedPlan,
            csoportok: csoportokById,
            source: 'manual'
          })
          if (!saved) {
            return {
              ok: false,
              message: 'Mentés sikertelen — gyártásba adás megszakítva.'
            }
          }
        }
        expectedVerzio = dbVerzioRef.current
        if (expectedVerzio == null) {
          return { ok: false, message: 'Nincs mentett terv verzió.' }
        }
      } else {
        if (dirty) {
          const kepernyoGep =
            selectedMachine?.name?.trim() || 'képernyő gépe'
          const dialogGep =
            machines.find((m) => m.id === kiadottGepId)?.name?.trim() ||
            'választott gép'
          const tovabb = await kerdezDirtyMasGep(
            `A(z) ${kepernyoGep} terven nem mentett módosítás van — ez nem kerül a(z) ${dialogGep} kiadásába.`
          )
          if (!tovabb) {
            return { ok: false, message: '', cancelled: true }
          }
        }
        const loaded = await cuttingPlanLoad(quoteId, kiadottGepId)
        if (!loaded.ok) {
          return {
            ok: false,
            message:
              loaded.code === 'not_found'
                ? 'Nincs mentett terv ehhez a géphez.'
                : loaded.message
          }
        }
        expectedVerzio = loaded.verzio
      }
      if (expectedVerzio == null) {
        return { ok: false, message: 'Nincs mentett terv verzió.' }
      }
      gyartasbaPerfMark('t1_save')
      setKiadasBusy(true)
      try {
        const r = await cuttingPlanGyartasba({
          quoteId,
          machineId: kiadottGepId,
          productionDate: input.productionDate,
          expectedVerzio,
          suggestionSnapshot: input.suggestionSnapshot
        })
        gyartasbaPerfMark('t2_db')
        if (!r.ok) {
          return { ok: false, message: r.message }
        }
        if (!masikGep) {
          dbVerzioRef.current = r.verzio
          setDbMeta((prev) =>
            prev
              ? { ...prev, kiadas: r.kiadas, verzio: r.verzio }
              : {
                  verzio: r.verzio,
                  kiadas: r.kiadas,
                  panelsFingerprint: '',
                  tartalomHash: '',
                  alapPlan: savedPlan!
                }
          )
          setLatestKiadas({
            kiadas: r.kiadas,
            tartalomHash: r.row.tartalom_hash
          })
          setKiadasInfo('ready')
          setKiadasRowsMachineId(kiadottGepId)
          setKiadasRows((prev) => [
            r.row,
            ...prev.filter((row) => row.kiadas !== r.kiadas)
          ])
        }
        gyartasbaPerfMark('t3_list')

        const kiadottGep = machines.find((m) => m.id === kiadottGepId) ?? null
        if (kiadottGep && canExportMachineFiles(kiadottGep)) {
          const send = await sendOrZipFromKiadasRow(
            r.row,
            r.kiadas,
            undefined,
            kiadottGepId
          )
          if (send === 'zip') {
            toast.message('Nincs gépre küldve — ZIP letöltve / mappa hiányzik.')
          }
        } else {
          gyartasbaPerfMark('t4_export')
          gyartasbaPerfMark('t5_folder')
        }
        gyartasbaPerfMark('t5_folder')

        try {
          await printKiadasMunkalap(r.row, r.barcode, kiadottGepId)
        } catch (e) {
          toast.message(
            e instanceof Error
              ? `Munkalap: ${e.message}`
              : 'A munkalap nyomtatása sikertelen — később a Munkalap gombbal.'
          )
        }
        gyartasbaPerfMark('t6_print')
        gyartasbaPerfMark('t7_toast')
        if (masikGep && dirty && machineId && savedPlan) {
          keptDirtyRef.current = {
            machineId,
            plan: {
              ...savedPlan,
              csikokKihagy,
              overridesByMaterialId
            },
            csoportok: csoportokById
          }
        }
        if (masikGep) setMachineId(kiadottGepId)
        return { ok: true }
      } finally {
        setKiadasBusy(false)
      }
    } finally {
      gyartasbaPerfFinish()
      fagyasEsemenyAllit('idle')
    }
  }

  /** Régi gép pontos fájlnevei — best-effort FSA törlés vagy tartós figyelmeztetés. */
  async function cleanupOldMachineFiles(oldMachineId: string) {
    const sent = await loadGepreKuldveSentFilesAction({
      quoteId,
      machineId: oldMachineId
    })
    if (!sent.ok) return

    const names = sent.files.map((f) => f.name)
    let failed = [...names]

    if (canUseDirectoryPicker()) {
      const stored = await loadMachineFolders(oldMachineId)
      if (stored) {
        const progOk = await ensureDirPermission(stored.program)
        const listOk = await ensureDirPermission(stored.list)
        if (progOk && listOk) {
          const result = await removeExportFilesFromDirs(sent.files, {
            program: directoryHandleToAdapter(stored.program),
            list: directoryHandleToAdapter(stored.list)
          })
          failed = result.failed
          if (!failed.length) {
            toast.message(`${sent.machineName}: régi fájlok törölve.`)
            return
          }
        }
      }
    }

    const warnFiles = failed.length ? failed : names
    const setR = await setGepreTorlesPendingAction({
      quoteId,
      machineId: oldMachineId,
      machineName: sent.machineName,
      files: warnFiles
    })
    if (setR.ok) {
      setTorlesPending({
        planMachineId: oldMachineId,
        machineName: sent.machineName,
        files: warnFiles,
        at: new Date().toISOString()
      })
    }
    toast.message(
      'A régi gép fájljait nem sikerült törölni — lásd a figyelmeztetést.'
    )
  }

  async function confirmUjraKiadas() {
    if (!savedPlan || !machineId) return
    mappaEngedelyElore(machineId)
    const dateForRpc =
      pendingUjraDate?.trim() || productionDate?.trim() || ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateForRpc)) {
      setExportError(
        'Nincs gyártás dátum — állítsd be a Módosítás dialógusban.'
      )
      toast.error('Nincs gyártás dátum.')
      return
    }
    setKiadasBusy(true)
    setExportError(null)
    const previousMachineId = productionMachineId
    const rendelesGepId = productionMachineId
    fagyasEsemenyAllit('gyartasba')
    gyartasbaPerfStart('ujra_kiadas')
    try {
      if (dirty) {
        const saved = await persistPlan({
          plan: savedPlan,
          csoportok: csoportokById,
          source: 'manual'
        })
        if (!saved) return
      }
      gyartasbaPerfMark('t1_save')
      const expectedVerzio = dbVerzioRef.current
      if (expectedVerzio == null) {
        setExportError('Nincs mentett terv verzió.')
        return
      }
      const r = await cuttingPlanGyartasba({
        quoteId,
        machineId,
        expectedVerzio,
        productionDate: dateForRpc
      })
      gyartasbaPerfMark('t2_db')
      if (!r.ok) {
        setExportError(r.message)
        toast.error(r.message)
        return
      }
      setUjraKiadasOpen(false)
      setPendingUjraDate(null)
      dbVerzioRef.current = r.verzio
      setDbMeta((prev) =>
        prev ? { ...prev, kiadas: r.kiadas, verzio: r.verzio } : prev
      )
      setLatestKiadas({
        kiadas: r.kiadas,
        tartalomHash: r.row.tartalom_hash
      })
      setKiadasInfo('ready')
      setKiadasRowsMachineId(machineId)
      setKiadasRows((prev) => [
        r.row,
        ...prev.filter((row) => row.kiadas !== r.kiadas)
      ])
      gyartasbaPerfMark('t3_list')
      const kihagyMappa = szabasUjrakiadasKihagyMappa({
        uj: r.uj,
        rendelesGepId,
        kivalasztottGepId: machineId
      })
      if (kihagyMappa) {
        toast.message(
          'A terv megegyezik a kiadással — a gépfájl nem íródott felül.'
        )
        gyartasbaPerfMark('t4_export')
        gyartasbaPerfMark('t5_folder')
      } else if (!isManualMachine && canExportThisMachine) {
        const send = await sendOrZipFromKiadasRow(r.row, r.kiadas)
        if (send === 'zip') {
          toast.message('Nincs gépre küldve — ZIP / mappa hiányzik.')
        }
      } else {
        gyartasbaPerfMark('t4_export')
        gyartasbaPerfMark('t5_folder')
      }
      gyartasbaPerfMark('t5_folder')
      try {
        await printKiadasMunkalap(r.row, r.barcode)
      } catch {
        toast.message('Munkalap később nyomtatható.')
      }
      gyartasbaPerfMark('t6_print')
      if (
        previousMachineId &&
        previousMachineId !== machineId
      ) {
        await cleanupOldMachineFiles(previousMachineId)
      }
      gyartasbaPerfMark('t7_toast')
      fagyasEsemenyAllit('frissites')
      router.refresh()
    } finally {
      gyartasbaPerfFinish()
      setKiadasBusy(false)
      fagyasEsemenyAllit('idle')
    }
  }

  // Detail / lista → ?gyartasba=1
  useEffect(() => {
    if (!persistEnabled || isDraftPreview) return
    if (searchParams.get('gyartasba') !== '1') return
    if (quoteStatus !== 'ordered') return
    if (status !== 'ready' || !savedPlan) return
    setAssignOpen(true)
    const url = new URL(window.location.href)
    url.searchParams.delete('gyartasba')
    router.replace(url.pathname + url.search, { scroll: false })
  }, [
    searchParams,
    persistEnabled,
    isDraftPreview,
    quoteStatus,
    status,
    savedPlan,
    router
  ])

  // L1c javaslat: page-ready után, a dialógus nyitása előtt.
  useEffect(() => {
    if (!persistEnabled || isDraftPreview) return
    if (quoteStatus !== 'ordered') return
    if (status !== 'ready' || !savedPlan) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      void cuttingPlanSuggest(quoteId).then((r) => {
        if (!cancelled) setSuggestPrefetch(r)
      })
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    persistEnabled,
    isDraftPreview,
    quoteStatus,
    status,
    savedPlan,
    quoteId
  ])

  // Módosítás gépcsere → ?gep=&ujrakiadas=1[&datum=]
  useEffect(() => {
    if (!persistEnabled || isDraftPreview) return
    if (searchParams.get('ujrakiadas') !== '1') return
    const gep = searchParams.get('gep')
    const datum = searchParams.get('datum')
    if (gep && cutMachines.some((m) => m.id === gep)) {
      setMachineReady(true)
      pendingUjraMachineRef.current = gep
      setMachineId(gep)
    } else {
      pendingUjraMachineRef.current = machineId
    }
    if (datum && /^\d{4}-\d{2}-\d{2}$/.test(datum)) {
      setPendingUjraDate(datum)
    }
    setPendingOpenUjra(true)
    const url = new URL(window.location.href)
    url.searchParams.delete('ujrakiadas')
    url.searchParams.delete('gep')
    url.searchParams.delete('datum')
    router.replace(url.pathname + url.search, { scroll: false })
  }, [
    searchParams,
    persistEnabled,
    isDraftPreview,
    cutMachines,
    machineId,
    router
  ])

  useEffect(() => {
    if (!pendingOpenUjra) return
    const target = pendingUjraMachineRef.current
    if (target && machineId !== target) return
    if (status === 'loading') return
    if (status === 'empty' || status === 'error' || !savedPlan) {
      setPendingOpenUjra(false)
      pendingUjraMachineRef.current = null
      toast.message(
        'Gép átállítva — mentsd a tervet, majd Újra kiadás.'
      )
      return
    }
    if (status !== 'ready') return
    setPendingOpenUjra(false)
    pendingUjraMachineRef.current = null
    setUjraKiadasOpen(true)
  }, [pendingOpenUjra, machineId, savedPlan, status])

  useEffect(() => {
    setTorlesPending(gepreTorlesPending ?? null)
  }, [gepreTorlesPending])

  async function ensureKiadottSnapshot(): Promise<CuttingPlanKiadasRow | null> {
    if (!persistEnabled || !machineId || !savedPlan) return null
    if (dirty) {
      setExportError('Nem mentett módosítás — előbb mentsd.')
      return null
    }
    if (panelsStale) {
      setExportError(PANELS_STALE_MSG)
      return null
    }
    if (dbVerzioRef.current == null) {
      setExportError('Nincs mentett terv — előbb mentsd.')
      return null
    }
    if (
      productionMachineId &&
      machineId &&
      productionMachineId !== machineId
    ) {
      const planGep =
        selectedMachine?.name?.trim() || savedPlan.machineName || 'ez a gép'
      const rendGep = productionMachineName?.trim() || 'a rendelés gépe'
      const ok = window.confirm(
        `A rendelés a ${rendGep} gépen van, ez a terv a ${planGep} gépre készült.\nBiztosan kiadod?`
      )
      if (!ok) return null
    }
    const r = await kiadSzabastervAction({
      quoteId,
      machineId,
      expectedVerzio: dbVerzioRef.current
    })
    if (!r.ok) {
      setExportError(r.message)
      if (r.code === 'conflict') setSaveError(CONFLICT_MSG)
      return null
    }
    dbVerzioRef.current = r.verzio
    setDbMeta((prev) =>
      prev
        ? { ...prev, kiadas: r.latestKiadas, verzio: r.verzio }
        : {
            verzio: r.verzio,
            kiadas: r.latestKiadas,
            panelsFingerprint: '',
            tartalomHash: '',
            alapPlan: savedPlan
          }
    )
    if (r.uj && r.kiadas >= 2) {
      toast.message('Új kiadás készült. A korábbi munkalapot dobd el.')
    }
    await refreshKiadasList()
    return r.row
  }
  const sporoltMax =
    savedPlan?.materials.reduce(
      (n, m) => Math.max(n, m.szelezesselSporolt ?? 0),
      0
    ) ?? 0
  const trimReduced =
    (savedPlan?.materials.some((m) => m.szelezesCsokkentve) ?? false) &&
    sporoltMax <= 0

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

    // Session / dirty: useEffect a cleanSnapshothoz képest számol
    setSaveError(null)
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
    if (!selectedMaterialId || !savedPlan) return
    const alapMat =
      dbMeta?.alapPlan.materials.find(
        (m) => m.material_id === selectedMaterialId
      ) ??
      null
    const alap =
      (alapMat ? anyagTervFromPlan(alapMat) : null) ??
      alapTervById[selectedMaterialId]
    if (!alap) return
    // alap_plan anyaga a tervbe — dirty, menteni kell
    if (alapMat) {
      setSavedPlan({
        ...savedPlan,
        materials: savedPlan.materials.map((m) =>
          m.material_id === selectedMaterialId
            ? {
                ...alapMat,
                gepfajl: m.gepfajl,
                result: alapMat.result
              }
            : m
        )
      })
      setMaterials((prev) =>
        prev.map((r) =>
          r.material_id === selectedMaterialId ? alapMat.result : r
        )
      )
    }
    applyAnyagTerv(selectedMaterialId, structuredClone(alap), [])
    setWaitingSel([])
  }

  async function handleSaveClick() {
    if (!savedPlan || !machineId) return
    const block = describeSaveBlock({
      quoteStatus,
      plan: savedPlan,
      panelsStale
    })
    if (block) {
      setSaveError(block)
      return
    }
    await persistPlan({
      plan: savedPlan,
      csoportok: csoportokById,
      source: 'manual'
    })
  }

  function handleDiscardClick() {
    const last = lastSavedRef.current
    if (!last) {
      // Csak localStorage piszkozat — újraopti
      clearPlanStorage(quoteId)
      clearAllKeziSessionsForQuote(quoteId)
      setCleanSnapshot(null)
      setSaveError(null)
      void runOptimizeAndMaybeSave()
      return
    }
    showPlanOnCanvas(structuredClone(last.plan), {
      dirty: false,
      csoportok: structuredClone(last.csoportok),
      alapPlan: last.meta.alapPlan,
      hydrateKezi: false
    })
    setDbMeta(last.meta)
    dbVerzioRef.current = last.meta.verzio
    setSaveError(null)
    keptDirtyRef.current = null
    clearAllKeziSessionsForQuote(quoteId)
  }

  async function handleRetryAutoSave() {
    if (!savedPlan) return
    await persistPlan({
      plan: savedPlan,
      csoportok: csoportokById,
      source: 'manual',
      replacedMaterialIds: 'all'
    })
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

  function rotatePieceInPlace(pieceId: string) {
    if (!selectedMaterialId || !selectedPlanMaterial) return
    if (!selectedPlanMaterial.beallitas.forgathato) {
      setEditNotice('Szálirányos anyag, nem forgatható')
      return
    }
    if (findCsoport(selectedMaterialId, pieceId)) {
      setEditNotice('Csoporttagot előbb bontsd szét')
      return
    }
    const anyag =
      anyagTervById[selectedMaterialId] ??
      anyagTervFromPlan(selectedPlanMaterial)
    const out = forditHelyben(
      anyag,
      pieceId,
      selectedPlanMaterial.beallitas,
      selectedPlanMaterial.hatarok
    )
    if (typeof out === 'string') {
      setEditNotice(out)
      return
    }
    setSelectedPieceId(pieceId)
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
      const rajz = elhelyezCached(tabla, beallitas)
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
    /** Gép allas=fekvo: csak fekvő új tábla (allo=false). */
    applyAnyagTerv(selectedMaterialId, ujTabla(selectedAnyagTerv, false))
    setExportError(null)
    setEditNotice(null)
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
    const rajz = elhelyezCached(selectedTabla, selectedBeallitas)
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
    selectedMaterialId &&
      (alapTervById[selectedMaterialId] ||
        dbMeta?.alapPlan.materials.some(
          (m) => m.material_id === selectedMaterialId
        ))
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (dragRef.current?.active) return
      const t = document.activeElement?.tagName?.toLowerCase() ?? ''
      if (t === 'input' || t === 'textarea' || t === 'select') return
      const meta = e.metaKey || e.ctrlKey
      if (meta && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redoEdit()
        else undoEdit()
        return
      }
      if (e.key === 'r' || e.key === 'R') {
        if (!selectedPieceId || !selectedBeallitas?.forgathato) return
        e.preventDefault()
        rotatePieceInPlace(selectedPieceId)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (!selectedMaterialId || !selectedPieceId || !selectedPlanMaterial)
          return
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
    selectedBeallitas,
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

  const selectedGyartasiSorok = useMemo(() => {
    if (!effectiveCsikok || materialPanels.length === 0) return null
    return buildGyartasiSorok(materialPanels, edgeMaterials, effectiveCsikok)
  }, [materialPanels, edgeMaterials, effectiveCsikok])

  /** Tételszám = munkalap `tetelek()` — kiadás snapshot adat, hiányzó id gyártási sorból. */
  const boardTetelById = useMemo(() => {
    if (
      !selectedPlanMaterial ||
      !selectedAnyagTerv?.tablak.length ||
      !selectedBeallitas
    ) {
      return undefined
    }
    const adat: Record<string, LapDarab> = {
      ...(selectedPlanMaterial.adat ?? {})
    }
    const gyartasi = selectedGyartasiSorok
    const ensure = (id: string) => {
      if (adat[id]) return
      if (gyartasi) {
        try {
          const sor = resolveGyartasiSor(id, gyartasi)
          adat[id] = {
            hossz: sor.hossz,
            szel: sor.szel,
            megjegyzes: sor.megjegyzes || undefined,
            el1: sor.el1,
            el2: sor.el2
          }
          return
        } catch {
          /* fallback */
        }
      }
      try {
        const panel = resolveOrderPanel(id, panels)
        adat[id] = { hossz: panel.grainMm, szel: panel.crossMm }
      } catch {
        /* tetelek eldobja */
      }
    }
    for (const t of selectedAnyagTerv.tablak) {
      for (const s of t.savok) {
        for (const z of s.szeletek) {
          for (const d of z.darabok) ensure(d.id)
        }
      }
    }
    try {
      const lap: LapAnyag = {
        nev: selectedPlanMaterial.material_name,
        vastagsag: selectedPlanMaterial.vastagsagMm ?? 18,
        terv: selectedAnyagTerv.tablak,
        beallitas: selectedBeallitas,
        adat
      }
      return tetelTooltipById(lap)
    } catch {
      return undefined
    }
  }, [
    selectedPlanMaterial,
    selectedAnyagTerv,
    selectedBeallitas,
    selectedGyartasiSorok,
    panels
  ])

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

  const cimkeErrorByPlacementId = useMemo(() => {
    if (!selectedCimkeErrors.length) return undefined as
      | Record<string, string>
      | undefined
    const byPanel = new Map(
      selectedCimkeErrors.map((e) => [e.panelId, e.message] as const)
    )
    const out: Record<string, string> = {}
    for (const p of boardPlacements) {
      try {
        const panel = resolveOrderPanel(p.id, panels)
        const msg = byPanel.get(panel.id)
        if (msg) out[p.id] = msg
      } catch {
        /* ignore */
      }
    }
    return Object.keys(out).length ? out : undefined
  }, [selectedCimkeErrors, boardPlacements, panels])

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
    const cutM = anyagVagasHosszM(selectedAnyagTerv.tablak, selectedBeallitas)
    const boards = selectedAnyagTerv.tablak.length
    let deltaBoards: number | null = null
    let deltaCutM: number | null = null
    const alap =
      selectedMaterialId != null
        ? alapTervById[selectedMaterialId]
        : undefined
    if (alap && waitingCount === 0) {
      const alapCut = anyagVagasHosszM(alap.tablak, selectedBeallitas)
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
    const cutParts: number[] = []
    for (const mat of savedPlan.materials) {
      if (mat.terv?.length && mat.beallitas) {
        boards += mat.terv.length
        cutParts.push(anyagVagasHosszM(mat.terv, mat.beallitas))
      } else {
        boards += mat.result.metrics.boards_used
        cutParts.push(mat.result.metrics.total_cut_length_mm / 1000)
      }
    }
    const cutM = vagasHosszOsszegM(cutParts)
    return {
      boards,
      cutM,
      anyagok: savedPlan.materials.length
    }
  }, [savedPlan])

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

  const boardCaption =
    !centerMessage && selectedBoardId != null && selectedTabla
      ? `${selectedBoardId}. tábla · ${selectedTabla.allo ? 'ÁLLÓ' : 'FEKVŐ'} · ${Math.round(boardW)} × ${Math.round(boardH)}`
      : null

  const showEredeti = Boolean(
    selectedMaterialId &&
      canRestoreOriginal &&
      materialDiffersFromAlap(selectedMaterialId)
  )

  const kiadasStrip =
    dbPersistable && kiadasRowsSorted.length > 0 ? (
      <div className="flex flex-col gap-1" aria-label="Kiadások">
        {(kiadasExpanded
          ? kiadasRowsSorted
          : kiadasRowsSorted.slice(0, 3)
        ).map((row) => {
          const latest = dbMeta?.kiadas ?? row.kiadas
          const stale = row.kiadas < latest
          return (
            <div
              key={row.id}
              className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-hint"
            >
              <span
                className={cn(
                  'min-w-0 truncate tabular-nums',
                  stale ? 'text-danger-ink' : 'text-ink-secondary'
                )}
                title={new Date(row.kiadva).toLocaleString('hu-HU')}
              >
                {row.kiadas}. kiadás · {formatKiadasRelative(row.kiadva)}
                {' · '}
                {stale ? 'érvénytelen' : 'érvényes'}
              </span>
              <div className="ml-auto flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2"
                  onClick={() => void handleReprintKiadas(row, 'munkalap')}
                >
                  Munkalap
                </Button>
                {!isManualMachine ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2"
                    disabled={stale}
                    title={
                      stale
                        ? 'Érvénytelen — van újabb kiadás'
                        : 'Gépfájl ebből a kiadásból'
                    }
                    onClick={() => void handleReprintKiadas(row, 'gepfajl')}
                  >
                    Gépfájl
                  </Button>
                ) : null}
              </div>
            </div>
          )
        })}
        {kiadasRowsSorted.length > 3 ? (
          <button
            type="button"
            className="self-start text-hint text-ink-muted underline-offset-2 hover:text-ink hover:underline"
            onClick={() => setKiadasExpanded((o) => !o)}
          >
            {kiadasExpanded
              ? 'Kevesebb'
              : `Összes kiadás (${kiadasRowsSorted.length})`}
          </button>
        ) : null}
      </div>
    ) : null

  return (
    <div
      className={cn(
        'grid h-dvh min-h-[600px] overflow-hidden bg-app',
        '[grid-template-columns:var(--sidebar-width)_minmax(0,1fr)_180px]',
        'min-[1600px]:[grid-template-columns:260px_minmax(0,1fr)_180px]',
        '[grid-template-rows:var(--topbar-height)_minmax(0,1fr)]'
      )}
    >
      <header className="col-span-3 flex h-topbar items-center gap-3 border-b border-border bg-surface px-3 md:px-4">
        {/* Bal: hol vagyok */}
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Link
            href={exitHref}
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'md' }),
              'shrink-0 px-2 no-underline'
            )}
            title="Vissza a rendeléshez"
            aria-label="Vissza a rendeléshez"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium leading-tight text-ink">
              {customerName}
            </p>
            <p className="truncate text-hint leading-tight text-ink-muted">
              {[projectLabel, orderLabel].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>

        {/* Közép: gép + állapot */}
        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          {cutMachines.length > 0 ? (
            <MenuSelect
              value={machineId ?? ''}
              options={machineOptions}
              allowEmpty={false}
              clearable={false}
              placeholder="Vágógép"
              className="w-[min(11rem,28vw)]"
              triggerClassName="h-8 border border-border bg-surface"
              onChange={(v) => handleMachineChange(v)}
            />
          ) : null}
          <span
            className={cn(
              'truncate text-hint',
              dirty
                ? 'text-ink'
                : savedPlan
                  ? 'text-ink-muted'
                  : 'text-ink-disabled'
            )}
            title={
              panelsStale
                ? PANELS_STALE_MSG
                : savedPlan && dbMeta
                  ? `Mentve · v${dbMeta.verzio} · ${savedPlan.machineName}`
                  : savedPlan
                    ? 'Mentve (local)'
                    : undefined
            }
          >
            {statusLabel}
          </span>
          {saveError ? (
            <span
              className="max-w-[10rem] truncate text-hint text-danger-ink"
              title={saveError}
            >
              {saveError}
              {saveError !== CONFLICT_MSG &&
              saveError !== PANELS_STALE_MSG &&
              !saveBlockReason ? (
                <button
                  type="button"
                  className="ml-1 underline"
                  onClick={() => void handleRetryAutoSave()}
                >
                  Újra
                </button>
              ) : null}
            </span>
          ) : null}
        </div>

        {/* Jobb: másodlagos export + egy primary */}
        <div className="flex shrink-0 items-center gap-1">
          {dbPersistable && topPrimary.kind !== 'save' ? (
            <>
              {!isManualMachine ? (
                <>
                  <div ref={gepfajlMenuRef} className="relative">
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      className="gap-1"
                      disabled={
                        sendBusy ||
                        status !== 'ready' ||
                        !profile ||
                        (!canExportThisMaterial && !canExportMachine)
                      }
                      loading={sendBusy}
                      aria-expanded={gepfajlMenuOpen}
                      aria-haspopup="menu"
                      title={
                        machineFoldersReady
                          ? 'Kiküldés a gépre (legutolsó kiadás)'
                          : 'Kiküldés — ha nincs mappa, ZIP tartalék'
                      }
                      onClick={() => {
                        setZipMenuOpen(false)
                        setGepfajlMenuOpen((o) => !o)
                      }}
                    >
                      <Send className="size-3.5" aria-hidden />
                      Kiküldés
                      <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                    </Button>
                    {gepfajlMenuOpen ? (
                      <div
                        role="menu"
                        className="absolute right-0 z-40 mt-1 w-[12rem] rounded-md border border-border bg-surface p-1 shadow-md"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-[13px] text-ink hover:bg-subtle disabled:opacity-50"
                          disabled={
                            !canExportThisMaterial ||
                            !selectedMaterialId ||
                            !canExportThisMachine
                          }
                          onClick={() => {
                            setGepfajlMenuOpen(false)
                            void handleSendToMachine('material')
                          }}
                        >
                          Ez az anyag
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="flex w-full items-center rounded-md px-2.5 py-2 text-left text-[13px] text-ink hover:bg-subtle disabled:opacity-50"
                          disabled={!canExportMachine}
                          onClick={() => {
                            setGepfajlMenuOpen(false)
                            void handleSendToMachine('all')
                          }}
                        >
                          Összes anyag
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <div ref={zipMenuRef} className="relative">
                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      className="gap-1 px-2"
                      disabled={
                        status !== 'ready' ||
                        !profile ||
                        (!canExportThisMaterial && !canExportMachine)
                      }
                      aria-expanded={zipMenuOpen}
                      aria-haspopup="menu"
                      aria-label="További gépfájl műveletek"
                      title="Letöltés ZIP-ben"
                      onClick={() => {
                        setGepfajlMenuOpen(false)
                        setZipMenuOpen((o) => !o)
                      }}
                    >
                      <MoreHorizontal className="size-3.5" aria-hidden />
                    </Button>
                    {zipMenuOpen ? (
                      <div
                        role="menu"
                        className="absolute right-0 z-40 mt-1 w-[14rem] rounded-md border border-border bg-surface p-1 shadow-md"
                      >
                        <p className="px-2.5 py-1 text-hint text-ink-muted">
                          Letöltés ZIP-ben
                        </p>
                        <button
                          type="button"
                          role="menuitem"
                          className="flex w-full items-center gap-1.5 rounded-md px-2.5 py-2 text-left text-[13px] text-ink hover:bg-subtle disabled:opacity-50"
                          disabled={
                            !canExportThisMaterial ||
                            !selectedMaterialId ||
                            !canExportThisMachine
                          }
                          onClick={() => {
                            setZipMenuOpen(false)
                            void handleDownloadMachineFiles()
                          }}
                        >
                          <Download className="size-3.5 opacity-60" aria-hidden />
                          Ez az anyag
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="flex w-full items-center gap-1.5 rounded-md px-2.5 py-2 text-left text-[13px] text-ink hover:bg-subtle disabled:opacity-50"
                          disabled={!canExportMachine}
                          onClick={() => {
                            setZipMenuOpen(false)
                            void handleDownloadAllMachineFiles()
                          }}
                        >
                          <Download className="size-3.5 opacity-60" aria-hidden />
                          Összes anyag
                        </button>
                      </div>
                    ) : null}
                  </div>
                </>
              ) : null}
              {topPrimary.kind !== 'munkalap' ? (
                <Button
                  type="button"
                  variant="activeOutline"
                  size="md"
                  className="gap-1.5"
                  disabled={!canPrintMunkalap || kiadasPrimaryVar}
                  title={
                    kiadasInfo === 'loading'
                      ? 'Betöltés…'
                      : kiadasInfo === 'error'
                        ? (kiadasInfoError ?? 'A kiadás nem olvasható.')
                        : munkalapTiltasOk
                  }
                  onClick={() => void handlePrintMunkalap()}
                >
                  <Printer className="size-3.5" aria-hidden />
                  Munkalap
                </Button>
              ) : null}
            </>
          ) : null}

          {topPrimary.kind === 'reoptimize' ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={status !== 'ready' || !profile}
              title="Újraszámolás a jelenlegi tételekre"
              onClick={() => setReoptStaleOpen(true)}
            >
              Optimalizálás újra
            </Button>
          ) : null}
          {topPrimary.kind === 'save' ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="md"
                disabled={saveBusy}
                onClick={handleDiscardClick}
              >
                Elvetés
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={saveBusy || Boolean(saveBlockReason)}
                title={saveBlockReason ?? 'Mentés az adatbázisba'}
                loading={saveBusy}
                onClick={() => void handleSaveClick()}
              >
                Mentés
              </Button>
            </>
          ) : null}
          {topPrimary.kind === 'gyartasba' ? (
            <Button
              type="button"
              variant="warning"
              size="md"
              disabled={!canGyartasbaPipeline || kiadasBusy}
              title={
                !canGyartasbaPipeline
                  ? kiadasTitle
                  : 'Gyártásba adás: kiadás + ütemezés + munkalap + kiküldés'
              }
              loading={kiadasBusy}
              onClick={() => setAssignOpen(true)}
            >
              <Factory className="size-3.5" aria-hidden />
              Gyártásba adás
            </Button>
          ) : null}
          {topPrimary.kind === 'ujra_kiadas' ? (
            <Button
              type="button"
              variant="warning"
              size="md"
              disabled={!canKiadas || kiadasBusy}
              title="Új kiadás + munkalap + kiküldés"
              loading={kiadasBusy}
              onClick={() => setUjraKiadasOpen(true)}
            >
              <Factory className="size-3.5" aria-hidden />
              Újra kiadás
            </Button>
          ) : null}
          {topPrimary.kind === 'munkalap' ? (
            <Button
              type="button"
              variant="active"
              size="md"
              disabled={!canPrintMunkalap || kiadasPrimaryVar}
              title={
                kiadasInfo === 'loading'
                  ? 'Betöltés…'
                  : kiadasInfo === 'error'
                    ? (kiadasInfoError ?? 'A kiadás nem olvasható.')
                    : munkalapTiltasOk
              }
              onClick={() => void handlePrintMunkalap()}
            >
              <Printer className="size-3.5" aria-hidden />
              Munkalap
            </Button>
          ) : null}
          {topPrimary.kind === 'waiting' ? (
            <span
              className="inline-flex h-8 items-center rounded-md bg-subtle px-3 text-[13px] font-medium text-ink-muted"
              role="status"
            >
              {topPrimary.count} darab még vár
            </span>
          ) : null}
        </div>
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
          gyartasiSorok={selectedGyartasiSorok}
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
                    lengthMm: selectedSheet.length_mm,
                    widthMm: selectedSheet.width_mm
                  }
                )
              : null
          }
          sporoltByMaterialId={
            savedPlan
              ? Object.fromEntries(
                  savedPlan.materials.map((m) => [
                    m.material_id,
                    m.szelezesselSporolt ?? 0
                  ])
                )
              : undefined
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
          <div className="mx-4 mt-3 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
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
              <div className="ml-auto flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="px-2"
                  disabled={!canUndo}
                  title="Visszavonás ⌘Z"
                  aria-label="Visszavonás"
                  onClick={undoEdit}
                >
                  <Undo2 className="size-3.5" aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  className="px-2"
                  disabled={!canRedo}
                  title="Előre ⇧⌘Z"
                  aria-label="Előre"
                  onClick={redoEdit}
                >
                  <Redo2 className="size-3.5" aria-hidden />
                </Button>
                {showEredeti ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    title="Vissza az eredeti tervre — menteni kell"
                    onClick={restoreOriginalPlan}
                  >
                    Eredeti
                  </Button>
                ) : null}
              </div>
            </div>
            {boardCaption ? (
              <p className="text-hint tabular-nums text-ink-secondary">
                {boardCaption}
              </p>
            ) : null}
            {kiadasStrip ? (
              <div className="border-t border-border/70 pt-1.5">{kiadasStrip}</div>
            ) : null}
          </div>
        ) : kiadasStrip ? (
          <div className="mx-4 mt-3 border-b border-border/70 pb-2">
            {kiadasStrip}
          </div>
        ) : (
          <div />
        )}

        <div
          className="m-4 mb-1 flex min-h-0 min-w-0 flex-col items-center justify-center gap-2"
          style={{ containerType: 'size' }}
        >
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
                gyartasiSorok={selectedGyartasiSorok}
                eltehetoMin={eltehetoMin}
                tetelById={boardTetelById}
                onPieceDragStart={
                  cutViewActive || vagasiNezet !== 'terv'
                    ? undefined
                    : (piece, e) => handlePieceDragStart(piece, e)
                }
                onPieceDoubleClick={
                  cutViewActive || vagasiNezet !== 'terv'
                    ? undefined
                    : (piece) => rotatePieceInPlace(piece.id)
                }
                draggingPieceId={
                  drag?.active ? drag.piece.id : null
                }
                draggingPieceIds={drag?.active ? dragGroupIds : undefined}
                groupFrames={boardGroupFrames}
                cimkeErrorByPlacementId={cimkeErrorByPlacementId}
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

        <div className="mx-4 mb-1 flex min-h-8 items-center gap-3 text-hint text-ink-secondary">
          {torlesPending ? (
            <span
              className="flex min-w-0 flex-1 items-center gap-2"
              role="alert"
            >
              <span className="min-w-0 truncate text-warning-ink">
                Töröld a {torlesPending.machineName} gépről:{' '}
                {torlesPending.files.join(', ')}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 shrink-0"
                disabled={torlesDismissBusy}
                loading={torlesDismissBusy}
                onClick={() => {
                  void (async () => {
                    setTorlesDismissBusy(true)
                    try {
                      const r = await clearGepreTorlesPendingAction({
                        quoteId,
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
            </span>
          ) : kiadasInfo === 'error' && dbPersistable ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-danger-ink" role="status">
                {kiadasInfoError ?? 'A kiadás nem olvasható.'}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 shrink-0"
                onClick={() => setKiadasBetoltesKulcs((n) => n + 1)}
              >
                Újrapróbálás
              </Button>
            </span>
          ) : kiadasListaHiba && dbPersistable ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-danger-ink" role="status">
                {kiadasListaHiba}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 shrink-0"
                onClick={() => void refreshKiadasList()}
              >
                Újrapróbálás
              </Button>
            </span>
          ) : editNotice || exportError ? (
            <span
              className="flex min-w-0 items-center gap-2"
              role={exportError && !editNotice ? 'alert' : 'status'}
            >
              <span className="truncate text-danger-ink">
                {editNotice ?? exportError}
              </span>
              {(editNotice ?? exportError) === 'Egyik táblára sem fér' ||
              (editNotice ?? exportError) ===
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
          ) : isDraftPreview ? (
            <span className="truncate text-ink-secondary" role="status">
              {PREVIEW_STATUS_MSG}
            </span>
          ) : waitingCount > 0 ? (
            <span className="truncate text-danger-ink" role="status">
              {waitingCount} darab még vár
            </span>
          ) : dirty ? (
            <span className="truncate text-ink-secondary" role="status">
              Nem mentett módosítás — gépfájl tilos
            </span>
          ) : panelsStale ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-danger-ink" role="status">
                {PANELS_STALE_MSG}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="h-7 shrink-0"
                disabled={status !== 'ready' || !profile}
                onClick={() => setReoptStaleOpen(true)}
              >
                Optimalizálás újra
              </Button>
            </span>
          ) : dbMeta && dbMeta.kiadas < 1 && dbPersistable ? (
            <span className="truncate text-ink-secondary" role="status">
              Mentve — gépfájl / munkalap az első kiadáskor
            </span>
          ) : dbMeta &&
            dbMeta.kiadas >= 1 &&
            !(dbPersistable && quoteStatus === 'ordered') ? (
            <span className="truncate text-ink-muted" role="status">
              Kiadva · {dbMeta.kiadas}. kiadás
            </span>
          ) : hasUnplaced ? (
            <span className="truncate text-danger-ink" role="status">
              Kimaradt darabok — gépfájl nem tölthető le.
            </span>
          ) : hasTervHiba ? (
            <span className="truncate text-danger-ink" role="status">
              Tervhiba — gépfájl nem tölthető le.
            </span>
          ) : selectedHasCimkeError && selectedCimkeErrorMsg ? (
            <span
              className="truncate text-danger-ink"
              role="status"
              title={selectedCimkeErrorMsg}
            >
              {selectedCimkeErrorMsg} — gépfájl / Kiküldés tilos ehhez az
              anyaghoz
            </span>
          ) : sporoltMax > 0 ? (
            <span className="truncate text-ink" role="status">
              10 mm szélezés · {sporoltMax} táblával kevesebb
            </span>
          ) : trimReduced ? (
            <span className="truncate text-ink" role="status">
              Szélezés 10 mm (hosszú darab miatt)
            </span>
          ) : !centerMessage ? (
            <>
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
                  'px-0.5',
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
                <div className="sticky top-0 z-10 mb-0.5 space-y-1 border-b border-border bg-surface px-1.5 pb-1.5 pt-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <p className="truncate text-[12px] text-ink">
                      {waitingSel.length} kijelölve
                    </p>
                    <button
                      type="button"
                      className="shrink-0 text-[11px] text-ink-muted hover:text-ink"
                      onClick={() => setWaitingSel([])}
                    >
                      Mégse
                    </button>
                  </div>
                  <ToggleGroup
                    type="single"
                    value=""
                    onValueChange={(v) => {
                      if (v === 'alatt' || v === 'mellett') {
                        handleCreateCsoport(v)
                      }
                    }}
                    aria-label="Csoport iránya"
                    className="flex h-7 w-full min-w-0"
                  >
                    <ToggleGroupItem
                      value="alatt"
                      className="min-w-0 flex-1 gap-1 px-1 text-[12px]"
                      title="Egymás alá — 1. felül (fekvő táblán)"
                    >
                      <CsoportIranyIconAlatt className="shrink-0" />
                      Alá
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="mellett"
                      className="min-w-0 flex-1 gap-1 px-1 text-[12px]"
                      title="Egymás mellé — 1. balra (fekvő táblán)"
                    >
                      <CsoportIranyIconMellett className="shrink-0" />
                      Mellé
                    </ToggleGroupItem>
                  </ToggleGroup>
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
                      className="mb-0.5 border-l-2 border-primary bg-subtle/60"
                    >
                      <div className="flex h-8 items-center gap-0.5 px-1">
                        <div
                          className="flex min-w-0 flex-1 cursor-grab items-center gap-1 active:cursor-grabbing"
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
                          <span className="truncate text-[11px] font-medium text-ink">
                            {g.darabok.length} db
                          </span>
                        </div>
                        <ToggleGroup
                          type="single"
                          value={g.irany}
                          onValueChange={(v) => {
                            if (v === 'alatt' || v === 'mellett') {
                              handleSetCsoportIrany(g.id, v)
                            }
                          }}
                          aria-label="Csoport iránya"
                          className="h-6 shrink-0"
                        >
                          <ToggleGroupItem
                            value="alatt"
                            className="size-6 p-0"
                            title="Egymás alá — 1. felül (fekvő táblán)"
                          >
                            <CsoportIranyIconAlatt />
                          </ToggleGroupItem>
                          <ToggleGroupItem
                            value="mellett"
                            className="size-6 p-0"
                            title="Egymás mellé — 1. balra (fekvő táblán)"
                          >
                            <CsoportIranyIconMellett />
                          </ToggleGroupItem>
                        </ToggleGroup>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-6 shrink-0 p-0"
                          title="Szétbontás"
                          aria-label="Szétbontás"
                          onClick={() => handleBreakCsoport(g.id)}
                        >
                          <X className="size-3.5" aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="size-6 shrink-0 p-0"
                          title="Vissza a táblára"
                          aria-label="Vissza a táblára"
                          onClick={() => handleReturnFromWaiting(first.id)}
                        >
                          <Undo2 className="size-3.5" aria-hidden />
                        </Button>
                      </div>
                      <ul>
                        {g.darabok.map((d, i) => {
                          const w = waitingPieces.find((x) => x.id === d.id)
                          return (
                            <li
                              key={d.id}
                              className="flex h-7 items-center gap-1.5 border-t border-border/60 pl-2 pr-1 text-[12px] tabular-nums text-ink-secondary"
                            >
                              <span className="w-3.5 shrink-0 text-[11px] text-ink-muted">
                                {i + 1}.
                              </span>
                              <span
                                className="size-2.5 shrink-0 rounded-[2px] border border-border"
                                style={{
                                  backgroundColor: w?.fill ?? fills[i]
                                }}
                                aria-hidden
                              />
                              <span className="min-w-0 truncate">
                                {w?.sizeText ??
                                  `${Math.round(d.mag)} × ${Math.round(d.szel)}`}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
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
                      className="flex h-8 items-center gap-1 border-b border-border/70 px-1 hover:bg-subtle"
                    >
                      <input
                        type="checkbox"
                        className="size-3.5 shrink-0 accent-primary"
                        checked={selIdx >= 0}
                        onChange={() => toggleWaitingSel(w.id)}
                        aria-label="Kijelölés csoporthoz"
                      />
                      {selIdx >= 0 ? (
                        <span className="w-3.5 shrink-0 text-[11px] tabular-nums text-ink-muted">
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
                          className="size-3 shrink-0 rounded-[2px] border border-border"
                          style={{ backgroundColor: w.fill }}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1 truncate text-[12px] font-medium tabular-nums text-ink">
                          {w.sizeText}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="size-6 shrink-0 p-0"
                        title="Vissza a táblára"
                        aria-label="Vissza a táblára"
                        onClick={() => handleReturnFromWaiting(w.id)}
                      >
                        <Undo2 className="size-3.5" aria-hidden />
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
            {(selectedPlanMaterial?.szelezesselSporolt ?? 0) > 0 ? (
              <p className="mt-1 text-[11px] leading-snug text-ink">
                10 mm szélezés · {selectedPlanMaterial!.szelezesselSporolt}{' '}
                táblával kevesebb
              </p>
            ) : selectedPlanMaterial?.szelezesCsokkentve ? (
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

      <ConfirmDialog
        open={reoptStaleOpen}
        onOpenChange={setReoptStaleOpen}
        title="Optimalizálás újra"
        description="A kézi módosítások elvesznek. Újraszámolod a jelenlegi tételekre?"
        confirmLabel="Optimalizálás újra"
        cancelLabel="Mégse"
        variant="primary"
        loading={status === 'loading'}
        onConfirm={() => {
          setReoptStaleOpen(false)
          clearAllKeziSessionsForQuote(quoteId)
          void runOptimizeAndMaybeSave()
        }}
      />

      <ConfirmDialog
        open={dirtyMasGepOpen}
        onOpenChange={(open) => {
          if (!open) zarDirtyMasGep(false)
        }}
        title="Nem mentett módosítás"
        description={dirtyMasGepSzoveg}
        confirmLabel="Kiadás folytatása"
        cancelLabel="Mégse"
        variant="primary"
        onConfirm={() => zarDirtyMasGep(true)}
      />

      <ConfirmDialog
        open={ujraKiadasOpen}
        onOpenChange={(open) => {
          if (kiadasBusy) return
          setUjraKiadasOpen(open)
        }}
        title="Újra kiadás"
        description="Új kiadás készül. A gépen lévő fájlok felülíródnak (ha van kiküldés). A vonalkód változatlan marad."
        confirmLabel="Újra kiadás"
        cancelLabel="Mégse"
        variant="primary"
        loading={kiadasBusy}
        onConfirm={() => void confirmUjraKiadas()}
      />

      {persistEnabled ? (
        <AssignProductionDialog
          open={assignOpen}
          onOpenChange={setAssignOpen}
          quoteId={quoteId}
          orderNumber={orderLabel}
          machines={assignMachines}
          existing={assignExisting}
          screenMachineId={machineId}
          turinovaOnly={quoteStatus === 'ordered'}
          prefetchedSuggestion={suggestPrefetch}
          turinovaSubmit={
            quoteStatus === 'ordered'
              ? (input) => runTurinovaGyartasbaPipeline(input)
              : undefined
          }
          onSuccess={() => {
            setAssignOpen(false)
            fagyasEsemenyAllit('frissites')
            router.refresh()
          }}
        />
      ) : null}
    </div>
  )
}
