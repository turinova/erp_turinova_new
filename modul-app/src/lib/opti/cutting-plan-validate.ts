/**
 * Mentés előtti szerverellenőrzés: gyártási sorok ↔ terv darabok.
 */

import { tervHibak, type TervHiba } from '@/lib/opti/engine/ellenorzes'
import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { Darab, Tabla } from '@/lib/opti/engine/szabasterkep'
import {
  buildGyartasiSorok,
  resolveGyartasiSor,
  resolvePanelFromGyartasi,
  type GyartasiSor
} from '@/lib/opti/gyartasi-sorok'
import { MOTOR_VERZIO } from '@/lib/opti/engine/savos-adapter'
import type { CutMachineProfile } from '@/lib/opti/machine-profile'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import {
  CimkeEdgeError,
  panelEdgeCimke,
  sanitizeCimkeMegjegyzes
} from '@/lib/opti/szabas-cimke'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import {
  type CimkeDarabAdat,
  panelsFingerprint,
  tartalomHashFromPlan
} from '@/lib/opti/cutting-plan-hash'
import type { CsikBeallitas } from '@/lib/opti/engine/csikok'

const TOL = 0.06

export type ValidateCuttingPlanInput = {
  plan: SzabasSavedPlan
  csoportok: Record<string, Csoport[]>
  panels: OptiPanelDraft[]
  edgeMaterials: OptiEdgeMaterialOption[]
  /** workshop + kihagy. */
  csikok: CsikBeallitas
  grainByMaterialId: Record<string, boolean>
  confirmWarnings?: boolean
}

export type ValidateCuttingPlanOk = {
  ok: true
  panelsFingerprint: string
  tartalomHash: string
  cimkeByMaterialId: Record<string, CimkeDarabAdat[]>
  /** Anyagonkénti élanyag-címke hiba (gépfájl csak ezen az anyagon tilos). */
  cimkeHibaByMaterialId: Record<string, string>
  warnings: TervHiba[]
}

export type ValidateCuttingPlanFail = {
  ok: false
  message: string
  code:
    | 'waiting'
    | 'piece_mismatch'
    | 'grain_rotated'
    | 'terv_hiba'
    | 'warnings_need_confirm'
    | 'motor'
    | 'empty'
  hibak?: TervHiba[]
}

export type ValidateCuttingPlanResult =
  | ValidateCuttingPlanOk
  | ValidateCuttingPlanFail

function flattenTablaDarabok(tablak: Tabla[]): { d: Darab; allo: boolean }[] {
  const out: { d: Darab; allo: boolean }[] = []
  for (const t of tablak) {
    const allo = Boolean(t.allo)
    for (const s of t.savok) {
      for (const z of s.szeletek) {
        for (const d of z.darabok) out.push({ d, allo })
      }
    }
  }
  return out
}

function dimsMatch(
  d: Darab,
  g: GyartasiSor,
  allo: boolean,
  forgathato: boolean
): boolean {
  const match = (a: number, b: number, x: number, y: number) =>
    Math.abs(a - x) < TOL && Math.abs(b - y) < TOL
  if (forgathato) {
    return (
      match(d.szel, d.mag, g.hossz, g.szel) ||
      match(d.szel, d.mag, g.szel, g.hossz)
    )
  }
  // Szálirányos: fekvőn hossz×szel, állón szél×hossz (motor fordit).
  if (allo) return match(d.szel, d.mag, g.szel, g.hossz)
  return match(d.szel, d.mag, g.hossz, g.szel)
}

