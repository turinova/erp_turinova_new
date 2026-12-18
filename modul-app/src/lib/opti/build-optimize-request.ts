import type { CutMachineProfile } from '@/lib/opti/machine-profile'
import { CUT_PROFILE_FIXED } from '@/lib/opti/machine-profile'
import { buildGyartasiSorok } from '@/lib/opti/gyartasi-sorok'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import type {
  MaterialData,
  OptimizationResult,
  SavosMaterialParams
} from '@/lib/opti/optimization-types'

export type OptiRunResult = {
  materials: OptimizationResult[]
  totalMetrics: {
    total_materials: number
    total_boards: number
    overall_waste_pct: number
    total_placed_count: number
    total_unplaced_count: number
    total_cut_length_mm: number
  }
}

/** Panelek → API materials (main-app Opti parity). Árajánlat / ensemble. */
export function buildOptimizeRequest(
  panels: OptiPanelDraft[],
  sheetMaterials: OptiSheetMaterialOption[]
): { materials: MaterialData[] } {
  const byMaterial = new Map<
    string,
    { material: OptiSheetMaterialOption; panels: OptiPanelDraft[] }
  >()

  for (const panel of panels) {
    const material = sheetMaterials.find((m) => m.id === panel.sheetMaterialId)
    if (!material) continue
    const existing = byMaterial.get(material.id)
    if (existing) existing.panels.push(panel)
    else byMaterial.set(material.id, { material, panels: [panel] })
  }

  const materials: MaterialData[] = []

  for (const { material, panels: group } of byMaterial.values()) {
    const parts = []
    for (const panel of group) {
      for (let i = 0; i < panel.quantity; i++) {
        parts.push({
          id: `${panel.id}-${i + 1}`,
          w_mm: panel.crossMm,
          h_mm: panel.grainMm,
          qty: 1,
          allow_rot_90: material.rotatable && !material.grain_direction,
          grain_locked: material.grain_direction
        })
      }
    }

    materials.push({
      id: material.id,
      name: material.name,
      parts,
      board: {
        w_mm: material.width_mm,
        h_mm: material.length_mm,
        trim_top_mm: material.trim_top_mm,
        trim_right_mm: material.trim_right_mm,
        trim_bottom_mm: material.trim_bottom_mm,
        trim_left_mm: material.trim_left_mm
      },
      params: {
        kerf_mm: material.kerf_mm || 3
      }
    })
  }

  return { materials }
}

/** Szabásterven anyagonként átállítható mezők (CURSOR 12.). */
export type SavosPlanMaterialOverride = {
  /** Alap / 10 / 0 / egyedi — csak ha nem alap. */
  szelezes?: number
  boardHMm?: number
  boardWMm?: number
  /** false: ki; true csak ha explicit bekapcsolták az alap helyett. Alap = kulcs hiányzik. */
  szelezesTablaert?: boolean
  allas?: 'vegyes' | 'fekvo'
  /** kotott → grain_locked; forgathato → allow_rot */
  szalirany?: 'kotott' | 'forgathato'
}

export type SavosOptimizeRequest = {
  materials: MaterialData[]
  algorithm: 'savos'
  idoMs: number
  vVagas: true
  szelezes: number
  maxForgatas: number
  maxForgatasTablaert: number
  maxUjraVagas: number
  maxSavMag: number
  maxProgramSor: number
  forgatasMm: number
  kisSzelezes: number
  jobbSzelezes: number
  allas: CutMachineProfile['allas']
  alloMm: number
}

/**
 * Szabástérkép / gyártás savos kérés.
 * Parts a keskenyekElokeszitese() eredményéből; kerf / szélezés / forgatás a gépprofilból.
 * Anyag-felülírások a `savos` objektumban (csak ami át van állítva).
 */
