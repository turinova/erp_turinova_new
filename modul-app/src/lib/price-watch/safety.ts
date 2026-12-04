import { PRICE_DELTA_EPS_PCT } from '@/lib/price-watch/types'

export type SafetyDecision =
  | { action: 'ignore'; reason: 'eps' }
  | { action: 'suspect'; reason: 'outlier' | 'size_mismatch'; detail: string }
  | { action: 'propose'; confirmedByPrevious: boolean }

export function decideSafety(input: {
  deltaPct: number | null
  outlierPct: number
  /** Számla méret vs törzs. */
  sizeOk: boolean
  sizeDetail?: string
  /** Ugyanaz az ár (±1%) az előző számlán is. */
  confirmedByPrevious: boolean
}): SafetyDecision {
  if (!input.sizeOk) {
    return {
      action: 'suspect',
      reason: 'size_mismatch',
      detail: input.sizeDetail ?? 'A számlán lévő méret nem egyezik a törzzsel.'
    }
  }
  if (input.deltaPct == null) {
    // Nincs régi ár → új beszerzési ár, pending (nem suspect)
    return { action: 'propose', confirmedByPrevious: false }
  }
  if (Math.abs(input.deltaPct) < PRICE_DELTA_EPS_PCT) {
    return { action: 'ignore', reason: 'eps' }
  }
  if (Math.abs(input.deltaPct) > input.outlierPct) {
    return {
      action: 'suspect',
      reason: 'outlier',
      detail: `${input.deltaPct > 0 ? '+' : ''}${input.deltaPct}% — egyszeri kedvezmény vagy elírás lehet.`
    }
  }
  return {
    action: 'propose',
    confirmedByPrevious: input.confirmedByPrevious
  }
}

/** Méret összevetés: L/W ±10 mm, vastagság ±1 mm. */
export function sizesMatch(input: {
  invoice: { lengthMm: number | null; widthMm: number | null; thicknessMm: number | null }
  material: { lengthMm: number; widthMm: number; thicknessMm: number | null }
}): { ok: boolean; detail?: string } {
  const a = input.invoice
  const b = input.material
  if (a.thicknessMm != null && b.thicknessMm != null) {
    if (Math.abs(a.thicknessMm - b.thicknessMm) > 1) {
      return {
        ok: false,
        detail: `Vastagság eltér: számla ${a.thicknessMm} mm / törzs ${b.thicknessMm} mm.`
      }
    }
  }
  if (a.lengthMm != null && a.widthMm != null) {
    const iMax = Math.max(a.lengthMm, a.widthMm)
    const iMin = Math.min(a.lengthMm, a.widthMm)
    const mMax = Math.max(b.lengthMm, b.widthMm)
    const mMin = Math.min(b.lengthMm, b.widthMm)
    if (Math.abs(iMax - mMax) > 10 || Math.abs(iMin - mMin) > 10) {
      return {
        ok: false,
        detail: `Méret eltér: számla ${iMax}×${iMin} / törzs ${mMax}×${mMin}.`
      }
    }
  }
  return { ok: true }
}

export function pricesNear(a: number, b: number, tolPct = 1): boolean {
  if (!(a > 0) || !(b > 0)) return false
  return Math.abs(a - b) / a * 100 <= tolPct
}
