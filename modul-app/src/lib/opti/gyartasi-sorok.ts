/**
 * Rendeléssorok → keskeny-csík előkészítés → gyártási sorok.
 * A savos parts és a gépcímke adat ebből készül, nem a nyers rendelésből.
 */

import {
  keskenyekElokeszitese,
  type CsikBeallitas,
  type CsikSor
} from '@/lib/opti/engine/csikok'
import type { CutMachineProfile } from '@/lib/opti/machine-profile'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import { CimkeEdgeError, panelEdgeCimke } from '@/lib/opti/szabas-cimke'

export type GyartasiSor = CsikSor & {
  /** Eredeti rendeléssor id (a ~ előtti rész). */
  forrasPanelId: string
}

/** Gyártási id → rendelés panel id (`uuid~2` → `uuid`). */
export function stripGyartasiId(id: string): string {
  return id.replace(/~\d+$/, '')
}

/**
 * Placement id → gyártási sor.
 * `uuid~2-1` → `uuid~2`; `uuid-1-1` → `uuid`.
 */
export function resolveGyartasiSor(
  placementId: string,
  sorok: GyartasiSor[]
): GyartasiSor {
  let id = placementId
  const tried = new Set<string>()
  while (!tried.has(id)) {
    tried.add(id)
    const hit = sorok.find((s) => s.id === id)
    if (hit) return hit
    const m = id.match(/^(.*)-\d+$/)
    if (!m) break
    id = m[1]
  }
  const prefix = sorok
    .filter(
      (s) => placementId === s.id || placementId.startsWith(`${s.id}-`)
    )
    .sort((a, b) => b.id.length - a.id.length)[0]
  if (prefix) return prefix
  throw new CimkeEdgeError(
    `Nincs gyártási sor ehhez a darabhoz: ${placementId}. Gépfájl nem készíthető.`
  )
}

export function resolvePanelFromGyartasi(
  sor: GyartasiSor,
  panels: OptiPanelDraft[]
): OptiPanelDraft {
  const hit = panels.find((p) => p.id === sor.forrasPanelId)
  if (hit) return hit
  throw new CimkeEdgeError(
    `Nincs rendeléssor a gyártási darabhoz: ${sor.id}. Gépfájl nem készíthető.`
  )
}

export function panelsToCsikSorok(
  panels: OptiPanelDraft[],
  edgesById: Map<string, OptiEdgeMaterialOption>
): GyartasiSor[] {
  return panels.map((panel) => {
    const edges = panelEdgeCimke(panel, edgesById)
    return {
      id: panel.id,
      forrasPanelId: panel.id,
      hossz: panel.grainMm,
      szel: panel.crossMm,
      db: panel.quantity,
      el1: edges.el1,
      el2: edges.el2,
      // panelEdgeCimke már packing + duplung + falc
      megjegyzes: edges.megjegyzes
    }
  })
}

export function buildGyartasiSorok(
  panels: OptiPanelDraft[],
  edgeMaterials: OptiEdgeMaterialOption[] | undefined,
  csikok: CsikBeallitas
): GyartasiSor[] {
  const edgesById = new Map(
    (edgeMaterials ?? []).map((e) => [e.id, e] as const)
  )
  const base = panelsToCsikSorok(panels, edgesById)
  return keskenyekElokeszitese(base, csikok).map((s) => ({
    ...s,
    forrasPanelId: stripGyartasiId(s.id)
  }))
}

export function gyartasiSorokForProfile(
  panels: OptiPanelDraft[],
  edgeMaterials: OptiEdgeMaterialOption[] | undefined,
  profile: CutMachineProfile
): GyartasiSor[] {
  return buildGyartasiSorok(panels, edgeMaterials, profile.csikok)
}
