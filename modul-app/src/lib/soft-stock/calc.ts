/**
 * Soft OUT tábla-egyenérték a quote_material_lines snapshotból.
 * Kanonikus egység: qty_sheets (lehet tört). Nyers charged_sqm-et tilos qty-ként tárolni.
 *
 * soft_out = boards_charged + (charged_sqm / board_area_m2)
 */

export type SoftOutMaterialLine = {
  sheetMaterialId: string
  boardGrainMm: number
  boardCrossMm: number
  boardsCharged: number
  chargedSqm: number
}

export function boardAreaM2(grainMm: number, crossMm: number): number | null {
  if (!(grainMm > 0) || !(crossMm > 0)) return null
  const a = (grainMm * crossMm) / 1_000_000
  return a > 0.05 ? a : null
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** Egy anyagsor → soft OUT tábla-egyenérték (0 ha érvénytelen / üres). */
export function softOutSheetsFromMaterialLine(line: SoftOutMaterialLine): number {
  const area = boardAreaM2(line.boardGrainMm, line.boardCrossMm)
  if (area == null) return 0
  const full = Math.max(0, Number(line.boardsCharged) || 0)
  const frac = Math.max(0, Number(line.chargedSqm) || 0) / area
  const qty = full + frac
  if (!(qty > 0)) return 0
  return round4(qty)
}

/** Quote sorok → sheet_material_id szerinti összevont soft OUT qty. */
export function aggregateSoftOutByMaterial(
  lines: SoftOutMaterialLine[]
): Map<string, number> {
  const map = new Map<string, number>()
  for (const line of lines) {
    const id = line.sheetMaterialId?.trim()
    if (!id) continue
    const q = softOutSheetsFromMaterialLine(line)
    if (!(q > 0)) continue
    map.set(id, round4((map.get(id) ?? 0) + q))
  }
  return map
}
