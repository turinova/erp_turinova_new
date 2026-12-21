/**
 * Mentett szabásterv (jsonb alak). A vágástérkép és a gépfájl mindig ebből készül —
 * letöltéskor / rajzoláskor nem fut újra az optimalizáló.
 */

import { CSIK_ALAP } from '@/lib/opti/engine/csikok'
import {
  migrateCutMachineProfile,
  type CutMachineKind,
  type CutMachineProfile
} from '@/lib/opti/machine-profile'
import { HATAROK, tervHibak, type Hatarok } from '@/lib/opti/engine/ellenorzes'
import type { SavosPlanMaterialOverride } from '@/lib/opti/build-optimize-request'
import {
  gabbianiFajlok,
  sigmaFajlok,
  type DarabAdat,
  type Munka
} from '@/lib/opti/engine/savos-kimenet'
import type { Beallitas, Tabla } from '@/lib/opti/engine/szabasterkep'
import type { OptimizationResult } from '@/lib/opti/optimization-types'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import {
  MOTOR_VERZIO,
  type SavosResult
} from '@/lib/opti/engine/savos-adapter'
import {
  buildGyartasiSorok,
  listCimkeEdgeErrors,
  resolveGyartasiSor,
  resolvePanelFromGyartasi
} from '@/lib/opti/gyartasi-sorok'
import {
  anyagCimkeNev,
  CimkeEdgeError,
  panelEdgeCimke,
  resolveOrderPanel,
  sanitizeCimkeMegjegyzes
} from '@/lib/opti/szabas-cimke'
import {
  gepfajlAnyag,
  gepfajlNev,
  gepfajlUjjlenyomat,
  gepfajlZipNev,
  resolveGepfajlExport,
  type GepfajlMeta
} from '@/lib/opti/gepfajl-nev'
import { safeFilename } from '@/lib/safe-filename'

export {
  anyagCimkeNev,
  CimkeEdgeError,
  panelEdgeCimke,
  resolveOrderPanel
} from '@/lib/opti/szabas-cimke'

export type { GepfajlMeta }

export type SzabasMaterialPlan = {
  material_id: string
  material_name: string
  terv: Tabla[]
  beallitas: Beallitas
  szelezesCsokkentve: boolean
  /** Ennyi táblát spórolt a 10 mm-es szélezés (0 = nem). */
  szelezesselSporolt?: number
  /** Motorverzió a mentéskor — gépfájl csak ha egyezik a MOTOR_VERZIO-val. */
  motorVerzio: string
  /** Amilyen határokkal a terv készült — tervHibak ezt kapja, ne a gépprofilt. */
  hatarok: Hatarok
  /** Szabásterv-felülírások (csak ami át van állítva). */
  savos?: SavosPlanMaterialOverride
  /** Megjelenítés / metrikák — a tervből származó placements. */
  result: OptimizationResult
  /**
   * Darabonkénti címkeadat (hossz, szél, él, megjegyzés).
   * Mentéskor beágyazva — kiadás/újranyomtatás ebből, nem az élő rendelésből.
   */
  adat?: Record<string, DarabAdat>
  /**
   * Élanyag-címke hiba ezen az anyagon — gépfájl / Kiküldés csak ehhez tiltott.
   * A többi anyag mehet.
   */
  cimkeHiba?: string
  /** Lapvastagság mm — munkalap / gépfájl. */
  vastagsagMm?: number
  /** Ajánlat összesítő: teljes táblaként árazott db. Mentéskor beágyazva. */
  boardsCharged?: number
  /** Ajánlat összesítő: panel_area charged m² (waste már benne). */
  chargedSqm?: number
  /** Ajánlat hulladékszorzó — a kiírt m² = chargedSqm / wasteMulti. */
  wasteMulti?: number
  /** Első kiadáskori alapnév (r nélkül); átütemezés nem változtatja. */
  gepfajl?: GepfajlMeta
}

