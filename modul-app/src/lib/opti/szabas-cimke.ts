/**
 * VÉGLEGES gépcímke / élzárás szabály (Gabbiani xPrg + Sigma .012 közös adat).
 * Felülírja a korábbi élzárás-utasításokat. Az Excel-exportot nem érinti.
 */

import type { DarabAdat } from '@/lib/opti/engine/savos-kimenet'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'

export type CimkeEdgeResult = Pick<
  DarabAdat,
  'el1' | 'el1Nev' | 'el2' | 'el2Nev' | 'megjegyzes'
> & {
  warnings: string[]
}

export class CimkeEdgeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CimkeEdgeError'
  }
}

/** UI / throw: túl sok élanyag egy darabon (max 2 a címkén). */
export function cimkeTooManyEdgesMessage(count: number): string {
  return `${count} élanyag, a címkén csak 2 fér el`
}

type Side = { id: string | null; axis: 'hossz' | 'szel' }

type Acc = {
  code: string
  hossz: number
  szel: number
  thicknessMm: number
  /** A→C→B→D első találat indexe */
  firstSeen: number
}

function isFalcCode(code: string): boolean {
  return /^falc$/i.test(code.trim()) || /^falc\b/i.test(code.trim())
}

/** FALC mindig nagybetűvel a címkén; egyébként trim. */
function normalizeEdgeCode(code: string): string {
  const t = code.trim()
  return isFalcCode(t) ? 'FALC' : t
}

const CIMKE_ANYAG_MAX = 40

/** Összehasonlítás: kötőjel / szóköz / kis-nagybetű nem számít. */
function normAnyagKey(s: string): string {
  return s.toLowerCase().replace(/[-\s]+/g, '')
}

/** ≤2 anyag: FALC második; különben vékonyabb előbb. */
function sortCimkeMaterials(materials: Acc[]): Acc[] {
  if (materials.length !== 2) return materials
  const out = [...materials]
  const falcIdx = out.findIndex((m) => isFalcCode(m.code))
  if (falcIdx === 0) {
    out.reverse()
  } else if (falcIdx < 0) {
    out.sort((a, b) => {
      if (a.thicknessMm !== b.thicknessMm) {
        return a.thicknessMm - b.thicknessMm
      }
      return a.firstSeen - b.firstSeen
    })
  }
  return out
}

/**
 * Élanyagok machine_code szerint összevonva.
 * Hossz = A/C db, szel = B/D db. Sorrend: FALC második; különben vékonyabb előbb.
 * >2 kód + FALC: FALC a megjegyzésbe (`FALC h-sz`), a 2 valódi élanyag az el1/el2.
 * >2 FALC nélkül (vagy FALC után még >2): CimkeEdgeError.
 */
export function panelEdgeCimke(
  panel: OptiPanelDraft,
  edgesById: Map<string, OptiEdgeMaterialOption>
): CimkeEdgeResult {
  const sides: Side[] = [
    { id: panel.edgeAId, axis: 'hossz' },
    { id: panel.edgeCId, axis: 'hossz' },
    { id: panel.edgeBId, axis: 'szel' },
    { id: panel.edgeDId, axis: 'szel' }
  ]

  const byCode = new Map<string, Acc>()
  const orderKeys: string[] = []
  const warnings: string[] = []
  let seenIdx = 0

  for (const side of sides) {
    if (!side.id) continue
    const em = edgesById.get(side.id)
    const raw = (em?.machine_code ?? '').trim()
    if (!raw) {
      throw new CimkeEdgeError(
        `Élzáró machine_code hiányzik (panel ${panel.grainMm}×${panel.crossMm}, él ${side.id.slice(0, 8)}…). Gépfájl nem készíthető.`
      )
    }
    const code = normalizeEdgeCode(raw)
    if (code.length > 12) {
      warnings.push(
        `machine_code hosszabb 12 karakternél: „${code}” (${panel.grainMm}×${panel.crossMm})`
      )
    }
    let acc = byCode.get(code)
    if (!acc) {
      acc = {
        code,
        hossz: 0,
        szel: 0,
        thicknessMm: Number(em?.thickness_mm) || 0,
        firstSeen: seenIdx
      }
      byCode.set(code, acc)
      orderKeys.push(code)
    }
    if (side.axis === 'hossz') acc.hossz++
    else acc.szel++
    seenIdx++
  }

  let materials = orderKeys.map((k) => byCode.get(k)!)
  let falcOverflowNote: string | undefined

  if (materials.length > 2) {
    const falc = materials.find((m) => isFalcCode(m.code))
    if (falc) {
      falcOverflowNote = `FALC ${falc.hossz}-${falc.szel}`
      materials = materials.filter((m) => !isFalcCode(m.code))
    }
    if (materials.length > 2) {
      throw new CimkeEdgeError(cimkeTooManyEdgesMessage(materials.length))
    }
  }

  materials = sortCimkeMaterials(materials)

  const p1 = materials[0]
  const p2 = materials[1]

  const notes: string[] = []
  if (falcOverflowNote) notes.push(falcOverflowNote)
  if (panel.marking?.trim()) notes.push(panel.marking.trim())
  if (panel.duplungolas && !notes.some((n) => /duplung/i.test(n))) {
    notes.push('duplung')
  }
  if (
    !falcOverflowNote &&
    materials.some((m) => isFalcCode(m.code)) &&
    !notes.some((n) => /^falc$/i.test(n.trim()))
  ) {
    notes.push('falc')
  }

  return {
    el1: p1 ? `${p1.hossz}-${p1.szel}` : '0-0',
    el1Nev: p1?.code ?? '',
    el2: p2 ? `${p2.hossz}-${p2.szel}` : '0-0',
    el2Nev: p2?.code ?? '',
    megjegyzes: sanitizeCimkeMegjegyzes(notes.join(', ')),
    warnings
  }
}

