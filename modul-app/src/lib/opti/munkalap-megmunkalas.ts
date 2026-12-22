/**
 * Munkalap megmunkálás nyomtatáskor: pánthely és szögvágás a PDF szövegével.
 * A gépcímke megjegyzését nem írja át.
 */

import type { Munkalap, MunkalapSzogKartya } from '@/lib/opti/engine/munkalap'
import {
  panthelyEdgeMm,
  panthelySideText,
  type OptiPanelDraft
} from '@/lib/opti/panel-draft'
import type { OptiSheetMaterialOption } from '@/lib/opti/queries'
import { resolveOrderPanel, sanitizeCimkeMegjegyzes } from '@/lib/opti/szabas-cimke'
import {
  countSzogCuts,
  resolveSzogCorners,
  szogShapeSummaryLabel
} from '@/lib/opti/szogvagas-preview'
import {
  buildSzogPdfDiagramSvg,
  buildSzogPdfEdgeGroups
} from '@/lib/quotes/szog-pdf-diagram'

/** Ugyanaz a mondat, mint az ajánlat PDF szabásjegyzék Egyéb oszlopa. */
export function panthelyPdfMegjegyzes(panel: {
  panthelyfurasQuantity: number
  panthelyfurasOldal: 'hosszu' | 'rovid' | null
  grainMm: number
  crossMm: number
}): string | null {
  if (!(panel.panthelyfurasQuantity > 0)) return null
  if (!panel.panthelyfurasOldal) {
    return `Pánthelyfúrás (${panel.panthelyfurasQuantity})`
  }
  return `Pánthelyfúrás ${panel.panthelyfurasQuantity} db – ${panthelySideText(
    panel.panthelyfurasOldal,
    panel.grainMm,
    panel.crossMm
  )} (${panthelyEdgeMm(
    panel.grainMm,
    panel.crossMm,
    panel.panthelyfurasOldal
  )} mm)`
}

export function szogPdfMegjegyzes(panel: OptiPanelDraft): string | null {
  if (!panel.szogvagas) return null
  const corners = resolveSzogCorners({
    grainMm: panel.grainMm,
    crossMm: panel.crossMm,
    corners: panel.szogCorners,
    szogKind: panel.szogKind,
    szogTrapShortMm: panel.szogTrapShortMm,
    szogTrapAxis: panel.szogTrapAxis
  })
  if (countSzogCuts(corners) === 0) return null
  return (
    szogShapeSummaryLabel({
      szogvagas: true,
      grainMm: panel.grainMm,
      crossMm: panel.crossMm,
      szogCorners: panel.szogCorners,
      szogKind: panel.szogKind,
      szogTrapShortMm: panel.szogTrapShortMm,
      szogTrapAxis: panel.szogTrapAxis
    }) || 'Szögvágás'
  )
}

function hozzafuz(meglevo: string | undefined, extra: string | null): string | undefined {
  if (!extra) return meglevo
  const alap = (meglevo ?? '').trim()
  if (!alap || alap === '-') return extra
  if (alap.toLowerCase().includes(extra.toLowerCase())) return alap
  return sanitizeCimkeMegjegyzes(`${alap}, ${extra}`) ?? extra
}

/** PDF szög-rajz fekete-fehérre a munkalap nyomtatásához. */
export function szogRajzFeketeFeher(svg: string): string {
  return svg
    .replace(/#f1f5f9/gi, '#ffffff')
    .replace(/#e8eaed/gi, '#ffffff')
    .replace(/#94a3b8/gi, '#000000')
    .replace(/#e2e8f0/gi, '#000000')
    .replace(/#18181B/gi, '#000000')
    .replace(/#64748b/gi, '#000000')
    .replace(/#334155/gi, '#000000')
    .replace(/rx="2"/g, 'rx="0"')
}

function szogKartya(
  panel: OptiPanelDraft,
  sheet: OptiSheetMaterialOption | undefined
): MunkalapSzogKartya | null {
  if (!szogPdfMegjegyzes(panel)) return null
  const diagramInput = {
    id: panel.id,
    grainMm: panel.grainMm,
    crossMm: panel.crossMm,
    showGrain: Boolean(sheet?.grain_direction),
    szogCorners: panel.szogCorners,
    szogKind: panel.szogKind,
    szogTrapShortMm: panel.szogTrapShortMm,
    szogTrapAxis: panel.szogTrapAxis,
    edgeALabel: panel.edgeALabel || null,
    edgeBLabel: panel.edgeBLabel || null,
    edgeCLabel: panel.edgeCLabel || null,
    edgeDLabel: panel.edgeDLabel || null,
    edgeFerdeLabel: panel.edgeFerdeLabel || null
  }
  return {
    kod: sheet?.machine_code?.trim() || panel.sheetMaterialName || '',
    db: panel.quantity,
    jeloles: panel.marking?.trim() || undefined,
    szabas: `${panel.grainMm} × ${panel.crossMm} mm`,
    alak: szogPdfMegjegyzes(panel) || 'Szögvágás',
    elek: buildSzogPdfEdgeGroups(diagramInput),
    svg: szogRajzFeketeFeher(buildSzogPdfDiagramSvg(diagramInput))
  }
}

/**
 * Nyomtatandó munkalap: megjegyzés a panel megmunkálásából, szögkártyák a külön laphoz.
 */
export function enrichMunkalapMegmunkalas(
  lap: Munkalap,
  panels: OptiPanelDraft[],
  sheetMaterials: OptiSheetMaterialOption[] = []
): Munkalap {
  const sheets = new Map(sheetMaterials.map((s) => [s.id, s] as const))
  const anyagIds = new Set(
    lap.anyagok.map((a) => a.anyagId).filter((id): id is string => Boolean(id))
  )
  const anyagok = lap.anyagok.map((anyag) => {
    const adat = { ...anyag.adat }
    for (const id of Object.keys(adat)) {
      const darab = adat[id]
      if (!darab) continue
      try {
        const panel = resolveOrderPanel(id, panels)
        let megjegyzes = darab.megjegyzes
        megjegyzes = hozzafuz(megjegyzes, panthelyPdfMegjegyzes(panel))
        const szog = szogPdfMegjegyzes(panel)
        megjegyzes = hozzafuz(megjegyzes, szog)
        adat[id] = szog
          ? { ...darab, megjegyzes, szogKartya: true }
          : { ...darab, megjegyzes }
      } catch {
        adat[id] = { ...darab }
      }
    }
    return { ...anyag, adat }
  })

  const szogKartyak = panels
    .filter((p) => !anyagIds.size || anyagIds.has(p.sheetMaterialId))
    .map((p) => szogKartya(p, sheets.get(p.sheetMaterialId)))
    .filter((k): k is MunkalapSzogKartya => k != null)

  return {
    ...lap,
    anyagok,
    ...(szogKartyak.length ? { szogKartyak } : {})
  }
}