/** Munkalap fejléc a mentett planban (önálló snapshot). */
export type SzabasPlanMunkalap = {
  vevo: string
  munka?: string
  vevoTelefon?: string
  vevoEmail?: string
  rendeles: string
  vonalkod: string
  gep: string
  gyartas: string
  gyartasIso?: string | null
  elzarok?: Array<{
    anyag: string
    elzaro: string
    jel: string
    hosszM: number
  }>
  cegNev?: string
  /** Komplett ajánlat bruttó végösszege, mentéskor befagyasztva. */
  bruttoOsszesen?: number
  /** Ajánlat összesítő szolgáltatásai, csak mennyiség. Mentéskor befagyasztva. */
  szolgaltatasok?: import('@/lib/opti/engine/munkalap').MunkalapSzolgaltatas[]
}

/** Egy ajánlat mentett szabásterve egy konkrét géphez. */
export type SzabasSavedPlan = {
  quoteId: string
  machineId: string
  machineKind: CutMachineKind
  machineName: string
  /** Snapshot a mentéskor — későbbi gépprofil-módosítás nem írja át. */
  profile: CutMachineProfile
  materials: SzabasMaterialPlan[]
  savedAt: string
  /** Plan-szintű motorverzió (anyagok közül az első / közös). */
  motorVerzio?: string
  /** Anyagonkénti felülírások (gépváltáskor megmaradnak). */
  overridesByMaterialId?: Record<string, SavosPlanMaterialOverride>
  /**
   * Műhelyszabály kikapcsolva ezeken a rendeléssorokon (panel id).
   * A tervvel együtt mentődik (localStorage / session).
   */
  csikokKihagy?: string[]
  /** Munkalap fejléc — kiadáskor / újranyomtatáskor ebből. */
  munkalap?: SzabasPlanMunkalap
}

export function isSavosResult(r: OptimizationResult): r is SavosResult {
  return (
    Array.isArray((r as SavosResult).terv) &&
    (r as SavosResult).beallitas != null
  )
}

/** Van-e kimaradt darab a tervben — ha igen, gépfájl tilos. */
export function planHasUnplaced(plan: SzabasSavedPlan): boolean {
  return plan.materials.some(
    (m) => (m.result.unplaced?.length ?? 0) > 0 || m.result.metrics.unplaced_count > 0
  )
}

/** Mentett terv motorverziója egyezik-e a jelenlegi MOTOR_VERZIO-val. */
export function planMotorVerzioOk(plan: SzabasSavedPlan): boolean {
  if (plan.materials.length === 0) return false
  return plan.materials.every((m) => {
    const v =
      m.motorVerzio ||
      (m.result as SavosResult).motorVerzio ||
      plan.motorVerzio
    return v === MOTOR_VERZIO
  })
}

export const REGI_MOTOR_UZENET = 'Régi motorral készült, optimalizáld újra'

/** Mentett anyag tervhibái a tervvel mentett hatarok-kal (ne a gépprofillal). */
export function planMaterialTervHibak(
  plan: SzabasSavedPlan,
  materialId: string
) {
  const mat = plan.materials.find((m) => m.material_id === materialId)
  if (!mat) return []
  const fromResult = (mat.result as SavosResult).hatarok
  const h = mat.hatarok ?? fromResult ?? {
    maxForgatas: plan.profile.maxForgatasTablaert,
    maxUjraVagas: plan.profile.maxUjraVagas,
    maxSavMag: plan.profile.maxSavMag,
    maxProgramSor: plan.profile.maxProgramSor
  }
  return tervHibak(mat.terv, mat.beallitas, h)
}

export function planHasTervHiba(plan: SzabasSavedPlan, materialId?: string) {
  const mats = materialId
    ? plan.materials.filter((m) => m.material_id === materialId)
    : plan.materials
  return mats.some((m) =>
    planMaterialTervHibak(plan, m.material_id).some((h) => h.suly === 'hiba')
  )
}

export function listUnplacedFromPlan(plan: SzabasSavedPlan): {
  material_name: string
  id: string
  w_mm: number
  h_mm: number
  reason?: string
}[] {
  const out: {
    material_name: string
    id: string
    w_mm: number
    h_mm: number
    reason?: string
  }[] = []
  for (const m of plan.materials) {
    for (const u of m.result.unplaced ?? []) {
      out.push({
        material_name: m.material_name,
        id: u.id,
        w_mm: u.w_mm,
        h_mm: u.h_mm,
        reason: u.reason
      })
    }
  }
  return out
}

