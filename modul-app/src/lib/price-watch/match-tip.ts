import { dekorFromMaterialCode, dekorFromLinearName, dekorKey } from '@/lib/ar-figyelo/dekor-key'
import type { MaterialKind } from '@/lib/price-watch/types'

export type TipCandidate = {
  kind: MaterialKind
  id: string
  name: string
  machineCode?: string | null
  lengthMm: number
  widthMm: number
  thicknessMm: number | null
}

export type TipScore = {
  material: TipCandidate
  score: number
  level: 'sure' | 'maybe' | 'none'
  matches: { decor: boolean; thickness: boolean; size: boolean }
  miss: string[]
}

/**
 * Dekor + vastagság + L×W pontozás (AI nélkül).
 * ≥90 sure · 50–89 maybe · <50 none
 */
export function scoreTip(
  invoice: {
    kind: MaterialKind
    decor: string | null
    lengthMm: number | null
    widthMm: number | null
    thicknessMm: number | null
  },
  material: TipCandidate
): TipScore {
  if (material.kind !== invoice.kind) {
    return {
      material,
      score: 0,
      level: 'none',
      matches: { decor: false, thickness: false, size: false },
      miss: ['fajta nem egyezik']
    }
  }

  let score = 0
  const miss: string[] = []
  const matches = { decor: false, thickness: false, size: false }

  const invDecor = invoice.decor ? dekorKey(invoice.decor) : ''
  const matDecor =
    material.kind === 'linear'
      ? dekorFromLinearName(material.name, material.widthMm) ||
        dekorFromMaterialCode(material.machineCode, material.thicknessMm)
      : dekorFromMaterialCode(material.machineCode ?? material.name, material.thicknessMm)

  if (invDecor && matDecor && invDecor === matDecor) {
    score += 50
    matches.decor = true
  } else if (invDecor) {
    miss.push(`dekor: ${invoice.decor} / ${material.machineCode || material.name}`)
  }

  if (invoice.thicknessMm != null && material.thicknessMm != null) {
    if (Math.abs(invoice.thicknessMm - material.thicknessMm) <= 1) {
      score += 20
      matches.thickness = true
    } else {
      miss.push(`vastagság: ${invoice.thicknessMm} / ${material.thicknessMm} mm`)
    }
  }

  if (invoice.lengthMm != null && invoice.widthMm != null) {
    const iMax = Math.max(invoice.lengthMm, invoice.widthMm)
    const iMin = Math.min(invoice.lengthMm, invoice.widthMm)
    const mMax = Math.max(material.lengthMm, material.widthMm)
    const mMin = Math.min(material.lengthMm, material.widthMm)
    if (Math.abs(iMax - mMax) <= 10 && Math.abs(iMin - mMin) <= 10) {
      score += 30
      matches.size = true
    } else {
      miss.push(`méret: ${iMax}×${iMin} / ${mMax}×${mMin}`)
    }
  }

  const level = score >= 90 ? 'sure' : score >= 50 ? 'maybe' : 'none'
  return { material, score, level, matches, miss }
}

/** Katalógusból a legjobb tipp (fajta egyezés kötelező). */
export function bestTip(
  invoice: {
    kind: MaterialKind
    decor: string | null
    lengthMm: number | null
    widthMm: number | null
    thicknessMm: number | null
  },
  catalog: TipCandidate[]
): TipScore | null {
  let best: TipScore | null = null
  for (const m of catalog) {
    if (m.kind !== invoice.kind) continue
    const s = scoreTip(invoice, m)
    if (!best || s.score > best.score) best = s
  }
  if (!best || best.level === 'none') return null
  return best
}
