/**
 * Munkalap tétel Él (m): kész panelméret + élanyagonkénti ráhagyás.
 * A gyártási (csík) méret és a lerakott Db nem számít bele.
 */

import { elIgenyM } from '@/lib/opti/quote-calculations'
import type { Munkalap } from '@/lib/opti/engine/munkalap'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import { resolveOrderPanel } from '@/lib/opti/szabas-cimke'
import { panelFerdeEdgeLengthMm } from '@/lib/opti/szogvagas-preview'

export type ElIgenySor = { kod: string; m: number }

function elKod(raw: string): string {
  const t = raw.trim()
  if (/^falc$/i.test(t) || /^falc\b/i.test(t)) return 'FALC'
  return t
}

/** szétv Ndb: egy lerakott gyártási darab N kész darab. */
export function keszDbMegjegyzesbol(note: string | undefined): number {
  const m = /sz[eé]tv\w*\s*(\d+)\s*db/i.exec(note ?? '')
  const n = m ? Number(m[1]) : 1
  return Number.isFinite(n) && n > 1 ? n : 1
}

/** Egy kész darab élanyag-igénye, kódonként, ráhagyással. */
export function panelEgyDarabElIgeny(
  panel: OptiPanelDraft,
  edgesById: Map<string, OptiEdgeMaterialOption>
): ElIgenySor[] {
  const acc = new Map<
    string,
    { kod: string; hosszMm: number; oldalDb: number; rahagyasMm: number }
  >()
  const order: string[] = []

  const add = (edgeId: string | null, lengthMm: number) => {
    if (!edgeId || !(lengthMm > 0)) return
    const em = edgesById.get(edgeId)
    const kod = elKod(em?.machine_code ?? '')
    if (!kod) return
    const rahagyasMm = Number(em?.allowance_mm) || 0
    const cur = acc.get(edgeId)
    if (cur) {
      cur.hosszMm += lengthMm
      cur.oldalDb += 1
    } else {
      acc.set(edgeId, { kod, hosszMm: lengthMm, oldalDb: 1, rahagyasMm })
      order.push(edgeId)
    }
  }

  add(panel.edgeAId, panel.grainMm)
  add(panel.edgeCId, panel.grainMm)
  add(panel.edgeBId, panel.crossMm)
  add(panel.edgeDId, panel.crossMm)

  const ferdeMm = panelFerdeEdgeLengthMm(panel)
  if (ferdeMm > 0.5) add(panel.edgeFerdeId, ferdeMm)

  const byKod = new Map<string, number>()
  const kodOrder: string[] = []
  for (const edgeId of order) {
    const row = acc.get(edgeId)!
    const m = elIgenyM(row.hosszMm, row.oldalDb, row.rahagyasMm)
    if (!byKod.has(row.kod)) kodOrder.push(row.kod)
    byKod.set(row.kod, (byKod.get(row.kod) ?? 0) + m)
  }
  return kodOrder.map((kod) => ({ kod, m: byKod.get(kod)! }))
}

/** Kiadott / nyomtatandó munkalap darabjaira ráírja az Él (m) alapadatot. */
export function enrichMunkalapElIgeny(
  lap: Munkalap,
  panels: OptiPanelDraft[],
  edgeMaterials: OptiEdgeMaterialOption[]
): Munkalap {
  const edgesById = new Map(edgeMaterials.map((e) => [e.id, e] as const))
  return {
    ...lap,
    anyagok: lap.anyagok.map((anyag) => {
      const adat = { ...anyag.adat }
      for (const id of Object.keys(adat)) {
        const darab = adat[id]
        if (!darab) continue
        try {
          const panel = resolveOrderPanel(id, panels)
          adat[id] = {
            ...darab,
            elIgeny: panelEgyDarabElIgeny(panel, edgesById),
            keszDb: keszDbMegjegyzesbol(darab.megjegyzes)
          }
        } catch {
          adat[id] = { ...darab }
        }
      }
      return { ...anyag, adat }
    })
  }
}