export function validateCuttingPlan(
  input: ValidateCuttingPlanInput
): ValidateCuttingPlanResult {
  const { plan, panels, edgeMaterials, csikok } = input
  if (!plan.materials.length) {
    return { ok: false, code: 'empty', message: 'Üres terv — nincs mit menteni.' }
  }
  if (
    plan.materials.some(
      (m) => (m.motorVerzio || plan.motorVerzio) !== MOTOR_VERZIO
    )
  ) {
    return {
      ok: false,
      code: 'motor',
      message: 'Régi motorral készült, optimalizáld újra.'
    }
  }

  const edgesById = new Map(edgeMaterials.map((e) => [e.id, e] as const))
  const cimkeByMaterialId: Record<string, CimkeDarabAdat[]> = {}
  const cimkeHibaByMaterialId: Record<string, string> = {}
  const allWarnings: TervHiba[] = []

  for (const mat of plan.materials) {
    const matPanels = panels.filter((p) => p.sheetMaterialId === mat.material_id)
    const gyartasi = buildGyartasiSorok(matPanels, edgeMaterials, csikok)
    let matCimkeHiba: string | undefined

    // Várakozó / kimaradt → tilos
    const unplaced = mat.result.unplaced?.length ?? 0
    if (unplaced > 0 || mat.result.metrics.unplaced_count > 0) {
      return {
        ok: false,
        code: 'waiting',
        message: `Van kimaradt darab (${mat.material_name}).`
      }
    }

    const placed = flattenTablaDarabok(mat.terv)

    const hibak = tervHibak(mat.terv, mat.beallitas, mat.hatarok)
    const hard = hibak.filter((h) => h.suly === 'hiba')
    if (hard.length) {
      return {
        ok: false,
        code: 'terv_hiba',
        message: hard[0]!.szoveg,
        hibak: hard
      }
    }
    allWarnings.push(...hibak.filter((h) => h.suly === 'figyelmeztetes'))

    const countBySor = new Map<string, number>()
    for (const sor of gyartasi) {
      countBySor.set(sor.id, (countBySor.get(sor.id) ?? 0) + sor.db)
    }
    const seenBySor = new Map<string, number>()
    const cimkek: CimkeDarabAdat[] = []

    for (const { d, allo } of placed) {
      let sor: GyartasiSor
      try {
        sor = resolveGyartasiSor(d.id, gyartasi)
      } catch {
        return {
          ok: false,
          code: 'piece_mismatch',
          message: `Ismeretlen darab a tervben: ${d.id}`
        }
      }
      if (!dimsMatch(d, sor, allo, mat.beallitas.forgathato)) {
        if (!mat.beallitas.forgathato) {
          return {
            ok: false,
            code: 'grain_rotated',
            message: `Szálirányos anyagban elforgatott darab: ${d.id}`
          }
        }
        return {
          ok: false,
          code: 'piece_mismatch',
          message: `A darab mérete nem egyezik a gyártási sorral: ${d.id}`
        }
      }
      seenBySor.set(sor.id, (seenBySor.get(sor.id) ?? 0) + 1)

      const panel = resolvePanelFromGyartasi(sor, panels)
      try {
        const edges = panelEdgeCimke(panel, edgesById)
        cimkek.push({
          id: d.id,
          hossz: sor.hossz,
          szel: sor.szel,
          el1: sor.el1 ?? edges.el1 ?? '0-0',
          el1Nev: edges.el1Nev ?? '',
          el2: sor.el2 ?? edges.el2 ?? '0-0',
          el2Nev: edges.el2Nev ?? '',
          megjegyzes:
            sanitizeCimkeMegjegyzes(
              [edges.megjegyzes, sor.megjegyzes].filter(Boolean).join(', ')
            ) ?? ''
        })
      } catch (e) {
        if (!(e instanceof CimkeEdgeError)) throw e
        if (!matCimkeHiba) matCimkeHiba = e.message
        cimkek.push({
          id: d.id,
          hossz: sor.hossz,
          szel: sor.szel,
          el1: sor.el1 ?? '0-0',
          el1Nev: '',
          el2: sor.el2 ?? '0-0',
          el2Nev: '',
          megjegyzes: sanitizeCimkeMegjegyzes(sor.megjegyzes) ?? ''
        })
      }
    }

    for (const [sorId, need] of countBySor) {
      const got = seenBySor.get(sorId) ?? 0
      if (got !== need) {
        return {
          ok: false,
          code: 'piece_mismatch',
          message: `Darabszám eltérés (${mat.material_name}, ${sorId}): kell ${need}, van ${got}.`
        }
      }
    }
    for (const sorId of seenBySor.keys()) {
      if (!countBySor.has(sorId)) {
        return {
          ok: false,
          code: 'piece_mismatch',
          message: `Extra darab a tervben: ${sorId}`
        }
      }
    }

    // Csoporttagok a tervben legyenek
    for (const c of input.csoportok[mat.material_id] ?? []) {
      for (const d of c.darabok) {
        if (!placed.some((p) => p.d.id === d.id)) {
          return {
            ok: false,
            code: 'piece_mismatch',
            message: `Csoporttag nincs a tervben: ${d.id}`
          }
        }
      }
    }

    cimkeByMaterialId[mat.material_id] = cimkek
    if (matCimkeHiba) {
      cimkeHibaByMaterialId[mat.material_id] = matCimkeHiba
    }
  }

  if (allWarnings.length && !input.confirmWarnings) {
    return {
      ok: false,
      code: 'warnings_need_confirm',
      message: allWarnings[0]!.szoveg,
      hibak: allWarnings
    }
  }

  const fp = panelsFingerprint({
    panels,
    grainByMaterialId: input.grainByMaterialId
  })
  const hash = tartalomHashFromPlan({
    plan,
    csoportok: input.csoportok,
    cimkeByMaterialId
  })

  return {
    ok: true,
    panelsFingerprint: fp,
    tartalomHash: hash,
    cimkeByMaterialId,
    cimkeHibaByMaterialId,
    warnings: allWarnings
  }
}

/** Profil csikok + mentett kihagy lista. */
export function csikokForSave(
  profile: CutMachineProfile,
  csikokKihagy?: string[] | null
): CsikBeallitas {
  const base = profile.csikok
  if (!csikokKihagy?.length) return base
  return { ...base, kihagy: csikokKihagy }
}