/**
 * Ha van „FALC h-sz” token, a puszta „falc” (vesszővel) kiesik.
 * Deduplikál; üres → undefined.
 */
export function sanitizeCimkeMegjegyzes(
  note: string | undefined | null
): string | undefined {
  if (note == null) return undefined
  const parts = note
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
  if (!parts.length) return undefined
  const hasFalcXy = parts.some((p) => /^FALC\s+\d+\s*-\s*\d+$/i.test(p))
  const filtered = hasFalcXy
    ? parts.filter((p) => !/^falc$/i.test(p))
    : parts
  const seen = new Set<string>()
  const out: string[] = []
  for (const p of filtered) {
    const key = p.toLowerCase().replace(/\s+/g, ' ')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(p)
  }
  return out.length ? out.join(', ') : undefined
}

/**
 * Placement id → rendeléssor.
 * Levágja a savos `-sorszám` és a csík `~N` utótagokat (`uuid~2-1` → `uuid`).
 */
export function resolveOrderPanel(
  placementId: string,
  panels: OptiPanelDraft[]
): OptiPanelDraft {
  let id = placementId
  const tried = new Set<string>()
  while (!tried.has(id)) {
    tried.add(id)
    const hit = panels.find((p) => p.id === id)
    if (hit) return hit
    if (/~\d+$/.test(id)) {
      id = id.replace(/~\d+$/, '')
      continue
    }
    const m = id.match(/^(.*)-\d+$/)
    if (!m) break
    id = m[1]
  }
  const prefix = panels
    .filter((p) => placementId === p.id || placementId.startsWith(`${p.id}-`) || placementId.startsWith(`${p.id}~`))
    .sort((a, b) => b.id.length - a.id.length)[0]
  if (prefix) return prefix
  throw new CimkeEdgeError(
    `Nincs rendeléssor ehhez a darabhoz: ${placementId}. Gépfájl nem készíthető.`
  )
}

/**
 * Campo16: anyagkód + név, max 40 karakter.
 * Ha a név már a kóddal kezdődik (kötőjel/szóköz eltéréstől függetlenül),
 * a kódot egyszer írjuk, utána a maradék név: „U702-ST9-18 Kasmír szürke”.
 */
export function anyagCimkeNev(
  machineCode: string | undefined,
  name: string | undefined,
  fallback = ''
): string {
  const kod = (machineCode ?? '').trim()
  const nev = (name ?? '').trim() || fallback
  const clip = (s: string) =>
    s.length <= CIMKE_ANYAG_MAX ? s : s.slice(0, CIMKE_ANYAG_MAX).trimEnd()

  if (!kod) return clip(nev)
  if (!nev) return clip(kod)

  const nk = normAnyagKey(kod)
  const nn = normAnyagKey(nev)
  if (!nk) return clip(nev)

  if (nn === nk) return clip(kod)

  if (nn.startsWith(nk)) {
    let i = 0
    let consumed = 0
    while (i < nev.length && consumed < nk.length) {
      const c = nev[i]!
      if (/[-\s]/.test(c)) {
        i++
        continue
      }
      if (c.toLowerCase() !== nk[consumed]) break
      consumed++
      i++
    }
    while (i < nev.length && /[-\s]/.test(nev[i]!)) i++
    const rest = nev.slice(i).trim()
    return clip(rest ? `${kod} ${rest}` : kod)
  }

  if (nev === kod || nev.startsWith(`${kod} `)) return clip(nev)
  return clip(`${kod} ${nev}`)
}