/** API válasz → menthető terv. Hiányzó terv/beallitas = hiba. */
export function buildSavedPlan(input: {
  quoteId: string
  machineId: string
  machineName: string
  profile: CutMachineProfile
  results: OptimizationResult[]
  overridesByMaterialId?: Record<string, SavosPlanMaterialOverride>
  /** Meglévő terv anyagok, ha csak egy rész újraszámolódik. */
  previousMaterials?: SzabasMaterialPlan[]
  /** Műhelyszabály kikapcsolva ezeken a rendeléssorokon. */
  csikokKihagy?: string[]
}): SzabasSavedPlan {
  const byId = new Map(
    (input.previousMaterials ?? []).map((m) => [m.material_id, m] as const)
  )
  for (const r of input.results) {
    if (!isSavosResult(r)) {
      throw new Error(
        `Az anyag (${r.material_name}) válasza nem tartalmaz savos tervet.`
      )
    }
    const ov = input.overridesByMaterialId?.[r.material_id]
    byId.set(r.material_id, {
      material_id: r.material_id,
      material_name: r.material_name,
      terv: r.terv,
      beallitas: r.beallitas,
      szelezesCsokkentve: r.szelezesCsokkentve,
      szelezesselSporolt: r.szelezesselSporolt ?? 0,
      motorVerzio: r.motorVerzio || MOTOR_VERZIO,
      hatarok: r.hatarok ?? { ...HATAROK },
      ...(ov && Object.keys(ov).length ? { savos: ov } : {}),
      result: r
    })
  }
  const materials = [...byId.values()]
  const kihagy = input.csikokKihagy?.filter(Boolean) ?? []
  return {
    quoteId: input.quoteId,
    machineId: input.machineId,
    machineKind: input.profile.kind,
    machineName: input.machineName,
    profile: migrateCutMachineProfile(input.profile),
    materials,
    savedAt: new Date().toISOString(),
    motorVerzio: MOTOR_VERZIO,
    overridesByMaterialId: input.overridesByMaterialId,
    ...(kihagy.length ? { csikokKihagy: kihagy } : {})
  }
}

const storageKey = (quoteId: string) => `szabas-plan:v1:${quoteId}`

export function loadPlanFromStorage(quoteId: string): SzabasSavedPlan | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(storageKey(quoteId))
    if (!raw) return null
    const plan = JSON.parse(raw) as SzabasSavedPlan
    if (plan.profile) {
      // Snapshot: csak hiányzó / régi 6-os mezők — későbbi gépprofil-edit nem írja felül.
      plan.profile = migrateCutMachineProfile(plan.profile)
    }
    for (const m of plan.materials ?? []) {
      if (!m.hatarok) {
        const fromResult = (m.result as SavosResult | undefined)?.hatarok
        m.hatarok = fromResult ?? {
          maxForgatas: plan.profile?.maxForgatasTablaert ?? HATAROK.maxForgatas,
          maxUjraVagas: plan.profile?.maxUjraVagas ?? HATAROK.maxUjraVagas,
          maxSavMag: plan.profile?.maxSavMag ?? HATAROK.maxSavMag,
          maxProgramSor: plan.profile?.maxProgramSor ?? HATAROK.maxProgramSor
        }
      }
    }
    return plan
  } catch {
    return null
  }
}

export function savePlanToStorage(plan: SzabasSavedPlan): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(storageKey(plan.quoteId), JSON.stringify(plan))
}

export function clearPlanStorage(quoteId: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(storageKey(quoteId))
}

/**
 * Mentett terv placement ID-i illeszkednek-e a jelenlegi rendeléssorokra.
 * Ha a panelek új UUID-t kaptak (régi createPanelDraft), a cache érvénytelen.
 */
export function planMatchesPanels(
  plan: SzabasSavedPlan,
  panels: OptiPanelDraft[]
): boolean {
  if (!plan.materials.length) return false
  if (!panels.length) return false
  try {
    for (const mat of plan.materials) {
      for (const p of mat.result.placements ?? []) {
        resolveOrderPanel(p.id, panels)
      }
      for (const u of mat.result.unplaced ?? []) {
        resolveOrderPanel(u.id, panels)
      }
    }
    return true
  } catch {
    return false
  }
}

