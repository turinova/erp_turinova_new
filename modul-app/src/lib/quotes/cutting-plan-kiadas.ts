/**
 * Kiadás: előzmény + export a snapshotból (nem a képernyőről).
 */

import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { Munkalap } from '@/lib/opti/engine/munkalap'
import {
  gepfajlNev,
  gepfajlZipNev,
  resolveGepfajlNevForKiadas,
  type GepfajlMeta
} from '@/lib/opti/gepfajl-nev'
import type { MunkalapAtvetel } from '@/lib/opti/munkalap-atvetel'
import type { OptiSheetMaterialOption } from '@/lib/opti/queries'
import {
  classifyExportPath,
  exportFileBaseName,
  type SentExportFileEntry
} from '@/lib/opti/machine-folder-send'
import {
  CimkeEdgeError,
  exportMachineFilesFromPlan,
  type ExportFile,
  type SzabasSavedPlan
} from '@/lib/opti/szabas-plan'
import { checkPlanEmbed } from '@/lib/quotes/cutting-plan-embed'

export type CuttingPlanKiadasRow = {
  id: string
  plan_id: string
  kiadas: number
  tartalom_hash: string
  plan: SzabasSavedPlan
  csoportok: Record<string, Csoport[]>
  motor_verzio: string
  panels_fingerprint: string
  kiadta: string | null
  kiadta_name?: string | null
  kiadva: string
  /** false = lista lean sor, print/send előtt snapshot kell. */
  snapshotLoaded?: boolean
}

export function assertPlanReadyForKiadas(plan: SzabasSavedPlan): string | null {
  const r = checkPlanEmbed(plan)
  return r.ok ? null : r.message
}

/** Munkalap a kiadott snapshotból. */
export function munkalapFromKiadasSnapshot(
  row: CuttingPlanKiadasRow,
  opts?: {
    cegLogo?: string | null
    turinovaLogo?: string | null
    fajlnev?: string
    ervenytelen?: boolean
    nyomtatva?: string
    /** Élő rendelési vonalkód — ha a snapshot üres, ebből. */
    vonalkodFallback?: string | null
    /** Élő ügyfél telefon — ha a snapshot fejlécéből hiányzik. */
    vevoTelefonFallback?: string | null
    /** Élő ügyfél e-mail — ha a snapshot fejlécéből hiányzik. */
    vevoEmailFallback?: string | null
    /** Élő cégadat a vevői példány átvételi blokkjához. */
    atvetel?: MunkalapAtvetel | null
  }
): Munkalap {
  const p = row.plan
  const fej = p.munkalap
  if (!fej) throw new Error('A kiadott tervben nincs munkalap fejléc.')
  const anyagok = p.materials
    .filter((m) => m.terv.length && m.adat)
    .map((m) => ({
      nev: m.material_name,
      anyagId: m.material_id,
      vastagsag: m.vastagsagMm ?? 18,
      terv: m.terv,
      beallitas: m.beallitas,
      adat: m.adat!,
      ...(m.szelezesselSporolt
        ? { szelezesselSporolt: m.szelezesselSporolt }
        : {}),
      ...(m.boardsCharged != null ? { boardsCharged: m.boardsCharged } : {}),
      ...(m.chargedSqm != null ? { chargedSqm: m.chargedSqm } : {}),
      ...(m.wasteMulti != null ? { wasteMulti: m.wasteMulti } : {})
    }))
  if (!anyagok.length) throw new Error('Üres kiadott terv — nincs mit nyomtatni.')
  const vonalkod =
    (fej.vonalkod || '').trim() || (opts?.vonalkodFallback || '').trim()
  if (!vonalkod) {
    throw new Error('Nincs rendelési vonalkód — munkalap nem nyomtatható.')
  }
  const vevoTelefon =
    (fej.vevoTelefon || '').trim() ||
    (opts?.vevoTelefonFallback || '').trim() ||
    undefined
  const vevoEmail =
    (fej.vevoEmail || '').trim() ||
    (opts?.vevoEmailFallback || '').trim() ||
    undefined
  return {
    vevo: fej.vevo,
    munka: fej.munka,
    vevoTelefon,
    vevoEmail,
    rendeles: fej.rendeles,
    vonalkod,
    gep: fej.gep,
    gyartas: fej.gyartas,
    kiadas: row.kiadas,
    nyomtatva: opts?.nyomtatva ?? new Date().toLocaleDateString('hu-HU'),
    ervenytelen: opts?.ervenytelen || undefined,
    cegLogo: opts?.cegLogo || undefined,
    cegNev: fej.cegNev,
    turinovaLogo: opts?.turinovaLogo || undefined,
    fajlnev: opts?.fajlnev,
    elzarok: fej.elzarok,
    atvetel: opts?.atvetel || undefined,
    ...(fej.bruttoOsszesen != null ? { bruttoOsszesen: fej.bruttoOsszesen } : {}),
    ...(fej.szolgaltatasok != null ? { szolgaltatasok: fej.szolgaltatasok } : {}),
    anyagok
  }
}

