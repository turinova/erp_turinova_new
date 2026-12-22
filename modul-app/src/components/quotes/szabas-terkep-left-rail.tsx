'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import { SzabasTerkepBoardCanvas } from '@/components/quotes/szabas-terkep-board-canvas'
import {
  buildGyartasiSorok,
  type GyartasiSor
} from '@/lib/opti/gyartasi-sorok'
import { Button } from '@/components/ui/button'
import type { CsikBeallitas } from '@/lib/opti/engine/csikok'
import {
  HATAROK,
  tervHibak,
  type Hatarok,
  type TervHiba
} from '@/lib/opti/engine/ellenorzes'
import type { SavosResult } from '@/lib/opti/engine/savos-adapter'
import { forgatasokSzama } from '@/lib/opti/engine/savos-adapter'
import {
  tablaBeallitas,
  type Beallitas,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type {
  OptimizationResult,
  Placement
} from '@/lib/opti/optimization-types'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import {
  ELTEHETO_ALAP,
  type EltehetoMin
} from '@/lib/quotes/szabas-terkep-design'
import { cn } from '@/lib/utils'

export type SzabasTerkepLeftRailProps = {
  status: 'loading' | 'ready' | 'error' | 'empty'
  errorMessage?: string | null
  materials: OptimizationResult[]
  sheetMaterials: OptiSheetMaterialOption[]
  panels?: OptiPanelDraft[]
  edgeMaterials?: OptiEdgeMaterialOption[]
  csikok?: CsikBeallitas
  gyartasiSorok?: GyartasiSor[] | null
  /** Eltehető maradék küszöb (gépprofil). */
  eltehetoMin?: EltehetoMin
  /** Mentett terv táblái a kiválasztott anyaghoz — élő forgatásszám. */
  selectedTerv?: Tabla[] | null
  selectedBeallitas?: Beallitas | null
  /** Tervvel mentett határok (tervHibak). */
  hatarok?: Partial<Hatarok> | null
  selectedMaterialId: string | null
  selectedBoardId: number | null
  onSelectMaterial: (materialId: string) => void
  onSelectBoard: (boardId: number) => void
  /** Anyag-felülírás összefoglaló (CURSOR 12.). */
  overrideLabel?: string | null
  onOpenSettings?: () => void
  onResetOverride?: () => void
  /** Anyagonként megspórolt táblák (10 mm szélezés). */
  sporoltByMaterialId?: Record<string, number>
  /** Műhelyszabály által módosított rendeléssorok száma (ezen az anyagon). */
  modositottSorCount?: number
  onOpenModositott?: () => void
}

function BoardThumb({
  thumbW,
  thumbH,
  placements,
  colorSourcePlacements,
  panels,
  material,
  tabla,
  beallitas,
  edgeMaterials,
  csikok,
  gyartasiSorok,
  eltehetoMin
}: {
  thumbW: number
  thumbH: number
  placements: Placement[]
  colorSourcePlacements: Placement[]
  panels: OptiPanelDraft[]
  material: OptiSheetMaterialOption | null
  tabla: Tabla | null
  beallitas: Beallitas | null
  edgeMaterials?: OptiEdgeMaterialOption[]
  csikok?: CsikBeallitas
  gyartasiSorok?: GyartasiSor[] | null
  eltehetoMin: EltehetoMin
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true)
      },
      { root: null, rootMargin: '120px', threshold: 0.01 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className="pointer-events-none w-[88px] shrink-0 overflow-hidden rounded-md border border-border"
      style={{ aspectRatio: `${thumbW} / ${thumbH}` }}
    >
      {visible ? (
        <SzabasTerkepBoardCanvas
          boardWidthMm={thumbW}
          boardHeightMm={thumbH}
          placements={placements}
          colorSourcePlacements={colorSourcePlacements}
          panels={panels}
          material={material}
          tabla={tabla}
          beallitas={beallitas}
          edgeMaterials={edgeMaterials}
          csikok={csikok}
          gyartasiSorok={gyartasiSorok}
          eltehetoMin={eltehetoMin}
          compact
        />
      ) : null}
    </div>
  )
}

function placementsByBoard(placements: Placement[]) {
  const map = new Map<number, Placement[]>()
  for (const p of placements) {
    const boardId = p.board_id || 1
    const list = map.get(boardId)
    if (list) list.push(p)
    else map.set(boardId, [p])
  }
  return map
}

function boardFillPct(
  boardPlacements: Placement[],
  boardW: number,
  boardH: number
): number {
  const area = Math.max(boardW, 1) * Math.max(boardH, 1)
  const used = boardPlacements.reduce((sum, p) => sum + p.w_mm * p.h_mm, 0)
  return Math.round((used / area) * 100)
}

function SectionLabel({ children }: { children: string }) {
  return (
    <p className="mb-1 px-2 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
      {children}
    </p>
  )
}

