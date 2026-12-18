/** Szabástérkép visual tokens (Claude design) — UI only. */

export const SZABAS = {
  surface: '#FFFFFF',
  canvasBg: '#E9ECEC',
  border: '#CDD3D3',
  borderStrong: '#AEB6B8',
  waitingBg: '#F4F6F6',
  text: '#15181A',
  textSize: '#1B1F22',
  textSecondary: '#4A5156',
  textMuted: '#697177',
  select: '#2F5FD0',
  selectSoft: '#DCE6FB',
  fit: '#0B7A54',
  fitText: '#0B6B4A',
  noFit: '#B8330E',
  grow: '#A3330F',
  /** Táblatest / fűrészrés háttér — ne legyen azonos a szélezéssel. */
  board: '#8B949A',
  /** Első + hátsó szélezés (sötétebb, egyértelmű). */
  szelezes: '#515B61',
  remnant: '#CDEBDB',
  remnantText: '#0A5A3C',
  waste: '#D3D9D9',
  grain: '#7A4E1D',
  grainLabel: '#6B4216',
  pieceWhite: '#FFFFFF'
} as const

/** Claude 8 — no strong blue/green/red. */
export const SZABAS_PIECE_COLORS = [
  '#FBE7A1',
  '#DDD0F2',
  '#FAD4B4',
  '#C9D6E6',
  '#F3CEDD',
  '#E6DCC9',
  '#E9C9C1',
  '#E9E6B3'
] as const

/** Label key: hossz × szél (order grain × cross). */
export function meretSzinek(kulcsok: string[]): Record<string, string> {
  const db = new Map<string, number>()
  for (const k of kulcsok) db.set(k, (db.get(k) ?? 0) + 1)
  const sor = [...db.entries()]
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, SZABAS_PIECE_COLORS.length)
  return Object.fromEntries(
    sor.map(([k], i) => [k, SZABAS_PIECE_COLORS[i]!])
  )
}

export type EltehetoMin = { rovid: number; hosszu: number }

/** Alap: 250 × 600 — a gépen felhasznált régi maradékok 99%-a. */
export const ELTEHETO_ALAP: EltehetoMin = { rovid: 250, hosszu: 600 }

export function eltehetoE(
  szel: number,
  mag: number,
  min: EltehetoMin = ELTEHETO_ALAP
): boolean {
  return Math.min(szel, mag) >= min.rovid && Math.max(szel, mag) >= min.hosszu
}

/** Default machine trim until Korpusz confirms hátulsó min. */
export const DEFAULT_SZELEZES_MM = 20
export const DEFAULT_HATSO_SZELEZES_MM = 10
/** Thin strip ≤ this = szélezés or hátsó, not waste. */
export const SZELEZES_MAX_MM = 25

export type SzabasRect = { x: number; y: number; w: number; h: number }

export type SzabasPlacementLike = {
  x_mm: number
  y_mm: number
  w_mm: number
  h_mm: number
}

export type FreeRectKind = 'szelezes' | 'hatso' | 'remnant' | 'waste'

/**
 * Top/right thin strip ≤25 mm = hátsó szélezés (board color), not waste.
 * Coords: SVG top-left (Opti). Top strip: y≈0; right: x+w≈boardW.
 */
export function hatsoSzelSvgE(
  r: SzabasRect,
  boardW: number,
  boardH: number
): boolean {
  void boardH
  const onRight = r.x + r.w > boardW - 0.1 && r.w <= SZELEZES_MAX_MM
  const onTop = r.y < 0.1 && r.h <= SZELEZES_MAX_MM
  return onRight || onTop
}

function usedBand(placements: SzabasPlacementLike[]): {
  minX: number
  minY: number
  maxX: number
  maxY: number
} | null {
  if (!placements.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of placements) {
    minX = Math.min(minX, p.x_mm)
    minY = Math.min(minY, p.y_mm)
    maxX = Math.max(maxX, p.x_mm + p.w_mm)
    maxY = Math.max(maxY, p.y_mm + p.h_mm)
  }
  return { minX, minY, maxX, maxY }
}

/**
 * Free regions outside placements (Opti top-left).
 * Full board — no fake full-edge trim inset.
 * Left/top thin gaps only along the used strip, so eltehető can touch raw edges.
 */
