/**
 * Munkalap élzáró összesítő — ugyanaz az aggregáció / sorrend,
 * mint az ajánlat PDF „Élzáró összesítő” táblája.
 */

import {
  formatEdgeMaterialLabel,
  type OptiEdgeMaterialOption
} from '@/lib/opti/queries'

export type MunkalapElzaroSor = {
  anyag: string
  elzaro: string
  /** Gépfájl el1Nev / el2Nev (machine_code). */
  jel: string
  /** Méter, kerekítés nélkül. */
  hosszM: number
}

export type MunkalapElzaroLineInput = {
  material_name: string
  edges: Array<{
    edge_name: string
    length_m: number
    edge_material_id?: string | null
  }>
}

function edgeJel(
  edgeMaterials: OptiEdgeMaterialOption[],
  edge: { edge_name: string; edge_material_id?: string | null }
): string {
  const byId = edge.edge_material_id
    ? edgeMaterials.find((e) => e.id === edge.edge_material_id)
    : undefined
  const byLabel =
    byId ??
    edgeMaterials.find(
      (e) => formatEdgeMaterialLabel(e) === edge.edge_name.trim()
    )
  const raw = (byLabel?.machine_code ?? '').trim()
  if (!raw) return edge.edge_name.trim()
  if (/^falc$/i.test(raw) || /^falc\b/i.test(raw)) return 'FALC'
  return raw
}

/**
 * PDF-pel egyező Map-aggregáció: anyag × élzáró név, beszúrási sorrend.
 */
export function buildMunkalapElzarok(
  lines: MunkalapElzaroLineInput[],
  edgeMaterials: OptiEdgeMaterialOption[]
): MunkalapElzaroSor[] {
  const map = new Map<string, MunkalapElzaroSor>()
  for (const line of lines) {
    const anyag = line.material_name || ''
    for (const edge of line.edges) {
      const elzaro = edge.edge_name || ''
      const key = `${anyag}_${elzaro}`
      const existing = map.get(key)
      const hosszM = Number(edge.length_m) || 0
      if (existing) {
        existing.hosszM += hosszM
      } else {
        map.set(key, {
          anyag,
          elzaro,
          jel: edgeJel(edgeMaterials, edge),
          hosszM
        })
      }
    }
  }
  return Array.from(map.values())
}
