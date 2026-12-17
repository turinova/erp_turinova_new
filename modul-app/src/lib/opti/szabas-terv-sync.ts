/**
 * Kézi szerkesztés: AnyagTerv → placements / metrikák a szabástérkép állapothoz.
 * Nem ment DB-be, nem futtat optimalizálót.
 */

import { elhelyez, type AnyagTerv, type Beallitas } from '@/lib/opti/engine/szabasterkep'
import type { OptimizationResult, Placement } from '@/lib/opti/optimization-types'
import type { SzabasMaterialPlan } from '@/lib/opti/szabas-plan'

export function anyagTervFromPlan(mat: SzabasMaterialPlan): AnyagTerv {
  return { tablak: mat.terv, varakozo: [] }
}

/** Savos-adapterrel azonos Y-konvenczió a megjelenítéshez. */
export function placementsFromAnyagTerv(
  anyag: AnyagTerv,
  beallitas: Beallitas
): Placement[] {
  const placements: Placement[] = []
  anyag.tablak.forEach((tabla, i) => {
    const rajz = elhelyez(tabla, beallitas)
    for (const d of rajz.darabok) {
      placements.push(
        tabla.allo
          ? {
              id: d.id,
              x_mm: d.y,
              y_mm: beallitas.szel - d.x - d.szel,
              w_mm: d.mag,
              h_mm: d.szel,
              rot_deg: 0,
              board_id: i + 1
            }
          : {
              id: d.id,
              x_mm: d.x,
              y_mm: beallitas.szel - d.y - d.mag,
              w_mm: d.szel,
              h_mm: d.mag,
              rot_deg: 0,
              board_id: i + 1
            }
      )
    }
  })
  return placements
}

export function syncMaterialPlanFromAnyagTerv(
  mat: SzabasMaterialPlan,
  anyag: AnyagTerv
): SzabasMaterialPlan {
  const placements = placementsFromAnyagTerv(anyag, mat.beallitas)
  const board_cut_lengths: Record<number, number> = {}
  let used = 0
  let cut = 0
  anyag.tablak.forEach((tabla, i) => {
    const rajz = elhelyez(tabla, mat.beallitas)
    board_cut_lengths[i + 1] = rajz.vagasM * 1000
    cut += rajz.vagasM * 1000
    for (const d of rajz.darabok) used += d.szel * d.mag
  })
  const boardArea =
    mat.beallitas.hossz * mat.beallitas.szel * Math.max(anyag.tablak.length, 1)
  const result: OptimizationResult = {
    ...mat.result,
    placements,
    metrics: {
      ...mat.result.metrics,
      used_area_mm2: used,
      board_area_mm2: boardArea,
      waste_pct: boardArea
        ? Math.round(((boardArea - used) / boardArea) * 10000) / 100
        : 0,
      placed_count: placements.length,
      boards_used: anyag.tablak.length,
      total_cut_length_mm: cut
    },
    board_cut_lengths
  }
  return {
    ...mat,
    terv: anyag.tablak,
    result
  }
}
