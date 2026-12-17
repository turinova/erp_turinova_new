/**
 * Szabástérkép: mely rendeléssorokat módosította a keskenyekElokeszitese.
 */

import {
  keskenyekElokeszitese,
  minSzelesseg,
  type CsikBeallitas,
  type CsikSor,
  CSIK_ALAP
} from '@/lib/opti/engine/csikok'
import {
  panelsToCsikSorok,
  stripGyartasiId
} from '@/lib/opti/gyartasi-sorok'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'

export type ModositottOk = 'visszav' | 'szétv'

export type ModositottVagot = {
  id: string
  hossz: number
  szel: number
  db: number
  ok: ModositottOk | null
  jegyzet: string
}

export type ModositottSor = {
  forrasId: string
  eredeti: { hossz: number; szel: number; db: number }
  vagott: ModositottVagot[]
  /** Kikapcsolva (kihagy): élzárt oldal 130 alatt → figyelmeztetés. */
  elzartFigyelmeztetes: boolean
}

function parseOk(megjegyzes: string | undefined): ModositottOk | null {
  const m = megjegyzes ?? ''
  if (/sz[eé]tv/i.test(m)) return 'szétv'
  if (/visszav/i.test(m)) return 'visszav'
  return null
}

/** Élzárt oldal mérete a rendelés szerint (mm), ha van él. */
function elzartRovidOldalMm(p: CsikSor): number | null {
  const parse = (s?: string): [number, number] => {
    const m = /^(\d)-(\d)$/.exec((s ?? '').trim())
    return m ? [Number(m[1]), Number(m[2])] : [0, 0]
  }
  const [h1, s1] = parse(p.el1)
  const [h2, s2] = parse(p.el2)
  const keskenySzel = p.szel <= p.hossz
  const rovidEl = keskenySzel ? s1 + s2 : h1 + h2
  if (rovidEl <= 0) return null
  return Math.min(p.hossz, p.szel)
}

/**
 * Azok a rendeléssorok, ahol a gyártási id `id~N`, vagy a méret/db változott.
 * A `csikok.kihagy` nélküli futtatás adja a „módosult” listát; a figyelmeztetés
 * a jelenlegi kihagy állapotra vonatkozik.
 */
export function listModositottSorok(
  panels: OptiPanelDraft[],
  edgeMaterials: OptiEdgeMaterialOption[] | undefined,
  csikok: CsikBeallitas = CSIK_ALAP
): ModositottSor[] {
  const edgesById = new Map(
    (edgeMaterials ?? []).map((e) => [e.id, e] as const)
  )
  const base = panelsToCsikSorok(panels, edgesById)
  const byId = new Map(base.map((b) => [b.id, b] as const))
  // Listázáshoz a szabályokat futtatjuk kihagy nélkül, hogy látszódjon, mi változna.
  const { kihagy: _k, ...rest } = csikok
  const prepared = keskenyekElokeszitese(base, { ...rest, kihagy: [] })
  const kihagySet = new Set(csikok.kihagy ?? [])

  const groups = new Map<string, typeof prepared>()
  for (const s of prepared) {
    const fid = stripGyartasiId(s.id)
    const list = groups.get(fid) ?? []
    list.push(s)
    groups.set(fid, list)
  }

  const out: ModositottSor[] = []
  for (const [forrasId, vagottSorok] of groups) {
    const eredeti = byId.get(forrasId)
    if (!eredeti) continue
    const changed = vagottSorok.some(
      (v) =>
        v.id.includes('~') ||
        v.hossz !== eredeti.hossz ||
        v.szel !== eredeti.szel ||
        v.db !== eredeti.db
    )
    if (!changed) continue

    const kihagyva = kihagySet.has(forrasId)
    const rovid = elzartRovidOldalMm(eredeti)
    const minEl = csikok.minElzart ?? CSIK_ALAP.minElzart
    const elzartFigyelmeztetes =
      kihagyva && rovid != null && rovid < minEl - 0.01

    out.push({
      forrasId,
      eredeti: {
        hossz: eredeti.hossz,
        szel: eredeti.szel,
        db: eredeti.db
      },
      vagott: vagottSorok.map((v) => ({
        id: v.id,
        hossz: v.hossz,
        szel: v.szel,
        db: v.db,
        ok: parseOk(v.megjegyzes),
        jegyzet: (v.megjegyzes ?? '').trim()
      })),
      elzartFigyelmeztetes
    })
  }

  return out.sort((a, b) => a.forrasId.localeCompare(b.forrasId))
}

/** Figyelmeztetés szöveg — élzáró 130 mm alatt. */
export function elzartFigyelmeztetesSzoveg(minElzart = 130): string {
  return `Az élzáró ${minElzart} mm alatti oldalt nem tud zárni.`
}

/** minSzelesseg re-export tesztekhez / UI-hoz. */
export { minSzelesseg }