function selectRowClass(active: boolean) {
  return cn(
    'group relative w-full rounded-md text-left transition-colors duration-fast',
    active
      ? 'bg-primary-soft text-ink'
      : 'text-ink-secondary hover:bg-subtle hover:text-ink'
  )
}

export function SzabasTerkepLeftRail({
  status,
  errorMessage,
  materials,
  sheetMaterials,
  panels = [],
  edgeMaterials,
  csikok,
  gyartasiSorok,
  eltehetoMin = ELTEHETO_ALAP,
  selectedTerv = null,
  selectedBeallitas = null,
  hatarok = null,
  selectedMaterialId,
  selectedBoardId,
  onSelectMaterial,
  onSelectBoard,
  overrideLabel = null,
  onOpenSettings,
  onResetOverride,
  sporoltByMaterialId,
  modositottSorCount = 0,
  onOpenModositott
}: SzabasTerkepLeftRailProps) {
  const selected = useMemo(
    () => materials.find((m) => m.material_id === selectedMaterialId) ?? null,
    [materials, selectedMaterialId]
  )

  const sheet = useMemo(
    () =>
      selected
        ? (sheetMaterials.find((s) => s.id === selected.material_id) ?? null)
        : null,
    [selected, sheetMaterials]
  )

  const materialPanels = useMemo(
    () =>
      selected
        ? panels.filter((p) => p.sheetMaterialId === selected.material_id)
        : [],
    [panels, selected]
  )

  const gyartasi = useMemo(() => {
    if (gyartasiSorok !== undefined) return gyartasiSorok
    if (!csikok || materialPanels.length === 0) return null
    return buildGyartasiSorok(materialPanels, edgeMaterials, csikok)
  }, [gyartasiSorok, csikok, materialPanels, edgeMaterials])

  const boardMap = useMemo(
    () => (selected ? placementsByBoard(selected.placements) : new Map()),
    [selected]
  )

  const boardIds = useMemo(() => {
    // Motor sorrendje (állók egymás után) — ne rendezgessük át.
    if (selectedTerv?.length) {
      return selectedTerv.map((_, i) => i + 1)
    }
    return Array.from(boardMap.keys()).sort((a, b) => a - b)
  }, [boardMap, selectedTerv])

  const boardW = selected?.debug?.board_width || sheet?.width_mm || 1
  const boardH = selected?.debug?.board_height || sheet?.length_mm || 1

  const forgatasok = useMemo(() => {
    if (selectedTerv?.length && selectedBeallitas) {
      return selectedTerv.map((t) =>
        forgatasokSzama(t, selectedBeallitas.furesz)
      )
    }
    if (selected && Array.isArray((selected as SavosResult).forgatasok)) {
      return (selected as SavosResult).forgatasok
    }
    return null
  }, [selected, selectedTerv, selectedBeallitas])

  const hibakByTabla = useMemo(() => {
    const map = new Map<number, TervHiba[]>()
    if (!selectedTerv?.length || !selectedBeallitas) return map
    const h =
      hatarok ??
      (selected as SavosResult | null)?.hatarok ??
      HATAROK
    const hibak = tervHibak(selectedTerv, selectedBeallitas, h)
    for (const item of hibak) {
      const list = map.get(item.tabla) ?? []
      list.push(item)
      map.set(item.tabla, list)
    }
    return map
  }, [selectedTerv, selectedBeallitas, hatarok, selected])

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto px-2 py-3">
      <section>
        <SectionLabel>Anyag</SectionLabel>
        {status === 'loading' ? (
          <p className="px-2 text-hint text-ink-secondary">Optimalizálás…</p>
        ) : null}
        {status === 'error' ? (
          <p className="px-2 text-hint text-danger-ink">
            {errorMessage ?? 'Az optimalizálás sikertelen.'}
          </p>
        ) : null}
        {status === 'empty' ? (
          <p className="px-2 text-hint text-ink-secondary">
            Nincs táblás anyag ezen az ajánlaton.
          </p>
        ) : null}
        {status === 'ready' ? (
          <div className="flex flex-col gap-0.5">
            {materials.map((m) => {
              const active = m.material_id === selectedMaterialId
              const mat = sheetMaterials.find((s) => s.id === m.material_id)
              const grain = Boolean(mat?.grain_direction)
              const sporolt =
                sporoltByMaterialId?.[m.material_id] ??
                m.szelezesselSporolt ??
                0
              return (
                <button
                  key={m.material_id}
                  type="button"
                  onClick={() => onSelectMaterial(m.material_id)}
                  className={cn(
                    selectRowClass(active),
                    'flex min-h-8 flex-col justify-center gap-0.5 px-2 py-1.5'
                  )}
                  aria-current={active ? 'true' : undefined}
                >
                  {active ? (
                    <span
                      className="absolute bottom-1 left-0 top-1 w-1 rounded-r-sm bg-primary"
                      aria-hidden
                    />
                  ) : null}
                  <span
                    className={cn(
                      'text-[13px] leading-snug break-words whitespace-normal',
                      active ? 'font-semibold' : 'font-medium'
                    )}
                  >
                    {m.material_name}
                  </span>
                  <span className="text-hint tabular-nums text-ink-muted">
                    {grain
                      ? `Szálirányos, ${m.metrics.boards_used} tábla`
                      : `${m.metrics.boards_used} tábla`}
                  </span>
                  {sporolt > 0 ? (
                    <span className="text-[11px] leading-snug text-ink">
                      10 mm szélezés · {sporolt} táblával kevesebb
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : null}
      </section>

      {status === 'ready' && selected && (onOpenSettings || onOpenModositott) ? (
        <section className="shrink-0 space-y-1.5 border-b border-border px-2 py-2">
          {onOpenSettings ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={onOpenSettings}
            >
              Beállítások
            </Button>
          ) : null}
          {onOpenModositott && modositottSorCount > 0 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={onOpenModositott}
            >
              {modositottSorCount} sor módosult
            </Button>
          ) : null}
          {overrideLabel ? (
            <div className="space-y-1">
              <p className="text-[11px] leading-snug text-ink-secondary">
                {overrideLabel}
              </p>
              {onResetOverride ? (
                <button
                  type="button"
                  className="text-[11px] text-ink-muted underline-offset-2 hover:underline"
                  onClick={onResetOverride}
                >
                  Vissza az alapra
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {status === 'ready' && selected ? (
        <section className="min-h-0 flex-1">
          <SectionLabel>Táblák</SectionLabel>
          {boardIds.length === 0 ? (
            <p className="px-2 text-hint text-ink-secondary">
              Ezen az anyagon nincs elhelyezett panel.
            </p>
          ) : (
            <div className="flex flex-col gap-0.5">
              {boardIds.map((boardId, index) => {
                const list = boardMap.get(boardId) ?? []
                const active = boardId === selectedBoardId
                const tabla: Tabla | null =
                  selectedTerv?.[boardId - 1] ?? null
                const tb =
                  tabla && selectedBeallitas
                    ? tablaBeallitas(tabla, selectedBeallitas)
                    : null
                const thumbW = tb?.hossz ?? boardW
                const thumbH = tb?.szel ?? boardH
                const pct = boardFillPct(list, thumbW, thumbH)
                const nForg = forgatasok?.[boardId - 1] ?? 0
                const boardHibak = hibakByTabla.get(boardId) ?? []
                const forgatasText =
                  nForg <= 0
                    ? null
                    : nForg === 1
                      ? '1 forgatás'
                      : `${nForg} forgatás`
                const allasLabel = tabla?.allo ? 'Álló' : 'Fekvő'
                return (
                  <button
                    key={boardId}
                    type="button"
                    data-szabas-board={boardId}
                    onClick={() => onSelectBoard(boardId)}
                    className={cn(
                      selectRowClass(active),
                      'flex items-start gap-2 px-2 py-1.5'
                    )}
                    aria-current={active ? 'true' : undefined}
                  >
                    {active ? (
                      <span
                        className="absolute bottom-1 left-0 top-1 w-1 rounded-r-sm bg-primary"
                        aria-hidden
                      />
                    ) : null}
                    <BoardThumb
                      thumbW={thumbW}
                      thumbH={thumbH}
                      placements={list}
                      colorSourcePlacements={selected.placements}
                      panels={panels}
                      material={sheet}
                      tabla={tabla}
                      beallitas={selectedBeallitas}
                      edgeMaterials={edgeMaterials}
                      csikok={csikok}
                      gyartasiSorok={gyartasi}
                      eltehetoMin={eltehetoMin}
                    />
                    <span className="min-w-0 pt-0.5 text-[13px] leading-snug">
                      <span
                        className={cn(
                          'block',
                          active ? 'font-semibold' : 'font-medium'
                        )}
                      >
                        {index + 1}. tábla
                      </span>
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink">
                        {allasLabel}
                      </span>
                      <span className="block text-hint tabular-nums text-ink-muted">
                        {pct}% tele
                      </span>
                      {forgatasText ? (
                        <span className="mt-0.5 block text-hint tabular-nums text-ink-muted">
                          {forgatasText}
                        </span>
                      ) : null}
                      {boardHibak.map((h, i) => (
                        <span
                          key={`${h.suly}-${i}-${h.szoveg}`}
                          className="mt-0.5 block rounded px-1 py-0.5 text-[11px] font-medium leading-snug text-danger-ink bg-danger-soft"
                          title={
                            h.suly === 'hiba'
                              ? 'Hiba — gépfájl nem tölthető le'
                              : 'Figyelmeztetés — letöltés előtt rákérdezünk'
                          }
                        >
                          {h.szoveg}
                        </span>
                      ))}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      ) : null}
    </div>
  )
}
