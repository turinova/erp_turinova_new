'use client'

import { useEffect, useMemo, useState } from 'react'
import { Minus, Plus } from 'lucide-react'

import { SzabasTerkepBoardCanvas } from '@/components/quotes/szabas-terkep-board-canvas'
import { StatusBadge } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import type { OptiRunResult } from '@/lib/opti/build-optimize-request'
import type { CsikBeallitas } from '@/lib/opti/engine/csikok'
import type { PieceTooltipInfo } from '@/lib/opti/engine/darab-felirat'
import {
  tetelTooltipById,
  type LapDarab
} from '@/lib/opti/engine/munkalap'
import {
  tablaBeallitas,
  type Beallitas,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'
import {
  buildGyartasiSorok,
  resolveGyartasiSor
} from '@/lib/opti/gyartasi-sorok'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptimizationResult } from '@/lib/opti/optimization-types'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import { isSavosResult } from '@/lib/opti/szabas-plan'
import { resolveOrderPanel } from '@/lib/opti/szabas-cimke'
import {
  ELTEHETO_ALAP,
  type EltehetoMin
} from '@/lib/quotes/szabas-terkep-design'
import { cn } from '@/lib/utils'

export function OptiResultsStrip({
  result,
  sheetMaterials,
  panels,
  edgeMaterials,
  csikok,
  eltehetoMin = ELTEHETO_ALAP
}: {
  result: OptiRunResult
  sheetMaterials: OptiSheetMaterialOption[]
  panels: OptiPanelDraft[]
  edgeMaterials: OptiEdgeMaterialOption[]
  csikok?: CsikBeallitas
  eltehetoMin?: EltehetoMin
}) {
  const { materials } = result
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [boardIndexByMaterial, setBoardIndexByMaterial] = useState<
    Record<string, number>
  >({})

  useEffect(() => {
    const next: Record<string, number> = {}
    for (const m of materials) {
      next[m.material_id] = 0
    }
    setBoardIndexByMaterial(next)
    setExpanded(new Set())
  }, [materials])

  function toggle(materialId: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(materialId)) next.delete(materialId)
      else next.add(materialId)
      return next
    })
  }

  return (
    <section className="overflow-hidden rounded-lg border border-border border-l-[3px] border-l-ink bg-surface">
      <header className="border-b border-border bg-subtle px-3 py-2.5">
        <h2 className="text-h3 text-ink">1. Lapszabászat</h2>
        <p className="mt-0.5 text-hint text-ink-secondary">
          Vágási rajz — melyik táblán hol vannak a panelek. Nyisd ki az anyagot
          a rajzhoz.
        </p>
      </header>

      <div>
        {materials.map((materialResult, index) => {
          const sheet =
            sheetMaterials.find((s) => s.id === materialResult.material_id) ??
            null
          const isOpen = expanded.has(materialResult.material_id)
          const isLast = index === materials.length - 1

          return (
            <MaterialAccordion
              key={materialResult.material_id}
              materialResult={materialResult}
              sheet={sheet}
              panels={panels}
              edgeMaterials={edgeMaterials}
              csikok={csikok}
              eltehetoMin={eltehetoMin}
              isOpen={isOpen}
              isLast={isLast}
              boardIndex={boardIndexByMaterial[materialResult.material_id] ?? 0}
              onToggle={() => toggle(materialResult.material_id)}
              onBoardIndexChange={(pageZero) =>
                setBoardIndexByMaterial((prev) => ({
                  ...prev,
                  [materialResult.material_id]: pageZero
                }))
              }
            />
          )
        })}
      </div>
    </section>
  )
}

function optiMaterialTetelById(input: {
  materialResult: OptimizationResult
  sheet: OptiSheetMaterialOption | null
  panels: OptiPanelDraft[]
  edgeMaterials: OptiEdgeMaterialOption[]
  csikok?: CsikBeallitas
}): Record<string, PieceTooltipInfo> | undefined {
  if (!isSavosResult(input.materialResult)) return undefined
  const { terv, beallitas } = input.materialResult
  if (!terv.length) return undefined

  const materialPanels = input.sheet
    ? input.panels.filter((p) => p.sheetMaterialId === input.sheet!.id)
    : input.panels
  const adat: Record<string, LapDarab> = {}
  const gyartasi =
    input.csikok != null
      ? buildGyartasiSorok(materialPanels, input.edgeMaterials, input.csikok)
      : null

  const ensure = (id: string) => {
    if (adat[id]) return
    if (gyartasi) {
      try {
        const sor = resolveGyartasiSor(id, gyartasi)
        adat[id] = {
          hossz: sor.hossz,
          szel: sor.szel,
          megjegyzes: sor.megjegyzes || undefined,
          el1: sor.el1,
          el2: sor.el2
        }
        return
      } catch {
        /* fallback */
      }
    }
    try {
      const panel = resolveOrderPanel(id, input.panels)
      adat[id] = { hossz: panel.grainMm, szel: panel.crossMm }
    } catch {
      /* tetelek eldobja */
    }
  }

  for (const t of terv) {
    for (const s of t.savok) {
      for (const z of s.szeletek) {
        for (const d of z.darabok) ensure(d.id)
      }
    }
  }

  try {
    return tetelTooltipById({
      nev: input.materialResult.material_name,
      vastagsag: input.sheet?.thickness_mm ?? 18,
      terv,
      beallitas,
      adat
    })
  } catch {
    return undefined
  }
}