export type BuildDarabAdatResult = {
  adat: Record<string, DarabAdat>
  warnings: string[]
}

/**
 * Címkeadat a gyártási sorokból (keskenyekElokeszitese), nem a nyers rendelésből.
 * hossz×szel / megjegyzes (szétv, visszav) a gyartasiSorok-ból; élnevek a rendeléssorból.
 */
export function buildDarabAdat(
  plan: SzabasMaterialPlan,
  panels: OptiPanelDraft[],
  sheet: OptiSheetMaterialOption | undefined,
  edgeMaterials?: OptiEdgeMaterialOption[],
  profile?: CutMachineProfile,
  /** Tervvel mentett műhelyszabály-kihagyások. */
  csikokKihagy?: string[]
): BuildDarabAdatResult {
  const edgesById = new Map(
    (edgeMaterials ?? []).map((e) => [e.id, e] as const)
  )
  const base = profile?.csikok ?? CSIK_ALAP
  const csikok = csikokKihagy?.length
    ? { ...base, kihagy: csikokKihagy }
    : base
  const gyartasi = buildGyartasiSorok(panels, edgeMaterials, csikok)
  const adat: Record<string, DarabAdat> = {}
  const warnings: string[] = []
  for (const p of plan.result.placements) {
    const sor = resolveGyartasiSor(p.id, gyartasi)
    const panel = resolvePanelFromGyartasi(sor, panels)
    try {
      const edges = panelEdgeCimke(panel, edgesById)
      warnings.push(...edges.warnings)
      // Él-címke + csík (szétv/visszav): egyesít, FALC x-y mellett puszta falc kiesik
      const megjegyzes = sanitizeCimkeMegjegyzes(
        [edges.megjegyzes, sor.megjegyzes].filter(Boolean).join(', ')
      )
      adat[p.id] = {
        hossz: sor.hossz,
        szel: sor.szel,
        nev: panel.marking || undefined,
        megjegyzes,
        szaliranyos: sheet?.grain_direction ?? !plan.beallitas.forgathato,
        el1: sor.el1 ?? edges.el1,
        el1Nev: edges.el1Nev,
        el2: sor.el2 ?? edges.el2,
        el2Nev: edges.el2Nev
      }
    } catch (e) {
      if (!(e instanceof CimkeEdgeError)) throw e
      warnings.push(e.message)
      adat[p.id] = {
        hossz: sor.hossz,
        szel: sor.szel,
        nev: panel.marking || undefined,
        megjegyzes: sanitizeCimkeMegjegyzes(sor.megjegyzes),
        szaliranyos: sheet?.grain_direction ?? !plan.beallitas.forgathato,
        el1: sor.el1 ?? '0-0',
        el1Nev: '',
        el2: sor.el2 ?? '0-0',
        el2Nev: ''
      }
    }
  }
  return { adat, warnings }
}

/** @deprecated Használd a `gepfajlNev`-et. */
export function slugMunkaNev(
  customerName: string,
  anyagKod: string
): string {
  return gepfajlNev({
    vevo: customerName,
    productionDate: null,
    orderNumber: null,
    quoteNumber: 'Q-0',
    anyagKod,
    vastagsagMm: 18
  })
}

export type GepfajlExportContext = {
  customerName: string
  quoteNumber: string
  orderNumber: string | null
  productionDate: string | null
  sheetMaterials: OptiSheetMaterialOption[]
}

/** Anyag-slug ütközés index a terv többi anyagához (0, 1→b, 2→c…). */
export function anyagAzonositoIndexForPlan(
  plan: SzabasSavedPlan,
  materialId: string,
  ctx: GepfajlExportContext
): number {
  const seen = new Map<string, string[]>()
  for (const m of plan.materials) {
    const sheet = ctx.sheetMaterials.find((s) => s.id === m.material_id)
    const kod = sheet?.machine_code || sheet?.name || m.material_name
    const vastag = sheet?.thickness_mm ?? 18
    const slug = gepfajlAnyag(kod, vastag, 0)
    const list = seen.get(slug) ?? []
    list.push(m.material_id)
    seen.set(slug, list)
  }
  for (const ids of seen.values()) {
    const idx = ids.indexOf(materialId)
    if (idx >= 0) return idx
  }
  return 0
}

