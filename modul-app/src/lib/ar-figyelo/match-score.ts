import { normalizeDescKey } from '@/lib/ar-figyelo/engine'
import { formatMaterialDims } from '@/lib/ar-figyelo/dims-parse'
import {
  dekorMatchKind,
  extractBrandHints,
  extractDekorCandidates
} from '@/lib/ar-figyelo/dekor-key'
import type { AiMatchCandidate, ParsedDims } from '@/lib/ar-figyelo/types'

export type ScoreableMaterial = {
  id: string
  kind: 'sheet' | 'linear' | 'accessory'
  name: string
  machineCode?: string | null
  sku?: string | null
  lengthMm: number | null
  widthMm: number | null
  thicknessMm: number | null
  manufacturerName?: string | null
}

function near(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol
}

function tokenOverlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0
  const setB = new Set(b)
  let hit = 0
  for (const t of a) if (setB.has(t)) hit += 1
  return hit / Math.max(a.length, setB.size)
}

export function scoreMaterialMatch(input: {
  description: string | null
  productCodes: string[]
  dims: ParsedDims
  material: ScoreableMaterial
}): { confidence: number; reason: string } {
  const { dims, material } = input
  let score = 0
  const reasons: string[] = []

  const codes = input.productCodes
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)

  // Forest / termék: exact SKU → rules high certainty (LLM nélkül)
  if (material.kind === 'accessory') {
    const sku = (material.sku ?? material.machineCode ?? '')
      .trim()
      .toLowerCase()
    if (sku && codes.some((c) => c === sku)) {
      return { confidence: 0.96, reason: 'SKU egyezés' }
    }
    const nameTok = normalizeDescKey(material.name)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2)
    const ov = tokenOverlap(dims.tokens, nameTok)
    if (ov >= 0.35) {
      return {
        confidence: Math.min(0.55, Math.round(ov * 0.7 * 1000) / 1000),
        reason: 'név egyezés'
      }
    }
    return { confidence: 0, reason: 'gyenge egyezés' }
  }

  const invoiceKeys = extractDekorCandidates({
    description: input.description,
    productCodes: input.productCodes
  })
  const dekor = dekorMatchKind(invoiceKeys, material)
  if (dekor === 'exact') {
    score += 0.55
    reasons.push('dekor / gépkód')
  } else if (dekor === 'base') {
    score += 0.4
    reasons.push('alapdekor')
  } else {
    // legacy: raw product code vs machine_code
    const mc = (material.machineCode ?? '').trim().toLowerCase()
    if (mc && codes.some((c) => c === mc || c.includes(mc) || mc.includes(c))) {
      score += 0.45
      reasons.push('cikkszám egyezés')
    }
  }

  if (
    dims.thicknessMm != null &&
    material.thicknessMm != null &&
    near(dims.thicknessMm, material.thicknessMm, 1)
  ) {
    score += 0.2
    reasons.push(`${material.thicknessMm} mm vastagság`)
  }

  if (material.kind === 'sheet') {
    if (
      dims.lengthMm != null &&
      dims.widthMm != null &&
      material.lengthMm != null &&
      material.widthMm != null
    ) {
      const dMax = Math.max(dims.lengthMm, dims.widthMm)
      const dMin = Math.min(dims.lengthMm, dims.widthMm)
      const mMax = Math.max(material.lengthMm, material.widthMm)
      const mMin = Math.min(material.lengthMm, material.widthMm)
      if (near(dMax, mMax, 10) && near(dMin, mMin, 10)) {
        score += 0.2
        reasons.push(`${mMax}×${mMin} tábla`)
      }
    }
  } else {
    if (
      dims.widthMm != null &&
      material.widthMm != null &&
      near(dims.widthMm, material.widthMm, 1)
    ) {
      score += 0.15
      reasons.push(`szé. ${material.widthMm}`)
    }
  }

  const nameTok = normalizeDescKey(material.name)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2)
  const ov = tokenOverlap(dims.tokens, nameTok)
  if (ov >= 0.25) {
    score += Math.min(0.12, ov * 0.2)
    reasons.push('név egyezés')
  }

  const mfr = normalizeDescKey(material.manufacturerName ?? '')
  const desc = normalizeDescKey(input.description ?? '')
  const brands = extractBrandHints(input.description)
  if (mfr.length >= 3 && desc.includes(mfr)) {
    score += 0.08
    reasons.push('gyártó')
  } else if (mfr && brands.some((b) => mfr.includes(b))) {
    score += 0.08
    reasons.push('márka')
  }

  if (dims.kindHint && dims.kindHint !== material.kind) {
    score -= 0.25
    reasons.push('típus eltérés')
  }

  // Egyértelmű offline-stílus: pontos dekor + vastagság → magas certainty
  if (
    dekor === 'exact' &&
    dims.thicknessMm != null &&
    material.thicknessMm != null &&
    near(dims.thicknessMm, material.thicknessMm, 1)
  ) {
    score = Math.max(score, 0.9)
  }

  const confidence = Math.max(0, Math.min(1, Math.round(score * 1000) / 1000))
  const reason =
    reasons.length > 0
      ? reasons.slice(0, 3).join(' · ')
      : 'gyenge egyezés'

  return { confidence, reason }
}

export function rankMaterials(
  input: {
    description: string | null
    productCodes: string[]
    dims: ParsedDims
  },
  materials: ScoreableMaterial[]
): AiMatchCandidate[] {
  return materials
    .map((m) => {
      const { confidence, reason } = scoreMaterialMatch({
        ...input,
        material: m
      })
      return {
        id: m.id,
        kind: m.kind,
        name: m.name,
        machineCode: m.machineCode,
        sku: m.sku,
        lengthMm: m.lengthMm,
        widthMm: m.widthMm,
        thicknessMm: m.thicknessMm,
        manufacturerName: m.manufacturerName,
        confidence,
        reason,
        dimsHint:
          m.kind === 'accessory'
            ? m.sku || null
            : formatMaterialDims(m)
      } satisfies AiMatchCandidate
    })
    .filter((c) => c.confidence >= 0.2)
    .sort((a, b) => b.confidence - a.confidence)
}
