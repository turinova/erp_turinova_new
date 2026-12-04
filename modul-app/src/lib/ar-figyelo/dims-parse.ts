import { normalizeDescKey } from '@/lib/ar-figyelo/engine'
import type { ParsedDims } from '@/lib/ar-figyelo/types'

function num(raw: string): number {
  return Number(raw.replace(',', '.'))
}

function toMmFromMeters(m: number): number {
  return Math.round(m * 1000)
}

/**
 * Számla tétel szövegéből vastagság / L×W / profil méretek.
 * ER-FA: 2800*2070*18 · Fa-Feri/Forest: 2800x2070x18mm
 */
export function parseDimsFromDescription(
  description: string | null | undefined
): ParsedDims {
  const raw = (description ?? '').trim()
  const lower = normalizeDescKey(raw)
  let thicknessMm: number | null = null
  let lengthMm: number | null = null
  let widthMm: number | null = null

  // 2800*2070*18 / 2800x2070x18 / 2800×2070×18 (opcionális mm)
  const triple = raw.match(
    /(\d{3,5})\s*[x×*]\s*(\d{3,5})\s*[x×*]\s*(\d{1,2}(?:[.,]\d)?)\s*(?:mm)?/i
  )
  if (triple) {
    const a = Number(triple[1])
    const b = Number(triple[2])
    const t = num(triple[3])
    lengthMm = Math.max(a, b)
    widthMm = Math.min(a, b)
    if (t > 0 && t <= 100) thicknessMm = t
  }

  // 2800x2070 / 2800×2070 / 2800*2070 (2 dim)
  if (lengthMm == null) {
    const boardPx = raw.match(
      /(\d{3,5})\s*[x×*]\s*(\d{3,5})(?:\s*mm)?/i
    )
    if (boardPx) {
      const a = Number(boardPx[1])
      const b = Number(boardPx[2])
      lengthMm = Math.max(a, b)
      widthMm = Math.min(a, b)
    }
  }

  // 2,8x2,07 m / 2.8 × 2.07
  if (lengthMm == null) {
    const boardM = raw.match(
      /(\d+[.,]\d+)\s*[x×*]\s*(\d+[.,]\d+)\s*m\b/i
    )
    if (boardM) {
      const a = toMmFromMeters(num(boardM[1]))
      const b = toMmFromMeters(num(boardM[2]))
      lengthMm = Math.max(a, b)
      widthMm = Math.min(a, b)
    }
  }

  // vastagság: 18mm, 18 mm, d18
  if (thicknessMm == null) {
    const thMm = raw.match(/\b(\d{1,2}(?:[.,]\d)?)\s*mm\b/i)
    if (thMm) {
      const t = num(thMm[1])
      if (t > 0 && t <= 100) thicknessMm = t
    }
  }
  if (thicknessMm == null) {
    const dTh = raw.match(/\bd\s*(\d{1,2}(?:[.,]\d)?)\b/i)
    if (dTh) {
      const t = num(dTh[1])
      if (t > 0 && t <= 100) thicknessMm = t
    }
  }

  // linear profil 22x1 / 23/0,4 — csak ha nincs tábla L×W
  if (lengthMm == null && widthMm == null) {
    const prof = raw.match(
      /\b(\d{1,2})\s*[x×/]\s*(\d+(?:[.,]\d)?)\s*(?:mm)?\b/i
    )
    if (prof) {
      widthMm = Number(prof[1])
      thicknessMm = thicknessMm ?? num(prof[2])
    }
  }

  // hossz fm: 2,8 m (egyedül)
  if (lengthMm == null) {
    const lenM = raw.match(/\b(\d+[.,]\d+)\s*m\b/i)
    if (lenM) {
      const m = num(lenM[1])
      if (m >= 0.5 && m <= 6) lengthMm = toMmFromMeters(m)
    }
  }

  const tokens = lower
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)

  let kindHint: ParsedDims['kindHint'] = null
  if (
    /\b(munkalap|hatfal|hátfal|falipanel)\b/.test(lower) ||
    (lengthMm != null &&
      widthMm != null &&
      Math.max(lengthMm, widthMm) >= 3500 &&
      Math.min(lengthMm, widthMm) <= 700)
  ) {
    kindHint = 'linear'
  } else if (
    /\b(tabla|tablas|lap|bútorlap|butorlap|lemez|hdf|mdf|forgacs|forgácslap)\b/.test(
      lower
    )
  ) {
    kindHint = 'sheet'
  } else if (
    /\b(szalag|profil|rud|rúd|foganty|fogantyu|pánt|pant)\b/.test(lower)
  ) {
    kindHint = 'linear'
  } else if (
    lengthMm != null &&
    widthMm != null &&
    lengthMm >= 1000 &&
    widthMm >= 1000
  ) {
    kindHint = 'sheet'
  }

  return { thicknessMm, lengthMm, widthMm, tokens, kindHint }
}

export function formatParsedDims(d: ParsedDims): string {
  const parts: string[] = []
  if (d.thicknessMm != null) parts.push(`${d.thicknessMm} mm`)
  if (d.lengthMm != null && d.widthMm != null) {
    parts.push(`${d.lengthMm}×${d.widthMm}`)
  } else if (d.lengthMm != null) {
    parts.push(`${d.lengthMm} mm`)
  } else if (d.widthMm != null && d.thicknessMm == null) {
    parts.push(`szé. ${d.widthMm}`)
  }
  return parts.join(' · ') || '—'
}

export function formatMaterialDims(m: {
  lengthMm: number | null
  widthMm: number | null
  thicknessMm: number | null
}): string {
  const parts: string[] = []
  if (m.thicknessMm != null) parts.push(`${m.thicknessMm} mm`)
  if (m.lengthMm != null && m.widthMm != null) {
    parts.push(`${m.lengthMm}×${m.widthMm}`)
  } else if (m.lengthMm != null) {
    parts.push(`${m.lengthMm} mm`)
  }
  return parts.join(' · ') || '—'
}