/** munka.nev + frissítendő gepfajl meta egy anyaghoz. */
export function resolveMunkaNevForMaterial(
  plan: SzabasSavedPlan,
  materialId: string,
  ctx: GepfajlExportContext
): { nev: string; meta: GepfajlMeta } {
  const mat = plan.materials.find((m) => m.material_id === materialId)
  if (!mat) throw new Error('Nincs mentett terv ehhez az anyaghoz.')
  const sheet = ctx.sheetMaterials.find((s) => s.id === materialId)
  const anyagKod = sheet?.machine_code || sheet?.name || mat.material_name
  const vastagsagMm = sheet?.thickness_mm ?? 18
  const anyagAzonositoIndex = anyagAzonositoIndexForPlan(
    plan,
    materialId,
    ctx
  )
  const ujj = gepfajlUjjlenyomat(mat.terv, mat.beallitas)
  const tablaDb = Math.max(1, mat.terv.length)
  return resolveGepfajlExport(
    mat.gepfajl,
    ujj,
    () =>
      gepfajlNev({
        vevo: ctx.customerName,
        productionDate: ctx.productionDate,
        orderNumber: ctx.orderNumber,
        quoteNumber: ctx.quoteNumber,
        anyagKod,
        vastagsagMm,
        anyagAzonositoIndex,
        tablaDb
      }),
    tablaDb
  )
}

export type ExportFile = {
  nev: string
  /** Szöveg (Gabbiani) vagy bájtok (Sigma) — Sigma-t ne alakítsd stringgé. */
  tartalom: string | Uint8Array
}

/**
 * Gépfájlok a mentett tervből. Ha a plan.machineId ≠ requestedMachineId → hiba.
 * Unplaced → hiba. Nem futtat optimalizálót. beallitas a mentett tervből (ne gépprofil).
 */
export type ExportMachineFilesResult = {
  files: ExportFile[]
  warnings: string[]
  /** Frissített gepfajl meta — mentsd a tervbe. */
  gepfajlMeta?: GepfajlMeta
  materialId?: string
  /** ZIP alaprész (kiterjesztés nélkül). */
  zipBase?: string
}

