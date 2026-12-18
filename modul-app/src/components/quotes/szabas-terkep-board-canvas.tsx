'use client'

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'

import type { CsikBeallitas } from '@/lib/opti/engine/csikok'
import {
  elhelyez,
  eltehetoE,
  hatsoSzelE,
  tablaBeallitas,
  type Beallitas,
  type Maradek,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import {
  buildGyartasiSorok,
  resolveGyartasiSor
} from '@/lib/opti/gyartasi-sorok'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { Placement } from '@/lib/opti/optimization-types'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import { resolveOrderPanel } from '@/lib/opti/szabas-cimke'
import {
  DEFAULT_SZELEZES_MM,
  ELTEHETO_ALAP,
  SZABAS,
  approxFreeRects,
  classifyFreeRect,
  elsoSzelezesBands,
  meretSzinek,
  type EltehetoMin
} from '@/lib/quotes/szabas-terkep-design'
import { cn } from '@/lib/utils'

const LABEL_TARGET_PX = 18
const WASTE_LABEL_MIN_MM = 75
/** Approx tabular glyph width relative to fontSize (mm). */
const LABEL_CHAR_WIDTH = 0.58
const LABEL_PAD_MM = 10

export type SzabasDragPiece = {
  id: string
  wMm: number
  hMm: number
  sizeText: string
  fill: string
}

export type SzabasTerkepBoardCanvasProps = {
  boardWidthMm: number
  boardHeightMm: number
  placements: Placement[]
  colorSourcePlacements?: Placement[]
  panels: OptiPanelDraft[]
  material: OptiSheetMaterialOption | null
  /**
   * Mentett savos tábla + beállítás: a hulladék az elhelyez().maradek
   * téglalapjaiból jön (külön keret/méret), nem egy összefolyó foltból.
   */
  tabla?: Tabla | null
  beallitas?: Beallitas | null
  edgeMaterials?: OptiEdgeMaterialOption[]
  /** Keskeny-csík szabály — ha megvan, a méret/megjegyzés a gyártási sorból jön. */
  csikok?: CsikBeallitas
  /** Eltehető maradék küszöb (gépprofil). Alap: 250 × 600. */
  eltehetoMin?: EltehetoMin
  /** Mini thumb: no size/name labels. */
  compact?: boolean
  className?: string
  /** When set, pieces are draggable (main board only). */
  onPieceDragStart?: (
    piece: SzabasDragPiece,
    event: ReactPointerEvent<SVGRectElement>
  ) => void
  /** Dupla kattintás: helyben forgatás (nem szálirányos). */
  onPieceDoubleClick?: (piece: SzabasDragPiece) => void
  /** Dim / hide while dragging these placement ids (csoport: minden tag). */
  draggingPieceId?: string | null
  draggingPieceIds?: string[]
  /**
   * Lerakott csoportok kerete + sorszám (bal alsó origó mm).
   */
  groupFrames?: {
    id: string
    cells: (Maradek & { id: string })[]
  }[]
  /**
   * Húzás overlay (szerkeszto tapadás). Koordináták: bal alsó origó mm,
   * a canvas y-t SVG-re fordítja.
   */
  dragOverlay?: {
    regi?: Maradek | null
    cel?: Maradek | null
    mozgat?: boolean
    ghost?: Maradek | null
    ghostOk?: boolean
    /** Csoport: egyedi cellák a kereten belül. */
    cellak?: (Maradek & { id: string })[]
  } | null
  /** Élanyag-címke hiba — piros keret + title a darabon. */
  cimkeErrorByPlacementId?: Record<string, string>
}

function resolvePanel(
  placementId: string,
  panels: OptiPanelDraft[]
): OptiPanelDraft | null {
  try {
    return resolveOrderPanel(placementId, panels)
  } catch {
    return null
  }
}

function sizeLabelKey(grainMm: number, crossMm: number): string {
  return `${grainMm} × ${crossMm}`
}

type PieceView = {
  id: string
  x: number
  y: number
  w: number
  h: number
  fill: string
  sizeText: string
  noteText?: string
  shortSide: number
}

/**
 * SVG cutting map — Claude design tokens, 1 unit = 1 mm.
 */
export function SzabasTerkepBoardCanvas({
  boardWidthMm,
  boardHeightMm,
  placements,
  colorSourcePlacements,
  panels,
  material,
  tabla = null,
  beallitas = null,
  edgeMaterials,
  csikok,
  eltehetoMin = ELTEHETO_ALAP,
  compact = false,
  className,
  onPieceDragStart,
  onPieceDoubleClick,
  draggingPieceId = null,
  draggingPieceIds,
  groupFrames = [],
  dragOverlay = null,
  cimkeErrorByPlacementId
}: SzabasTerkepBoardCanvasProps) {
  const draggingIds = useMemo(() => {
    const set = new Set(draggingPieceIds ?? [])
    if (draggingPieceId) set.add(draggingPieceId)
    return set
  }, [draggingPieceId, draggingPieceIds])
  const tb = useMemo(
    () => (tabla && beallitas ? tablaBeallitas(tabla, beallitas) : null),
    [tabla, beallitas]
  )
  const bw = Math.max(tb?.hossz ?? boardWidthMm, 1)
  const bh = Math.max(tb?.szel ?? boardHeightMm, 1)
  const szelezesMm = beallitas?.szelezes ?? DEFAULT_SZELEZES_MM
  const showGrain = Boolean(material?.grain_direction)
  /** Álló táblán a szál függőleges. */
  const grainVertical = Boolean(tabla?.allo && showGrain)
  const hatchId = useId().replace(/:/g, '')
  const useMaradek = Boolean(tabla && beallitas)

  /** Mind a négy szélezési sáv (SVG: y=0 felül) — tábla méreteihez igazítva. */
  const negySzelezesSav = useMemo(() => {
    if (!beallitas || !tb) return [] as { x: number; y: number; w: number; h: number }[]
    const alul = beallitas.szelezes
    const felso = beallitas.felsoSzelezes ?? beallitas.hatsoSzelezes
    const bal = beallitas.szelezes
    const jobb = beallitas.hatsoSzelezes
    return [
      { x: 0, y: 0, w: tb.hossz, h: felso },
      { x: 0, y: tb.szel - alul, w: tb.hossz, h: alul },
      { x: 0, y: 0, w: bal, h: tb.szel },
      { x: tb.hossz - jobb, y: 0, w: jobb, h: tb.szel }
    ].filter((r) => r.w > 0.5 && r.h > 0.5)
  }, [beallitas, tb])

  const svgRef = useRef<SVGSVGElement>(null)
  const [scalePxPerMm, setScalePxPerMm] = useState(0.3)

  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    function measure() {
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width > 0) setScalePxPerMm(rect.width / bw)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [bw])

  const materialPanels = useMemo(
    () =>
      material
        ? panels.filter((p) => p.sheetMaterialId === material.id)
        : panels,
    [panels, material]
  )

  const gyartasi = useMemo(
    () =>
      csikok
        ? buildGyartasiSorok(materialPanels, edgeMaterials, csikok)
        : null,
    [materialPanels, edgeMaterials, csikok]
  )

  const colorBySize = useMemo(() => {
    const source = colorSourcePlacements ?? placements
    const keys: string[] = []
    for (const p of source) {
      if (gyartasi) {
        try {
          const sor = resolveGyartasiSor(p.id, gyartasi)
          keys.push(sizeLabelKey(sor.hossz, sor.szel))
          continue
        } catch {
          /* fallback */
        }
      }
      const panel = resolvePanel(p.id, materialPanels)
      const grain = panel?.grainMm ?? Math.max(p.w_mm, p.h_mm)
      const cross = panel?.crossMm ?? Math.min(p.w_mm, p.h_mm)
      keys.push(sizeLabelKey(grain, cross))
    }
    return meretSzinek(keys)
  }, [colorSourcePlacements, placements, materialPanels, gyartasi])

  const maradekRajz = useMemo(() => {
    if (!tabla || !beallitas) return null
    return elhelyez(tabla, beallitas)
  }, [tabla, beallitas])

  const labelForId = (id: string, wMm: number, hMm: number) => {
    if (gyartasi) {
      try {
        const sor = resolveGyartasiSor(id, gyartasi)
        return {
          grainMm: sor.hossz,
          crossMm: sor.szel,
          noteText: sor.megjegyzes || undefined
        }
      } catch {
        /* fallback */
      }
    }
    const panel = resolvePanel(id, materialPanels)
    return {
      grainMm: panel?.grainMm ?? Math.max(wMm, hMm),
      crossMm: panel?.crossMm ?? Math.min(wMm, hMm),
      noteText: undefined as string | undefined
    }
  }

  /** Mentett terv: darabok az elhelyez()-ből (álló tábla is). */
  const pieces = useMemo((): PieceView[] => {
    if (maradekRajz && tb) {
      return maradekRajz.darabok.map((d) => {
        const { grainMm, crossMm, noteText } = labelForId(d.id, d.szel, d.mag)
        const key = sizeLabelKey(grainMm, crossMm)
        return {
          id: d.id,
          x: d.x,
          y: tb.szel - d.y - d.mag,
          w: d.szel,
          h: d.mag,
          fill: colorBySize[key] ?? SZABAS.pieceWhite,
          sizeText: `${grainMm} × ${crossMm}`,
          noteText,
          shortSide: Math.min(d.szel, d.mag)
        }
      })
    }
    return placements.map((p) => {
      const { grainMm, crossMm, noteText } = labelForId(p.id, p.w_mm, p.h_mm)
      const key = sizeLabelKey(grainMm, crossMm)
      return {
        id: p.id,
        x: p.x_mm,
        y: p.y_mm,
        w: p.w_mm,
        h: p.h_mm,
        fill: colorBySize[key] ?? SZABAS.pieceWhite,
        sizeText: `${grainMm} × ${crossMm}`,
        noteText,
        shortSide: Math.min(p.w_mm, p.h_mm)
      }
    })
  }, [maradekRajz, tb, placements, materialPanels, colorBySize, gyartasi])

  const freeRects = useMemo(
    () => (useMaradek ? [] : approxFreeRects(bw, bh, placements)),
    [useMaradek, bw, bh, placements]
  )

  const szelezesBands = useMemo(
    () =>
      useMaradek ? [] : elsoSzelezesBands(bw, bh, placements, szelezesMm),
    [useMaradek, bw, bh, placements, szelezesMm]
  )

  const scale = Math.max(scalePxPerMm, 0.05)
  /** One size for all panel labels (~18 CSS px on the board). */
  const font18Mm = Math.min(LABEL_TARGET_PX / scale, bw * 0.0205)

  const grainLines = showGrain
    ? grainVertical
      ? Array.from({ length: Math.ceil(bw / 52) }, (_, i) => 26 + i * 52).filter(
          (x) => x < bw - 4
        )
      : Array.from({ length: Math.ceil(bh / 52) }, (_, i) => 26 + i * 52).filter(
          (y) => y < bh - 4
        )
    : []

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${bw} ${bh}`}
      width="100%"
      height="100%"
      className={cn('block touch-none select-none', className)}
      role="img"
      aria-label="Tábla elrendezés"
    >
      <defs>
        <pattern
          id={hatchId}
          patternUnits="userSpaceOnUse"
          width="18"
          height="18"
          patternTransform="rotate(45)"
        >
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="18"
            stroke="rgba(74,81,86,0.28)"
            strokeWidth="2"
          />
        </pattern>
      </defs>

      {/* Board body / kerf — lighter than szélezés so trim strips read clearly. */}
      <rect x={0} y={0} width={bw} height={bh} fill={SZABAS.board} />

      {/* Mind a négy szélezési sáv sötéttel (beallitas: szelezes / felso / hatso). */}
      {negySzelezesSav.map((r, i) => (
        <rect
          key={`trim4-${i}`}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          fill={SZABAS.szelezes}
        />
      ))}

      {/* Mentett terv: külön maradék téglalapok (keresztvágások látszanak). */}
      {maradekRajz && beallitas && tb
        ? maradekRajz.maradek.map((m, i) => {
            const hatso = hatsoSzelE(m, tb)
            const svgY = tb.szel - m.y - m.mag
            if (hatso) {
              // Már a négy sáv fedi — ne rajzoljuk újra hulladékként.
              return null
            }
            const isRemnant = eltehetoE(m, eltehetoMin)
            const showWasteLabel =
              !isRemnant && Math.min(m.szel, m.mag) >= WASTE_LABEL_MIN_MM
            const cx = m.x + m.szel / 2
            const cy = svgY + m.mag / 2
            const label = `${Math.floor(Math.max(m.szel, m.mag))} × ${Math.floor(Math.min(m.szel, m.mag))}`
            const fontSize = font18Mm
            const labelW = label.length * fontSize * LABEL_CHAR_WIDTH
            const rotateLabel = labelW > m.szel - LABEL_PAD_MM
            const showLabel =
              !compact &&
              (isRemnant || showWasteLabel) &&
              Math.min(m.szel, m.mag) >= 55 &&
              (rotateLabel ? labelW <= m.mag - LABEL_PAD_MM : true)
            return (
              <g key={`maradek-${i}`}>
                <rect
                  x={m.x}
                  y={svgY}
                  width={m.szel}
                  height={m.mag}
                  fill={isRemnant ? SZABAS.remnant : SZABAS.waste}
                  stroke={isRemnant ? '#9BC4B0' : '#B8BEC0'}
                  strokeWidth={1}
                />
                {!isRemnant ? (
                  <rect
                    x={m.x}
                    y={svgY}
                    width={m.szel}
                    height={m.mag}
                    fill={`url(#${hatchId})`}
                  />
                ) : null}
                {showLabel ? (
                  <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={fontSize}
                    fontWeight={isRemnant ? 650 : 500}
                    fill={
                      isRemnant ? SZABAS.remnantText : SZABAS.textSecondary
                    }
                    transform={
                      rotateLabel ? `rotate(90 ${cx} ${cy})` : undefined
                    }
                    className="tabular-nums"
                    style={{
                      fontFamily: 'var(--font-sans), Inter, system-ui'
                    }}
                  >
                    {label}
                  </text>
                ) : null}
              </g>
            )
          })
        : freeRects.map((r, i) => {
            const kind = classifyFreeRect(
              r,
              bw,
              bh,
              placements,
              szelezesMm,
              eltehetoMin
            )
            if (kind === 'szelezes' || kind === 'hatso') {
              return (
                <rect
                  key={`trim-${i}`}
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  fill={SZABAS.szelezes}
                />
              )
            }
            const isRemnant = kind === 'remnant'
            const showWasteLabel =
              !isRemnant && Math.min(r.w, r.h) >= WASTE_LABEL_MIN_MM
            const cx = r.x + r.w / 2
            const cy = r.y + r.h / 2
            const label = `${Math.round(r.w)} × ${Math.round(r.h)}`
            const fontSize = font18Mm
            const labelW = label.length * fontSize * LABEL_CHAR_WIDTH
            const rotateLabel = labelW > r.w - LABEL_PAD_MM
            const showLabel =
              !compact &&
              (isRemnant || showWasteLabel) &&
              Math.min(r.w, r.h) >= 55 &&
              (rotateLabel ? labelW <= r.h - LABEL_PAD_MM : true)
            return (
              <g key={`free-${i}`}>
                <rect
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  fill={isRemnant ? SZABAS.remnant : SZABAS.waste}
                />
                {!isRemnant ? (
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.w}
                    height={r.h}
                    fill={`url(#${hatchId})`}
                  />
                ) : null}
                {showLabel ? (
                  <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={fontSize}
                    fontWeight={isRemnant ? 650 : 500}
                    fill={
                      isRemnant ? SZABAS.remnantText : SZABAS.textSecondary
                    }
                    transform={
                      rotateLabel ? `rotate(90 ${cx} ${cy})` : undefined
                    }
                    className="tabular-nums"
                    style={{
                      fontFamily: 'var(--font-sans), Inter, system-ui'
                    }}
                  >
                    {label}
                  </text>
                ) : null}
              </g>
            )
          })}

      {/* Explicit RX/RY next to used strip (in case freeRects did not emit an exact match). */}
      {szelezesBands.map((r, i) => (
        <rect
          key={`szelez-${i}`}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          fill={SZABAS.szelezes}
        />
      ))}

      {pieces.map((p) => {
        const dragging = draggingIds.has(p.id)
        const interactive = Boolean(onPieceDragStart) && !compact
        const cimkeErr = cimkeErrorByPlacementId?.[p.id]
        const dragPiece: SzabasDragPiece = {
          id: p.id,
          wMm: p.w,
          hMm: p.h,
          sizeText: p.sizeText,
          fill: p.fill
        }
        return (
          <g key={`fill-${p.id}`}>
            <rect
              x={p.x}
              y={p.y}
              width={p.w}
              height={p.h}
              fill={p.fill}
              opacity={dragging ? 0.35 : 1}
              className={interactive ? 'cursor-grab' : undefined}
              style={interactive ? { touchAction: 'none' } : undefined}
              onPointerDown={
                interactive
                  ? (e) => {
                      if (e.button !== 0) return
                      e.preventDefault()
                      e.stopPropagation()
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId)
                      } catch {
                        /* ignore */
                      }
                      onPieceDragStart?.(dragPiece, e)
                    }
                  : undefined
              }
              onDoubleClick={
                interactive && onPieceDoubleClick
                  ? (e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      onPieceDoubleClick(dragPiece)
                    }
                  : undefined
              }
            >
              {cimkeErr ? <title>{cimkeErr}</title> : null}
            </rect>
            {cimkeErr ? (
              <rect
                x={p.x}
                y={p.y}
                width={p.w}
                height={p.h}
                fill="none"
                stroke={SZABAS.noFit}
                strokeWidth={Math.max(2, Math.min(p.w, p.h) * 0.03)}
                pointerEvents="none"
              />
            ) : null}
          </g>
        )
      })}

      {/* Grain above fills, below labels — álló táblán függőleges. */}
      {showGrain
        ? grainLines.map((g) => (
            <path
              key={`grain-${g}`}
              d={
                grainVertical
                  ? `M ${g} 0 Q ${g + 4} ${bh / 2} ${g} ${bh}`
                  : `M 0 ${g} Q ${bw / 2} ${g + 4} ${bw} ${g}`
              }
              fill="none"
              stroke={SZABAS.grain}
              strokeOpacity={0.17}
              strokeWidth={Math.max(
                1.2,
                (grainVertical ? bw : bh) * 0.0012
              )}
              pointerEvents="none"
            />
          ))
        : null}

      {!compact
        ? pieces.map((p) => {
            if (draggingIds.has(p.id)) return null
            const fontSize = font18Mm
            const lines = p.noteText
              ? [p.sizeText, p.noteText]
              : [p.sizeText]
            const widest = Math.max(...lines.map((s) => s.length))
            const labelW = widest * fontSize * LABEL_CHAR_WIDTH
            /** Horizontal doesn't fit → rotate 90° clockwise. */
            const rotateLabel = labelW > p.w - LABEL_PAD_MM
            const lineBlock =
              fontSize * (1 + (lines.length - 1) * 0.85)
            const showSize =
              p.shortSide >= 55 &&
              (rotateLabel
                ? labelW <= p.h - LABEL_PAD_MM &&
                  lineBlock <= p.w - LABEL_PAD_MM
                : lineBlock <= p.h - LABEL_PAD_MM)
            const cx = p.x + p.w / 2
            const cy = p.y + p.h / 2

            if (!showSize) return null

            return (
              <text
                key={`label-${p.id}`}
                x={cx}
                y={cy}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={fontSize}
                fontWeight={650}
                fill={SZABAS.textSize}
                pointerEvents="none"
                transform={
                  rotateLabel ? `rotate(90 ${cx} ${cy})` : undefined
                }
                className="tabular-nums"
                style={{
                  fontFamily: 'var(--font-sans), Inter, system-ui'
                }}
              >
                {lines.map((line, i) => (
                  <tspan
                    key={`${p.id}-${i}`}
                    x={cx}
                    dy={
                      i === 0
                        ? `${-((lines.length - 1) / 2) * 1.1}em`
                        : '1.1em'
                    }
                    fontSize={i === 0 ? fontSize : fontSize * 0.75}
                    fontWeight={i === 0 ? 650 : 400}
                  >
                    {line}
                  </tspan>
                ))}
              </text>
            )
          })
        : null}

      {/* Lerakott csoport: közös keret + sorszám. */}
      {!compact
        ? groupFrames.map((g) => {
            if (!g.cells.length) return null
            if (g.cells.some((c) => draggingIds.has(c.id))) return null
            const x = Math.min(...g.cells.map((c) => c.x))
            const y = Math.min(...g.cells.map((c) => c.y))
            const szel = Math.max(...g.cells.map((c) => c.x + c.szel)) - x
            const mag = Math.max(...g.cells.map((c) => c.y + c.mag)) - y
            const strokeW = Math.max(2, bw * 0.0014)
            const numSize = Math.max(10, Math.min(18, Math.min(szel, mag) * 0.12))
            return (
              <g key={`grp-${g.id}`} pointerEvents="none">
                <rect
                  x={x}
                  y={bh - y - mag}
                  width={szel}
                  height={mag}
                  fill="none"
                  stroke={SZABAS.textSecondary}
                  strokeWidth={strokeW}
                  strokeDasharray={`${bw * 0.006} ${bw * 0.004}`}
                />
                {g.cells.map((c, i) => (
                  <text
                    key={`grp-n-${c.id}`}
                    x={c.x + 4}
                    y={bh - c.y - c.mag + numSize + 2}
                    fontSize={numSize}
                    fontWeight={650}
                    fill={SZABAS.textSecondary}
                    className="tabular-nums"
                    style={{
                      fontFamily: 'var(--font-sans), Inter, system-ui'
                    }}
                  >
                    {i + 1}
                  </text>
                ))}
              </g>
            )
          })
        : null}

      {dragOverlay?.regi ? (
        <rect
          x={dragOverlay.regi.x}
          y={bh - dragOverlay.regi.y - dragOverlay.regi.mag}
          width={dragOverlay.regi.szel}
          height={dragOverlay.regi.mag}
          fill="none"
          stroke={SZABAS.textSecondary}
          strokeOpacity={0.45}
          strokeWidth={Math.max(1.5, bw * 0.001)}
          strokeDasharray={`${bw * 0.008} ${bw * 0.006}`}
          pointerEvents="none"
        />
      ) : null}

      {dragOverlay?.cel ? (
        <>
          <rect
            x={dragOverlay.cel.x}
            y={bh - dragOverlay.cel.y - dragOverlay.cel.mag}
            width={dragOverlay.cel.szel}
            height={dragOverlay.cel.mag}
            fill="none"
            stroke="#15803D"
            strokeWidth={Math.max(2, bw * 0.0012)}
            strokeDasharray={`${bw * 0.01} ${bw * 0.007}`}
            pointerEvents="none"
          />
          {dragOverlay.mozgat ? (
            <line
              x1={dragOverlay.cel.x}
              y1={bh - dragOverlay.cel.y - dragOverlay.cel.mag}
              x2={dragOverlay.cel.x}
              y2={bh - dragOverlay.cel.y}
              stroke="#15803D"
              strokeWidth={Math.max(3, bw * 0.002)}
              pointerEvents="none"
            />
          ) : null}
        </>
      ) : null}

      {dragOverlay?.ghost ? (
        <g pointerEvents="none">
          <rect
            x={dragOverlay.ghost.x}
            y={bh - dragOverlay.ghost.y - dragOverlay.ghost.mag}
            width={dragOverlay.ghost.szel}
            height={dragOverlay.ghost.mag}
            fill={dragOverlay.ghostOk === false ? '#FECACA' : '#BBF7D0'}
            fillOpacity={0.55}
            stroke={dragOverlay.ghostOk === false ? '#DC2626' : '#15803D'}
            strokeWidth={Math.max(2, bw * 0.0012)}
          />
          {(dragOverlay.cellak?.length ?? 0) > 1
            ? dragOverlay.cellak!.map((c, i) => (
                <g key={`ghost-cell-${c.id}`}>
                  <rect
                    x={c.x}
                    y={bh - c.y - c.mag}
                    width={c.szel}
                    height={c.mag}
                    fill="none"
                    stroke={
                      dragOverlay.ghostOk === false ? '#DC2626' : '#15803D'
                    }
                    strokeOpacity={0.7}
                    strokeWidth={Math.max(1, bw * 0.0008)}
                  />
                  <text
                    x={c.x + 4}
                    y={bh - c.y - c.mag + Math.min(16, c.mag * 0.35)}
                    fontSize={Math.min(16, Math.max(10, c.mag * 0.2))}
                    fontWeight={650}
                    fill={
                      dragOverlay.ghostOk === false ? '#991B1B' : '#166534'
                    }
                    className="tabular-nums"
                    style={{
                      fontFamily: 'var(--font-sans), Inter, system-ui'
                    }}
                  >
                    {i + 1}
                  </text>
                </g>
              ))
            : null}
        </g>
      ) : null}
    </svg>
  )
}