function resolveNevForKiadasMaterial(
  plan: SzabasSavedPlan,
  materialId: string,
  kiadas: number,
  sheetMaterials: OptiSheetMaterialOption[]
): { nev: string; meta: GepfajlMeta } {
  const mat = plan.materials.find((m) => m.material_id === materialId)
  if (!mat) throw new Error('Nincs anyag a kiadott tervben.')
  const fej = plan.munkalap
  if (!fej) throw new Error('Nincs munkalap fejléc.')
  const sheet = sheetMaterials.find((s) => s.id === materialId)
  const tablaDb = Math.max(1, mat.terv.length)
  return resolveGepfajlNevForKiadas(
    mat.gepfajl,
    kiadas,
    () =>
      gepfajlNev({
        vevo: fej.vevo,
        productionDate: fej.gyartasIso ?? null,
        orderNumber: fej.rendeles.startsWith('O-') ? fej.rendeles : null,
        quoteNumber: fej.rendeles,
        anyagKod: sheet?.machine_code || sheet?.name || mat.material_name,
        vastagsagMm: mat.vastagsagMm ?? sheet?.thickness_mm ?? 18,
        tablaDb
      }),
    tablaDb
  )
}

/** Gépfájl a kiadott sorból. Régebbi kiadásnál tilos. */
export function exportMachineFilesFromKiadas(input: {
  row: CuttingPlanKiadasRow
  latestKiadas: number
  materialId?: string
  sheetMaterials: OptiSheetMaterialOption[]
}): {
  files: ExportFile[]
  warnings: string[]
  zipBase?: string
  metas: { materialId: string; meta: GepfajlMeta }[]
} {
  if (input.row.kiadas < input.latestKiadas) {
    throw new Error(
      'ÉRVÉNYTELEN, van újabb kiadás — gépfájl nem tölthető le.'
    )
  }
  const plan = input.row.plan
  const fej = plan.munkalap
  if (!fej) throw new Error('A kiadott tervben nincs munkalap fejléc.')
  if (plan.profile.exportFormat !== 'gabbiani' && plan.profile.exportFormat !== 'sigma') {
    throw new Error('Ehhez a géphez nem készül gépfájl.')
  }

  const customerName = fej.vevo
  const quoteNumber = fej.rendeles
  const orderNumber = fej.rendeles.startsWith('O-') ? fej.rendeles : null
  const productionDate = fej.gyartasIso ?? null

  const materialIds = input.materialId
    ? [input.materialId]
    : plan.materials.filter((m) => m.terv.length).map((m) => m.material_id)

  const files: ExportFile[] = []
  const warnings: string[] = []
  const metas: { materialId: string; meta: GepfajlMeta }[] = []
  let zipBase: string | undefined

  for (const materialId of materialIds) {
    const resolved = resolveNevForKiadasMaterial(
      plan,
      materialId,
      input.row.kiadas,
      input.sheetMaterials
    )
    let one: ReturnType<typeof exportMachineFilesFromPlan>
    try {
      one = exportMachineFilesFromPlan({
        plan,
        machineId: plan.machineId,
        materialId,
        panels: [],
        sheetMaterials: input.sheetMaterials,
        customerName,
        quoteNumber,
        orderNumber,
        productionDate,
        edgeMaterials: [],
        munkaNev: resolved.nev,
        gepfajlMeta: resolved.meta
      })
    } catch (e) {
      // Egy anyag címkehibája ne állítsa meg a többit (Összes anyag / Kiküldés).
      if (e instanceof CimkeEdgeError) {
        const mat = plan.materials.find((m) => m.material_id === materialId)
        warnings.push(
          `${mat?.material_name ?? materialId}: ${e.message}`
        )
        if (input.materialId) throw e
        continue
      }
      throw e
    }
    files.push(...one.files)
    warnings.push(...one.warnings)
    metas.push({ materialId, meta: resolved.meta })
    if (!zipBase && one.zipBase) zipBase = one.zipBase
  }

  if (!files.length) {
    throw new Error(
      warnings[0] ?? 'Üres terv — nincs mit exportálni.'
    )
  }

  if (!zipBase && files.length) {
    zipBase = gepfajlZipNev(
      resolveNevForKiadasMaterial(
        plan,
        materialIds[0]!,
        input.row.kiadas,
        input.sheetMaterials
      ).nev,
      plan.profile.exportFormat
    )
  }

  return { files, warnings: [...new Set(warnings)], zipBase, metas }
}

/**
 * Pontos kiküldött fájlnevek egy (akár nem legfrissebb) kiadás snapshotból.
 * Nem ellenőrzi a latestKiadas-t — régi gép cleanup-hoz.
 */
export function listSentExportEntriesFromKiadas(
  row: CuttingPlanKiadasRow,
  sheetMaterials: OptiSheetMaterialOption[] = []
): SentExportFileEntry[] {
  const { files } = exportMachineFilesFromKiadas({
    row,
    latestKiadas: row.kiadas,
    sheetMaterials
  })
  const out: SentExportFileEntry[] = []
  for (const f of files) {
    const role = classifyExportPath(f.nev)
    if (!role) continue
    const name = exportFileBaseName(f.nev).trim()
    if (!name) continue
    out.push({ name, role })
  }
  return out
}