export function exportMachineFilesFromPlan(input: {
  plan: SzabasSavedPlan
  machineId: string
  materialId: string
  panels: OptiPanelDraft[]
  sheetMaterials: OptiSheetMaterialOption[]
  customerName: string
  quoteNumber: string
  orderNumber?: string | null
  productionDate?: string | null
  edgeMaterials?: OptiEdgeMaterialOption[]
  /** Több anyag exportjánál előre számolt munka.nev. */
  munkaNev?: string
  /** Ha munkaNev meg van adva, a meta is. */
  gepfajlMeta?: GepfajlMeta
}): ExportMachineFilesResult {
  if (input.plan.machineId !== input.machineId) {
    throw new Error(
      'A mentett terv másik géphez készült. Válaszd ki a terv gépét, vagy optimalizálj újra.'
    )
  }
  if (planHasUnplaced(input.plan)) {
    const u = listUnplacedFromPlan(input.plan)
    const lista = u
      .slice(0, 8)
      .map((x) => `${x.h_mm}×${x.w_mm}`)
      .join(', ')
    throw new Error(
      `Van kimaradt darab (${u.length}): ${lista}${u.length > 8 ? '…' : ''}. Gépfájl nem készíthető.`
    )
  }
  if (!planMotorVerzioOk(input.plan)) {
    throw new Error(REGI_MOTOR_UZENET)
  }
  const mat = input.plan.materials.find((m) => m.material_id === input.materialId)
  if (!mat) throw new Error('Nincs mentett terv ehhez az anyaghoz.')
  if (!mat.terv.length) throw new Error('Üres terv — nincs mit exportálni.')

  if (mat.cimkeHiba) {
    throw new CimkeEdgeError(mat.cimkeHiba)
  }
  const matPanels = input.panels.filter(
    (p) => p.sheetMaterialId === input.materialId
  )
  if (matPanels.length && input.edgeMaterials?.length) {
    const errs = listCimkeEdgeErrors(matPanels, input.edgeMaterials)
    if (errs[0]) throw new CimkeEdgeError(errs[0].message)
  }

  const hibak = planMaterialTervHibak(input.plan, input.materialId)
  const hard = hibak.filter((h) => h.suly === 'hiba')
  if (hard.length) {
    throw new Error(
      hard.map((h) => `${h.tabla}. tábla: ${h.szoveg}`).join(' · ')
    )
  }

  const sheet = input.sheetMaterials.find((s) => s.id === mat.material_id)
  let adat: Record<string, DarabAdat>
  let warnings: string[] = []
  if (mat.adat && Object.keys(mat.adat).length > 0) {
    // Kiadott / mentett snapshot — ne az élő panelekből.
    adat = mat.adat
  } else {
    const built = buildDarabAdat(
      mat,
      input.panels,
      sheet,
      input.edgeMaterials,
      input.plan.profile,
      input.plan.csikokKihagy
    )
    adat = built.adat
    warnings = [...new Set(built.warnings)]
  }
  const anyagKod = sheet?.machine_code || sheet?.name || mat.material_name
  const ctx: GepfajlExportContext = {
    customerName: input.customerName,
    quoteNumber: input.quoteNumber,
    orderNumber: input.orderNumber ?? null,
    productionDate: input.productionDate ?? null,
    sheetMaterials: input.sheetMaterials
  }
  const resolved =
    input.munkaNev && input.gepfajlMeta
      ? { nev: input.munkaNev, meta: input.gepfajlMeta }
      : resolveMunkaNevForMaterial(input.plan, input.materialId, ctx)
  const munka: Munka = {
    nev: resolved.nev,
    datum: (() => {
      const d = new Date()
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
    })(),
    vevo: input.customerName,
    anyagKod,
    anyagNev: anyagCimkeNev(
      sheet?.machine_code,
      sheet?.name,
      mat.material_name
    ),
    vastagsag: sheet?.thickness_mm ?? 18
  }

  // Gépfájl a mentett beallitas-ból (pl. csökkentett 10 mm szélezés).
  // A fájlkészítők magyar hibát dobnak (címke / élzárás / vastagság) — ne kerüljük meg.
  let files: ExportFile[]
  try {
    files =
      input.plan.profile.exportFormat === 'sigma'
        ? sigmaFajlok(mat.terv, mat.beallitas, adat, munka)
        : gabbianiFajlok(mat.terv, mat.beallitas, adat, munka)
  } catch (e) {
    throw new Error(
      e instanceof Error ? e.message : 'A gépfájl készítése sikertelen.'
    )
  }
  const figyelmeztetesek = hibak
    .filter((h) => h.suly === 'figyelmeztetes')
    .map((h) => `${h.tabla}. tábla: ${h.szoveg}`)
  const format = input.plan.profile.exportFormat === 'sigma' ? 'sigma' : 'gabbiani'
  return {
    files,
    warnings: [...warnings, ...figyelmeztetesek],
    gepfajlMeta: resolved.meta,
    materialId: input.materialId,
    zipBase: gepfajlZipNev(resolved.nev, format)
  }
}

/**
 * Minden anyag gépfájlja a mentett tervből.
 * Korpus / Maestro layout: Gabbiani → xPrg/ + xMix/; Sigma → prg/ + lst/.
 * Az xMix relatív útjai (.\xPrg\…) így a gépen érvényesek maradnak.
 */
