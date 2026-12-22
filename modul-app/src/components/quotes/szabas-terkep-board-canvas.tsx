'use client'

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { createPortal } from 'react-dom'

import type { CsikBeallitas } from '@/lib/opti/engine/csikok'
import {
  FELIRAT_ALLO_M,
  FELIRAT_FEKVO_M,
  pieceTooltipText,
  planPieceLabel,
  szEgeszMm,
  type PieceTooltipInfo
} from '@/lib/opti/engine/darab-felirat'
import {
  eltehetoE,
  hatsoSzelE,
  tablaBeallitas,
  type Beallitas,
  type Maradek,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import { elhelyezCached } from '@/lib/opti/rajz-cache'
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

const LABEL_MIN_PX = 10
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
  /** Anyagonként egyszer számolt gyártási sorok — a bélyeg ne építse újra. */
  gyartasiSorok?: ReturnType<typeof buildGyartasiSorok> | null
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
  /**
   * Tételszám / tooltip a munkalap `tetelek()` szerint (kiadás snapshot vagy élő adat).
   * Hiányzó id-nél a canvas gyártási sorból pótol.
   */
  tetelById?: Record<string, PieceTooltipInfo>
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
  shortSide: number
  tetel: PieceTooltipInfo
  tooltip: string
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
  gyartasiSorok,
  eltehetoMin = ELTEHETO_ALAP,
  compact = false,
  className,
  onPieceDragStart,
  onPieceDoubleClick,
  draggingPieceId = null,
  draggingPieceIds,
  groupFrames = [],
  dragOverlay = null,
  cimkeErrorByPlacementId,
  tetelById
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
  const clipPrefix = useId().replace(/:/g, '')
  const useMaradek = Boolean(tabla && beallitas)
  /** Ugyanaz a lépték, mint a munkalap nyomtatásán. */
  const feliratM = tabla?.allo ? FELIRAT_ALLO_M : FELIRAT_FEKVO_M
  const [tooltipId, setTooltipId] = useState<string | null>(null)
  const [tooltipPinned, setTooltipPinned] = useState(false)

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
      gyartasiSorok !== undefined
        ? gyartasiSorok
        : csikok
          ? buildGyartasiSorok(materialPanels, edgeMaterials, csikok)
          : null,
    [gyartasiSorok, materialPanels, edgeMaterials, csikok]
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
    return elhelyezCached(tabla, beallitas)
  }, [tabla, beallitas])

  const labelForId = (id: string, wMm: number, hMm: number) => {
    if (gyartasi) {
      try {
        const sor = resolveGyartasiSor(id, gyartasi)
        return {
          grainMm: sor.hossz,
          crossMm: sor.szel,
          megjegyzes: sor.megjegyzes || undefined,
          el1: sor.el1,
          el2: sor.el2
        }
      } catch {
        /* fallback */
      }
    }
    const panel = resolvePanel(id, materialPanels)
    return {
      grainMm: panel?.grainMm ?? Math.max(wMm, hMm),
      crossMm: panel?.crossMm ?? Math.min(wMm, hMm),
      megjegyzes: undefined as string | undefined,
      el1: undefined as string | undefined,
      el2: undefined as string | undefined
    }
  }

  const resolveTetel = (
    id: string,
    wMm: number,
    hMm: number,
    fallbackSzam: number
  ): PieceTooltipInfo => {
    const fromProp = tetelById?.[id]
    if (fromProp) return fromProp
    const meta = labelForId(id, wMm, hMm)
    return {
      szam: fallbackSzam,
      hossz: meta.grainMm,
      szel: meta.crossMm,
      megjegyzes: meta.megjegyzes,
      el1: meta.el1,
      el2: meta.el2
    }
  }

  /** Mentett terv: darabok az elhelyez()-ből (álló tábla is). */
  const pieces = useMemo((): PieceView[] => {
    const build = (
      id: string,
      x: number,
      y: number,
      w: number,
      h: number,
      fallbackSzam: number
    ): PieceView => {
      const meta = labelForId(id, w, h)
      const key = sizeLabelKey(meta.grainMm, meta.crossMm)
      const tetel = resolveTetel(id, w, h, fallbackSzam)
      return {
        id,
        x,
        y,
        w,
        h,
        fill: colorBySize[key] ?? SZABAS.pieceWhite,
        sizeText: `${szEgeszMm(meta.grainMm)} × ${szEgeszMm(meta.crossMm)}`,
        shortSide: Math.min(w, h),
        tetel,
        tooltip: pieceTooltipText(tetel)
      }
    }
    if (maradekRajz && tb) {
      return maradekRajz.darabok.map((d, i) =>
        build(d.id, d.x, tb.szel - d.y - d.mag, d.szel, d.mag, i + 1)
      )
    }
    return placements.map((p, i) =>
      build(p.id, p.x_mm, p.y_mm, p.w_mm, p.h_mm, i + 1)
    )
  }, [
    maradekRajz,
    tb,
    placements,
    materialPanels,
    colorBySize,
    gyartasi,
    tetelById
  ])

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
  /** Hulladék / maradék felirat ~14–18 CSS px. */
  const fontWasteMm = Math.min(16 / scale, bw * 0.018)
  const minFontMm = LABEL_MIN_PX / scale

  const tooltipPiece = tooltipId
    ? pieces.find((p) => p.id === tooltipId)
    : null

  /** Viewport-fixed tooltip — overflow:hidden szülőn kívül, él felé nyílik. */
  const [tooltipBox, setTooltipBox] = useState<{
    left: number
    top: number
    transform: string
  } | null>(null)

  useLayoutEffect(() => {
    if (!tooltipPiece || !svgRef.current) {
      setTooltipBox(null)
      return
    }
    function place() {
      const el = svgRef.current
      if (!el || !tooltipPiece) {
        setTooltipBox(null)
        return
      }
      const svg = el.getBoundingClientRect()
      if (svg.width <= 0 || svg.height <= 0) {
        setTooltipBox(null)
        return
      }
      const cx =
        svg.left + ((tooltipPiece.x + tooltipPiece.w / 2) / bw) * svg.width
      const cy =
        svg.top + ((tooltipPiece.y + tooltipPiece.h / 2) / bh) * svg.height
      const pad = 10
      const estW = 220
      const estH = 88
      const spaceAbove = cy - pad
      const spaceBelow = window.innerHeight - cy - pad
      // Felső élhez közel → lefelé; alsóhoz → fölfelé.
      const openBelow = spaceAbove < estH + 8 || spaceAbove < spaceBelow
      const left = Math.min(
        Math.max(cx, pad + estW / 2),
        window.innerWidth - pad - estW / 2
      )
      setTooltipBox({
        left,
        top: openBelow ? cy + 10 : cy - 10,
        transform: openBelow
          ? 'translate(-50%, 0)'
          : 'translate(-50%, -100%)'
      })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [tooltipPiece, bw, bh, scalePxPerMm])

  useEffect(() => {
    if (!tooltipPinned) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setTooltipPinned(false)
        setTooltipId(null)
      }
    }
    function onDocPointerDown(e: Event) {
      const t = e.target as Element | null
      if (t?.closest?.('[data-piece-tooltip]')) return
      setTooltipPinned(false)
      setTooltipId(null)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDocPointerDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDocPointerDown, true)
    }
  }, [tooltipPinned])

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
    <div className={cn('relative h-full w-full', className)}>
    <svg
      ref={svgRef}
      viewBox={`0 0 ${bw} ${bh}`}
      width="100%"
      height="100%"
      className="block touch-none select-none"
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
        {pieces.map((p) => (
          <clipPath key={`clip-${p.id}`} id={`${clipPrefix}-${p.id}`}>
            <rect x={p.x} y={p.y} width={p.w} height={p.h} />
          </clipPath>
        ))}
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
            const label = isRemnant
              ? `MARADÉK ${szEgeszMm(m.szel)} × ${szEgeszMm(m.mag)}`
              : `${szEgeszMm(m.szel)} × ${szEgeszMm(m.mag)}`
            const fontSize = fontWasteMm
            const labelW = label.length * fontSize * LABEL_CHAR_WIDTH
            const rotateLabel = labelW > m.szel - LABEL_PAD_MM
            const showLabel =
              !compact &&
              (isRemnant || showWasteLabel) &&
              Math.min(m.szel, m.mag) >= (isRemnant ? 55 : WASTE_LABEL_MIN_MM) &&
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
            const label = isRemnant
              ? `MARADÉK ${szEgeszMm(r.w)} × ${szEgeszMm(r.h)}`
              : `${szEgeszMm(r.w)} × ${szEgeszMm(r.h)}`
            const fontSize = fontWasteMm
            const labelW = label.length * fontSize * LABEL_CHAR_WIDTH
            const rotateLabel = labelW > r.w - LABEL_PAD_MM
            const showLabel =
              !compact &&
              (isRemnant || showWasteLabel) &&
              Math.min(r.w, r.h) >= (isRemnant ? 55 : WASTE_LABEL_MIN_MM) &&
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
                      setTooltipId(null)
                      setTooltipPinned(false)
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
              onPointerEnter={
                !compact && !dragging
                  ? () => {
                      if (!tooltipPinned) setTooltipId(p.id)
                    }
                  : undefined
              }
              onPointerLeave={
                !compact && !dragging
                  ? () => {
                      if (!tooltipPinned) setTooltipId(null)
                    }
                  : undefined
              }
              onClick={
                !compact
                  ? (e) => {
                      if (interactive) return
                      e.stopPropagation()
                      if (tooltipPinned && tooltipId === p.id) {
                        setTooltipPinned(false)
                        setTooltipId(null)
                      } else {
                        setTooltipId(p.id)
                        setTooltipPinned(true)
                      }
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
            {/* Érintés / kattintás: tooltip pin (húzás mellett is). */}
            {/* Tablet: bal felső sáv — tooltip pin húzás nélkül. */}
            {!compact && interactive ? (
              <rect
                x={p.x}
                y={p.y}
                width={Math.min(44, Math.max(18, p.w * 0.22))}
                height={Math.min(44, Math.max(18, p.h * 0.22))}
                fill="transparent"
                className="cursor-help"
                onPointerDown={(e) => {
                  e.stopPropagation()
                }}
                onClick={(e) => {
                  e.stopPropagation()
                  if (tooltipPinned && tooltipId === p.id) {
                    setTooltipPinned(false)
                    setTooltipId(null)
                  } else {
                    setTooltipId(p.id)
                    setTooltipPinned(true)
                  }
                }}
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
            const plan = planPieceLabel({
              drawWMm: p.w,
              drawHMm: p.h,
              szam: p.tetel.szam,
              megjegyzes: p.tetel.megjegyzes,
              M: feliratM
            })
            if (plan.mode === 'hidden') return null
            const fill = SZABAS.textSize
            const fontFamily = 'var(--font-sans), Inter, system-ui'
            /** Képernyő: min 10px, de a darabon belül marad (ne lógjon / ne vágódjon). */
            const fit = (desiredMm: number, maxMm: number) =>
              Math.min(Math.max(desiredMm, minFontMm), Math.max(maxMm, minFontMm * 0.85))
            // Szám középen (a nyomtatási +offset fölfelé tolná / levágná).
            const nx = p.x + p.w / 2
            const ny = p.y + p.h / 2
            const numFont =
              plan.mode === 'full'
                ? fit(plan.fontNumberMm, Math.min(p.h * 0.32, p.w * 0.28))
                : plan.mode === 'inline'
                  ? fit(plan.inlineFontMm, Math.min(p.w, p.h) * 0.45)
                  : fit(plan.numberOnlyFontMm, Math.min(p.w, p.h) * 0.55)
            const edgeFont = fit(
              plan.fontEdgeMm * 0.85,
              Math.min(p.h * 0.16, p.w * 0.12, numFont * 0.55)
            )
            const edgePadX = Math.max(edgeFont * 0.85, Math.min(p.w * 0.08, 14))
            const edgePadY = Math.max(edgeFont * 0.85, Math.min(p.h * 0.1, 14))

            return (
              <g
                key={`label-${p.id}`}
                clipPath={`url(#${clipPrefix}-${p.id})`}
                pointerEvents="none"
                className="tabular-nums"
                style={{ fontFamily }}
              >
                {plan.mode === 'full' ? (
                  <>
                    <text
                      x={nx}
                      y={ny}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={numFont}
                      fontWeight={700}
                      fill={fill}
                    >
                      {plan.numberText}
                    </text>
                    <text
                      x={nx}
                      y={p.y + p.h - edgePadY}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={edgeFont}
                      fontWeight={400}
                      fill={fill}
                      fillOpacity={0.85}
                    >
                      {plan.edgeW}
                    </text>
                    <text
                      x={p.x + edgePadX}
                      y={ny}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={edgeFont}
                      fontWeight={400}
                      fill={fill}
                      fillOpacity={0.85}
                      transform={`rotate(-90 ${p.x + edgePadX} ${ny})`}
                    >
                      {plan.edgeH}
                    </text>
                  </>
                ) : null}
                {plan.mode === 'inline' ? (
                  <text
                    x={nx}
                    y={ny}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={numFont}
                    fill={fill}
                    transform={
                      plan.inlineRotate
                        ? `rotate(-90 ${nx} ${ny})`
                        : undefined
                    }
                  >
                    <tspan fontWeight={700}>{plan.numberText}</tspan>
                    <tspan fontWeight={400}>{`  ${plan.inlineDims}`}</tspan>
                  </text>
                ) : null}
                {plan.mode === 'number' ? (
                  <text
                    x={nx}
                    y={ny}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={numFont}
                    fontWeight={700}
                    fill={fill}
                    transform={
                      plan.numberOnlyRotate
                        ? `rotate(-90 ${nx} ${ny})`
                        : undefined
                    }
                  >
                    {plan.numberText}
                  </text>
                ) : null}
              </g>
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
    {tooltipPiece && tooltipBox && !compact && typeof document !== 'undefined'
      ? createPortal(
          <div
            data-piece-tooltip
            role="tooltip"
            className="pointer-events-auto fixed z-[80] max-w-[220px] rounded-md border border-border bg-white px-2.5 py-1.5 text-[12px] leading-snug text-ink shadow-md"
            style={{
              left: tooltipBox.left,
              top: tooltipBox.top,
              transform: tooltipBox.transform
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            {tooltipPiece.tooltip.split('\n').map((line) => (
              <div key={line} className="whitespace-pre-wrap">
                {line}
              </div>
            ))}
          </div>,
          document.body
        )
      : null}
    </div>
  )
}