function MaterialAccordion({
  materialResult,
  sheet,
  panels,
  edgeMaterials,
  csikok,
  eltehetoMin,
  isOpen,
  isLast,
  boardIndex,
  onToggle,
  onBoardIndexChange
}: {
  materialResult: OptimizationResult
  sheet: OptiSheetMaterialOption | null
  panels: OptiPanelDraft[]
  edgeMaterials: OptiEdgeMaterialOption[]
  csikok?: CsikBeallitas
  eltehetoMin: EltehetoMin
  isOpen: boolean
  isLast: boolean
  boardIndex: number
  onToggle: () => void
  onBoardIndexChange: (pageZero: number) => void
}) {
  const savos = isSavosResult(materialResult)
  const tablak: Tabla[] = savos ? materialResult.terv : []
  const beallitas: Beallitas | null = savos ? materialResult.beallitas : null
  const safeIndex =
    tablak.length === 0 ? 0 : Math.min(Math.max(boardIndex, 0), tablak.length - 1)
  const tabla = tablak[safeIndex] ?? null
  const tb = tabla && beallitas ? tablaBeallitas(tabla, beallitas) : null

  const currentPlacements = useMemo(
    () =>
      materialResult.placements.filter(
        (p) => (p.board_id || 1) === safeIndex + 1
      ),
    [materialResult.placements, safeIndex]
  )

  const tetelById = useMemo(
    () =>
      isOpen
        ? optiMaterialTetelById({
            materialResult,
            sheet,
            panels,
            edgeMaterials,
            csikok
          })
        : undefined,
    [isOpen, materialResult, sheet, panels, edgeMaterials, csikok]
  )

  const panelId = `opti-material-${materialResult.material_id}`
  const empty = savos
    ? tablak.length === 0
    : materialResult.placements.length === 0

  return (
    <div className={cn('bg-surface', !isLast && 'border-b border-border')}>
      <button
        type="button"
        id={`${panelId}-header`}
        aria-expanded={isOpen}
        aria-controls={`${panelId}-content`}
        onClick={onToggle}
        className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-subtle/80"
      >
        <span className="shrink-0 text-ink-secondary" aria-hidden>
          {isOpen ? (
            <Minus className="size-4" strokeWidth={2} />
          ) : (
            <Plus className="size-4" strokeWidth={2} />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate text-body font-semibold text-ink">
          {materialResult.material_name}
        </span>
        <span className="flex flex-wrap items-center justify-end gap-1.5">
          {sheet ? (
            <StatusBadge tone="info">
              {sheet.length_mm}×{sheet.width_mm}mm
            </StatusBadge>
          ) : null}
          {materialResult.metrics.unplaced_count > 0 ? (
            <StatusBadge tone="danger">
              {materialResult.metrics.unplaced_count} kimaradt
            </StatusBadge>
          ) : null}
          <StatusBadge tone="neutral">
            {materialResult.metrics.boards_used} tábla
          </StatusBadge>
          <StatusBadge tone="neutral">
            {(materialResult.metrics.total_cut_length_mm / 1000).toFixed(1)} m
            vágás
          </StatusBadge>
        </span>
      </button>

      {isOpen ? (
        <div
          id={`${panelId}-content`}
          role="region"
          aria-labelledby={`${panelId}-header`}
          className="border-t border-border bg-white p-4"
        >
          {!savos ? (
            <p className="py-8 text-center text-body text-ink-secondary">
              A táblakiosztás nem jeleníthető meg.
            </p>
          ) : null}

          {savos && tabla && beallitas && tb ? (
            <div
              className="pointer-events-none mx-auto w-full max-w-[700px] overflow-hidden rounded-md"
              style={{ aspectRatio: `${tb.hossz} / ${tb.szel}` }}
            >
              <SzabasTerkepBoardCanvas
                boardWidthMm={tb.hossz}
                boardHeightMm={tb.szel}
                placements={currentPlacements}
                colorSourcePlacements={materialResult.placements}
                panels={panels}
                material={sheet}
                tabla={tabla}
                beallitas={beallitas}
                edgeMaterials={edgeMaterials}
                csikok={csikok}
                eltehetoMin={eltehetoMin}
                tetelById={tetelById}
              />
            </div>
          ) : null}

          {savos && tablak.length > 1 ? (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {tablak.map((_, i) => {
                const active = i === safeIndex
                return (
                  <Button
                    key={i}
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onBoardIndexChange(i)}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'min-w-8 tabular-nums',
                      active &&
                        'border-ink bg-subtle font-semibold text-ink ring-1 ring-ink'
                    )}
                  >
                    {i + 1}
                  </Button>
                )
              })}
            </div>
          ) : null}

          {empty ? (
            <p className="py-8 text-center text-body text-ink-secondary">
              Ezen az anyagon egy panel sem fért el.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