export function buildSavosOptimizeRequest(
  panels: OptiPanelDraft[],
  sheetMaterials: OptiSheetMaterialOption[],
  profile: CutMachineProfile,
  edgeMaterials?: OptiEdgeMaterialOption[],
  options?: {
    overridesByMaterialId?: Record<string, SavosPlanMaterialOverride>
    /** Csak ezeket az anyagokat tedd a kérésbe (újraszámolás egy anyagra). */
    onlyMaterialIds?: string[]
    /** Műhelyszabály alól kihagyott rendeléssor id-k. */
    csikokKihagy?: string[]
  }
): SavosOptimizeRequest {
  const csikok = {
    ...profile.csikok,
    ...(options?.csikokKihagy?.length
      ? { kihagy: options.csikokKihagy }
      : {})
  }
  const gyartasi = buildGyartasiSorok(panels, edgeMaterials, csikok)
  const panelById = new Map(panels.map((p) => [p.id, p] as const))
  const byMaterial = new Map<
    string,
    {
      material: OptiSheetMaterialOption
      parts: MaterialData['parts']
    }
  >()

  for (const sor of gyartasi) {
    const panel = panelById.get(sor.forrasPanelId)
    if (!panel) continue
    const material = sheetMaterials.find((m) => m.id === panel.sheetMaterialId)
    if (!material) continue
    if (
      options?.onlyMaterialIds &&
      !options.onlyMaterialIds.includes(material.id)
    ) {
      continue
    }
    let bucket = byMaterial.get(material.id)
    if (!bucket) {
      bucket = { material, parts: [] }
      byMaterial.set(material.id, bucket)
    }
    const ov = options?.overridesByMaterialId?.[material.id]
    let allowRot = material.rotatable && !material.grain_direction
    let grainLocked = material.grain_direction
    if (ov?.szalirany === 'kotott') {
      allowRot = false
      grainLocked = true
    } else if (ov?.szalirany === 'forgathato') {
      allowRot = true
      grainLocked = false
    }
    bucket.parts.push({
      id: sor.id,
      w_mm: sor.szel,
      h_mm: sor.hossz,
      qty: sor.db,
      allow_rot_90: allowRot,
      grain_locked: grainLocked
    })
  }

  const materials: MaterialData[] = []
  for (const { material, parts } of byMaterial.values()) {
    if (!parts.length) continue
    const ov = options?.overridesByMaterialId?.[material.id] ?? {}
    const boardH = ov.boardHMm ?? material.length_mm
    const boardW = ov.boardWMm ?? material.width_mm

    const savos: SavosMaterialParams = {}
    if (ov.szelezes !== undefined) savos.szelezes = ov.szelezes
    if (ov.szelezesTablaert !== undefined) {
      savos.szelezesTablaert = ov.szelezesTablaert
    }
    if (ov.allas !== undefined) savos.allas = ov.allas

    materials.push({
      id: material.id,
      name: material.name,
      parts,
      board: {
        w_mm: boardW,
        h_mm: boardH,
        trim_top_mm: 0,
        trim_right_mm: 0,
        trim_bottom_mm: profile.trimMm,
        trim_left_mm: profile.trimMm
      },
      params: {
        kerf_mm: profile.kerfMm
      },
      ...(Object.keys(savos).length ? { savos } : {})
    })
  }

  return {
    materials,
    algorithm: 'savos',
    idoMs: CUT_PROFILE_FIXED.idoMs,
    vVagas: true,
    szelezes: profile.trimMm,
    maxForgatas: profile.maxForgatas,
    maxForgatasTablaert: profile.maxForgatasTablaert,
    maxUjraVagas: profile.maxUjraVagas,
    maxSavMag: profile.maxSavMag,
    maxProgramSor: profile.maxProgramSor,
    forgatasMm: CUT_PROFILE_FIXED.forgatasMm,
    kisSzelezes: profile.kisSzelezesMm,
    jobbSzelezes: profile.jobbSzelezesMm,
    allas: profile.allas,
    alloMm: CUT_PROFILE_FIXED.alloMm
  }
}

/** Összefoglaló szöveg az anyag neve mellett. */
export function describeMaterialOverride(
  ov: SavosPlanMaterialOverride | undefined,
  defaults: { trimMm: number; lengthMm: number; widthMm: number }
): string | null {
  if (!ov) return null
  const parts: string[] = []
  if (ov.szelezes !== undefined) {
    if (ov.szelezes === 0) parts.push('szélezés nélkül')
    else if (ov.szelezes === 10) parts.push('szélezés 10 mm')
    else if (ov.szelezes !== defaults.trimMm) {
      parts.push(`szélezés ${ov.szelezes} mm`)
    }
  }
  if (
    ov.boardHMm !== undefined &&
    ov.boardWMm !== undefined &&
    (ov.boardHMm !== defaults.lengthMm || ov.boardWMm !== defaults.widthMm)
  ) {
    parts.push(`${ov.boardHMm} × ${ov.boardWMm}`)
  }
  if (ov.szelezesTablaert === false) {
    parts.push('nincs táblaspórolós szélezés')
  }
  if (ov.allas === 'fekvo') parts.push('csak fekvő')
  else if (ov.allas === 'vegyes') parts.push('vegyes állás')
  if (ov.szalirany === 'kotott') parts.push('kötött szál')
  else if (ov.szalirany === 'forgathato') parts.push('forgatható')
  return parts.length ? parts.join(' · ') : null
}

export function summarizeOptimizeResults(
  results: OptimizationResult[]
): OptiRunResult {
  let totalBoards = 0
  let totalBoardArea = 0
  let totalUsed = 0
  let placed = 0
  let unplaced = 0
  let cut = 0

  for (const r of results) {
    totalBoards += r.metrics.boards_used
    totalBoardArea += r.metrics.board_area_mm2
    totalUsed += r.metrics.used_area_mm2
    placed += r.metrics.placed_count
    unplaced += r.metrics.unplaced_count
    cut += r.metrics.total_cut_length_mm
  }

  return {
    materials: results,
    totalMetrics: {
      total_materials: results.length,
      total_boards: totalBoards,
      overall_waste_pct:
        totalBoardArea > 0
          ? Math.round(
              ((totalBoardArea - totalUsed) / totalBoardArea) * 10000
            ) / 100
          : 0,
      total_placed_count: placed,
      total_unplaced_count: unplaced,
      total_cut_length_mm: cut
    }
  }
}