export function approxFreeRects(
  boardW: number,
  boardH: number,
  placements: SzabasPlacementLike[]
): SzabasRect[] {
  const band = usedBand(placements)
  if (!band) {
    return [{ x: 0, y: 0, w: boardW, h: boardH }].filter(
      (r) => r.w > 0.5 && r.h > 0.5
    )
  }
  const { minX, minY, maxX, maxY } = band
  const out: SzabasRect[] = []

  /** Below used strip — full width to raw edges (eltehető is not trimmed). */
  if (boardH - maxY > 0.5) {
    out.push({ x: 0, y: maxY, w: boardW, h: boardH - maxY })
  }
  /** Above used strip. */
  if (minY > 0.5) {
    out.push({ x: 0, y: 0, w: boardW, h: minY })
  }
  /** Left of used strip — only strip height (RX). */
  if (minX > 0.5) {
    out.push({ x: 0, y: minY, w: minX, h: maxY - minY })
  }
  /** Right of used strip — only strip height. */
  if (boardW - maxX > 0.5) {
    out.push({
      x: maxX,
      y: minY,
      w: boardW - maxX,
      h: maxY - minY
    })
  }

  return out.filter((r) => r.w > 0.5 && r.h > 0.5)
}

/**
 * First-trim bands only next to used strips (WinCut RY / RX visual).
 * Never paints a full-board frame under / beside eltehető remnant.
 */
export function elsoSzelezesBands(
  boardW: number,
  boardH: number,
  placements: SzabasPlacementLike[] = [],
  szelezesMm = DEFAULT_SZELEZES_MM
): SzabasRect[] {
  void boardW
  void boardH
  void szelezesMm
  const band = usedBand(placements)
  if (!band) return []
  const { minX, minY, maxX, maxY } = band
  const out: SzabasRect[] = []

  /** Left RX — only along used strip height. */
  if (minX > 0.5 && minX <= SZELEZES_MAX_MM) {
    out.push({ x: 0, y: minY, w: minX, h: maxY - minY })
  }
  /**
   * Top first-edge (Opti packs from top) — thin gap above used strip.
   * WinCut bottom RY is the flipped equivalent when packing from bottom.
   */
  if (minY > 0.5 && minY <= SZELEZES_MAX_MM) {
    out.push({ x: 0, y: 0, w: maxX, h: minY })
  }
  /**
   * Bottom RY only if the used strip sits on the bottom reference edge.
   * Large free area below pieces = eltehető → no bottom trim paint.
   */
  const bottomGap = boardH - maxY
  if (bottomGap > 0.5 && bottomGap <= SZELEZES_MAX_MM) {
    out.push({ x: 0, y: maxY, w: maxX, h: bottomGap })
  }

  return out.filter((r) => r.w > 0.5 && r.h > 0.5)
}

/** Classify a free rect for paint: szélezés / hátsó / eltehető / hulladék. */
export function classifyFreeRect(
  r: SzabasRect,
  boardW: number,
  boardH: number,
  placements: SzabasPlacementLike[],
  szelezesMm = DEFAULT_SZELEZES_MM,
  eltehetoMin: EltehetoMin = ELTEHETO_ALAP
): FreeRectKind {
  const bands = elsoSzelezesBands(boardW, boardH, placements, szelezesMm)
  const isSzelezes = bands.some(
    (b) =>
      Math.abs(b.x - r.x) < 0.5 &&
      Math.abs(b.y - r.y) < 0.5 &&
      Math.abs(b.w - r.w) < 0.5 &&
      Math.abs(b.h - r.h) < 0.5
  )
  if (isSzelezes) return 'szelezes'
  /** Left thin strip along used band also counts if bands matched subset. */
  const band = usedBand(placements)
  if (
    band &&
    r.x < 0.1 &&
    r.w <= SZELEZES_MAX_MM &&
    r.y >= band.minY - 0.5 &&
    r.y + r.h <= band.maxY + 0.5
  ) {
    return 'szelezes'
  }
  if (hatsoSzelSvgE(r, boardW, boardH)) return 'hatso'
  if (eltehetoE(r.w, r.h, eltehetoMin)) return 'remnant'
  return 'waste'
}