export function exportAllMachineFilesFromPlan(input: {
  plan: SzabasSavedPlan
  machineId: string
  panels: OptiPanelDraft[]
  sheetMaterials: OptiSheetMaterialOption[]
  customerName: string
  quoteNumber: string
  orderNumber?: string | null
  productionDate?: string | null
  edgeMaterials?: OptiEdgeMaterialOption[]
}): ExportMachineFilesResult & {
  gepfajlUpdates: { materialId: string; meta: GepfajlMeta }[]
} {
  if (input.plan.machineId !== input.machineId) {
    throw new Error(
      'A mentett terv másik géphez készült. Válaszd ki a terv gépét, vagy optimalizálj újra.'
    )
  }
  if (planHasUnplaced(input.plan)) {
    const u = listUnplacedFromPlan(input.plan)
    const lista = u
      .slice(0, 8)
      .map((x) => `${x.h_mm}×${x.w_mm}`)
      .join(', ')
    throw new Error(
      `Van kimaradt darab (${u.length}): ${lista}${u.length > 8 ? '…' : ''}. Gépfájl nem készíthető.`
    )
  }
  if (!input.plan.materials.length) {
    throw new Error('Üres terv — nincs mit exportálni.')
  }

  const files: ExportFile[] = []
  const warnings: string[] = []
  const seen = new Set<string>()
  const gepfajlUpdates: { materialId: string; meta: GepfajlMeta }[] = []
  let zipBase: string | undefined
  const ctx: GepfajlExportContext = {
    customerName: input.customerName,
    quoteNumber: input.quoteNumber,
    orderNumber: input.orderNumber ?? null,
    productionDate: input.productionDate ?? null,
    sheetMaterials: input.sheetMaterials
  }
  for (const mat of input.plan.materials) {
    if (!mat.terv.length) continue
    const resolved = resolveMunkaNevForMaterial(
      input.plan,
      mat.material_id,
      ctx
    )
    let one: ExportMachineFilesResult
    try {
      one = exportMachineFilesFromPlan({
        ...input,
        materialId: mat.material_id,
        munkaNev: resolved.nev,
        gepfajlMeta: resolved.meta
      })
    } catch (e) {
      if (e instanceof CimkeEdgeError) {
        warnings.push(
          `${mat.material_name}: ${e.message}`
        )
        continue
      }
      throw e
    }
    warnings.push(...one.warnings)
    if (one.gepfajlMeta) {
      gepfajlUpdates.push({
        materialId: mat.material_id,
        meta: one.gepfajlMeta
      })
    }
    if (!zipBase && one.zipBase) zipBase = one.zipBase
    for (const f of one.files) {
      // Őrizd a xPrg/…, xMix/…, prg/…, lst/… pathot — ne lapítsd anyag-mappába.
      const path = f.nev.replace(/^\/+/, '').replace(/\\/g, '/')
      if (seen.has(path)) {
        throw new Error(`Ütköző gépfájl név: ${path}`)
      }
      seen.add(path)
      files.push({ nev: path, tartalom: f.tartalom })
    }
  }
  if (!files.length) {
    throw new Error(
      warnings[0] ?? 'Üres terv — nincs mit exportálni.'
    )
  }
  return {
    files,
    warnings: [...new Set(warnings)],
    gepfajlUpdates,
    zipBase
  }
}

/** Böngészőben letöltés — Sigma Uint8Array változtatás nélkül. */
export function downloadExportFiles(files: ExportFile[]): void {
  for (const f of files) {
    const name = f.nev.includes('/') ? f.nev.split('/').pop()! : f.nev
    const blob =
      f.tartalom instanceof Uint8Array
        ? new Blob([f.tartalom.slice().buffer], {
            type: 'application/octet-stream'
          })
        : new Blob([f.tartalom], { type: 'application/xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }
}

/**
 * Egy ZIP Korpus-szerű mappákkal (xPrg/xMix vagy prg/lst).
 * A gépen a ZIP gyökerét a Maestro mappájába kell bontani.
 */
export async function downloadExportFilesAsZip(
  files: ExportFile[],
  zipName: string
): Promise<void> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  for (const f of files) {
    const path = f.nev.replace(/^\/+/, '').replace(/\\/g, '/')
    if (f.tartalom instanceof Uint8Array) {
      zip.file(path, f.tartalom)
    } else {
      zip.file(path, f.tartalom)
    }
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const stem = safeFilename(zipName.replace(/\.zip$/i, ''))
  a.download = `${stem}.zip`
  a.click()
  URL.revokeObjectURL(url)
}

/** ZIP fájlnév a munkanévből (xMix / lst basename). */
export function zipNameFromExportFiles(
  files: ExportFile[],
  fallback: string
): string {
  const list = files.find(
    (f) =>
      f.nev.includes('xMix/') ||
      f.nev.includes('lst/') ||
      f.nev.endsWith('.xMix')
  )
  if (list) {
    const base = list.nev.includes('/') ? list.nev.split('/').pop()! : list.nev
    return base.replace(/\.(xMix|012)$/i, '') || fallback
  }
  return fallback
}
