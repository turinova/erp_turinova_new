/**
 * panels_fingerprint + tartalom_hash — rögzített kulcssorrend, determinisztikus.
 * A gepfajl meta NEM része a tartalom_hash-nek.
 */

import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { Beallitas, Darab, Tabla } from '@/lib/opti/engine/szabasterkep'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'

/** Rekurzív JSON kulcsrendezés → stabil string. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value))
}

function sortKeys(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(sortKeys)
  const obj = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(obj).sort()) {
    out[k] = sortKeys(obj[k])
  }
  return out
}

/** FNV-1a 32-bit + hossz — böngészőben és Node-on ugyanaz. */
export function contentHash(payload: unknown): string {
  const s = typeof payload === 'string' ? payload : stableStringify(payload)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `${s.length}:${(h >>> 0).toString(16)}`
}

export type PanelFingerprintInput = {
  panels: OptiPanelDraft[]
  /** material_id → szálirányos-e a lapanyag. */
  grainByMaterialId: Record<string, boolean>
}

/**
 * Fingerprint: méret, qty, élzárók, megjegyzés (label), szálirány.
 * Ha a tételek változnak, a mentett terv elavult.
 */
export function panelsFingerprint(input: PanelFingerprintInput): string {
  const rows = input.panels
    .map((p) => ({
      id: p.id,
      sheet: p.sheetMaterialId,
      g: p.grainMm,
      c: p.crossMm,
      q: p.quantity,
      m: (p.marking ?? '').trim(),
      ea: p.edgeAId || '',
      eb: p.edgeBId || '',
      ec: p.edgeCId || '',
      ed: p.edgeDId || '',
      ef: p.edgeFerdeId || '',
      grain: Boolean(input.grainByMaterialId[p.sheetMaterialId])
    }))
    .sort((a, b) => a.id.localeCompare(b.id))
  return contentHash(rows)
}

export type CimkeDarabAdat = {
  id: string
  hossz: number
  szel: number
  el1: string
  el1Nev: string
  el2: string
  el2Nev: string
  megjegyzes: string
}

function flattenDarabok(tablak: Tabla[]): Darab[] {
  const out: Darab[] = []
  for (const t of tablak) {
    for (const s of t.savok) {
      for (const z of s.szeletek) {
        for (const d of z.darabok) out.push(d)
      }
    }
  }
  return out
}

/**
 * Tartalom hash: terv geometria + beallitas + csoportok + címkeadatok.
 * gepfajl / result metrikák / savedAt NEM része.
 */
export function tartalomHashFromPlan(input: {
  plan: SzabasSavedPlan
  csoportok: Record<string, Csoport[]>
  /** material_id → darab címkeadatok (gyártási méret + él + megjegyzés). */
  cimkeByMaterialId: Record<string, CimkeDarabAdat[]>
}): string {
  const materials = [...input.plan.materials]
    .map((m) => {
      const beallitas: Beallitas = {
        hossz: m.beallitas.hossz,
        szel: m.beallitas.szel,
        furesz: m.beallitas.furesz,
        szelezes: m.beallitas.szelezes,
        hatsoSzelezes: m.beallitas.hatsoSzelezes,
        felsoSzelezes: m.beallitas.felsoSzelezes,
        forgathato: m.beallitas.forgathato,
        vVagas: m.beallitas.vVagas
      }
      const darabok = flattenDarabok(m.terv)
        .map((d) => ({ id: d.id, szel: d.szel, mag: d.mag }))
        .sort((a, b) => a.id.localeCompare(b.id))
      const tablak = m.terv.map((t) => ({
        allo: Boolean(t.allo),
        savok: t.savok.map((s) =>
          s.szeletek.map((z) => z.darabok.map((d) => d.id))
        )
      }))
      const cimke = [...(input.cimkeByMaterialId[m.material_id] ?? [])].sort(
        (a, b) => a.id.localeCompare(b.id)
      )
      const csoportok = [...(input.csoportok[m.material_id] ?? [])]
        .map((c) => ({
          id: c.id,
          irany: c.irany,
          darabok: c.darabok.map((d) => d.id).sort()
        }))
        .sort((a, b) => a.id.localeCompare(b.id))
      return {
        material_id: m.material_id,
        beallitas,
        hatarok: m.hatarok,
        savos: m.savos ?? null,
        szelezesCsokkentve: Boolean(m.szelezesCsokkentve),
        szelezesselSporolt: Number(m.szelezesselSporolt ?? 0),
        motorVerzio: m.motorVerzio,
        darabok,
        tablak,
        cimke,
        csoportok
      }
    })
    .sort((a, b) => a.material_id.localeCompare(b.material_id))

  return contentHash({
    machineId: input.plan.machineId,
    machineKind: input.plan.machineKind,
    csikokKihagy: [...(input.plan.csikokKihagy ?? [])].sort(),
    profile: {
      kind: input.plan.profile.kind,
      kerfMm: input.plan.profile.kerfMm,
      maxForgatas: input.plan.profile.maxForgatas,
      maxForgatasTablaert: input.plan.profile.maxForgatasTablaert,
      maxUjraVagas: input.plan.profile.maxUjraVagas,
      maxSavMag: input.plan.profile.maxSavMag,
      maxProgramSor: input.plan.profile.maxProgramSor
    },
    materials
  })
}
