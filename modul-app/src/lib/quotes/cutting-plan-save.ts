/**
 * Szabásterv mentés — tiszta logika (tesztelhető, nincs 'use server').
 */

import { MOTOR_VERZIO } from '@/lib/opti/engine/savos-adapter'
import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import {
  CUT_MACHINE_PROFILES,
  resolveCutMachineProfile,
  type CutMachineProfile
} from '@/lib/opti/machine-profile'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type {
  OptiEdgeMaterialOption,
  OptiSheetMaterialOption
} from '@/lib/opti/queries'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import {
  csikokForSave,
  validateCuttingPlan
} from '@/lib/opti/cutting-plan-validate'
import {
  enrichPlanForSave,
  type PlanMunkalapFejlec
} from '@/lib/quotes/cutting-plan-embed'
import type { CuttingPlanRow } from '@/lib/quotes/cutting-plan-types'
import type { SaveCuttingPlanResult } from '@/lib/quotes/cutting-plan-types'
import type { WorkshopSettings } from '@/lib/workshop-settings/types'
import { workshopToCsikok } from '@/lib/workshop-settings/types'

const MAX_PLAN_JSON_BYTES = 3_500_000
const SAVE_STATUSES = new Set(['ordered', 'in_production'])

export type SaveCuttingPlanCoreInput = {
  quoteId: string
  machineId: string
  plan: SzabasSavedPlan
  csoportok: Record<string, Csoport[]>
  source: 'optimize' | 'manual'
  expectedVerzio: number | null
  confirmWarnings?: boolean
  /**
   * Optimize partial: mely anyagok cserélődtek az alap_plan-ban.
   * 'all' = teljes alap_plan = plan. Hiány / manual: meglévő alap marad.
   */
  replacedMaterialIds?: string[] | 'all'
  /** Munkalap fejléc — mentéskor a planba kerül. */
  munkalap: PlanMunkalapFejlec
}

export type SaveCuttingPlanDeps = {
  tenantId: string
  userId: string
  quoteStatus: string
  machine: {
    id: string
    name: string
    cut_controller: string | null
    cut_settings: unknown
  }
  sheetMaterials: OptiSheetMaterialOption[]
  edgeMaterials: OptiEdgeMaterialOption[]
  workshop: WorkshopSettings
  panels: OptiPanelDraft[]
  /** Ajánlat anyagsor — munkalap Tábla / m². */
  anyagMennyiseg: Array<{
    sheetMaterialId: string
    boardsCharged: number
    chargedSqm: number
    wasteMulti: number
  }>
  existing: CuttingPlanRow | null
  insert: (row: Record<string, unknown>) => Promise<
    | { ok: true; id: string; verzio: number; kiadas: number; updated_at: string }
    | { ok: false; message: string; uniqueConflict?: boolean }
  >
  update: (args: {
    id: string
    expectedVerzio: number
    patch: Record<string, unknown>
  }) => Promise<
    | { ok: true; id: string; verzio: number; kiadas: number; updated_at: string }
    | { ok: false; message: string; conflict?: boolean }
  >
}

/** Kézi mentés: alap_plan érintetlen. Optimize: teljes vagy anyagonkénti merge. */
export function buildAlapPlanForSave(
  source: 'optimize' | 'manual',
  incoming: SzabasSavedPlan,
  existingAlap: SzabasSavedPlan | null,
  replacedMaterialIds: string[] | 'all' = 'all'
): SzabasSavedPlan {
  if (source !== 'optimize') {
    return existingAlap ?? incoming
  }
  if (!existingAlap || replacedMaterialIds === 'all') {
    return incoming
  }
  const byId = new Map(
    existingAlap.materials.map((m) => [m.material_id, m] as const)
  )
  for (const id of replacedMaterialIds) {
    const neu = incoming.materials.find((m) => m.material_id === id)
    if (neu) byId.set(id, neu)
  }
  // Új anyagok az incoming-ból, amik még nem voltak
  for (const m of incoming.materials) {
    if (!byId.has(m.material_id)) byId.set(m.material_id, m)
  }
  return {
    ...incoming,
    materials: [...byId.values()]
  }
}

export async function saveCuttingPlanCore(
  deps: SaveCuttingPlanDeps,
  input: SaveCuttingPlanCoreInput
): Promise<SaveCuttingPlanResult> {
  if (input.plan.quoteId !== input.quoteId) {
    return { ok: false, code: 'validation', message: 'A terv quoteId nem egyezik.' }
  }
  if (input.plan.machineId !== input.machineId) {
    return {
      ok: false,
      code: 'validation',
      message: 'A terv machineId nem egyezik.'
    }
  }

  if (!SAVE_STATUSES.has(deps.quoteStatus)) {
    return {
      ok: false,
      code: 'status',
      message: `Ebben az állapotban nem menthető a szabásterv: ${deps.quoteStatus}`
    }
  }

  const workshopCsikok = workshopToCsikok(deps.workshop)
  const resolved = resolveCutMachineProfile(
    {
      id: deps.machine.id,
      name: deps.machine.name,
      cut_controller:
        deps.machine.cut_controller === 'sigma' ||
        deps.machine.cut_controller === 'gabbiani'
          ? deps.machine.cut_controller
          : null
    },
    deps.machine.cut_settings,
    workshopCsikok
  )
  // Kézi gép (Gyuri): layout a Gabbiani alapprofillal + műhely csíkok; gépfájl később tilos.
  const profile: CutMachineProfile =
    resolved ??
    ({
      ...CUT_MACHINE_PROFILES.gabbiani,
      csikok: workshopCsikok
    } satisfies CutMachineProfile)

  if (!deps.panels.length) {
    return {
      ok: false,
      code: 'validation',
      message: 'Nincsenek tételek a rendelésen.'
    }
  }

  const grainByMaterialId: Record<string, boolean> = {}
  for (const s of deps.sheetMaterials) {
    grainByMaterialId[s.id] = Boolean(s.grain_direction)
  }

  const csikok = csikokForSave(profile, input.plan.csikokKihagy)
  const validated = validateCuttingPlan({
    plan: input.plan,
    csoportok: input.csoportok,
    panels: deps.panels,
    edgeMaterials: deps.edgeMaterials,
    csikok,
    grainByMaterialId,
    confirmWarnings: Boolean(input.confirmWarnings)
  })

  if (!validated.ok) {
    return {
      ok: false,
      code:
        validated.code === 'warnings_need_confirm'
          ? 'warnings_need_confirm'
          : 'validation',
      message: validated.message
    }
  }

  let planToSave: SzabasSavedPlan
  try {
    planToSave = enrichPlanForSave({
      plan: input.plan,
      panels: deps.panels,
      sheetMaterials: deps.sheetMaterials,
      edgeMaterials: deps.edgeMaterials,
      cimkeByMaterialId: validated.cimkeByMaterialId,
      cimkeHibaByMaterialId: validated.cimkeHibaByMaterialId,
      munkalap: input.munkalap,
      anyagMennyiseg: deps.anyagMennyiseg
    })
  } catch (e) {
    return {
      ok: false,
      code: 'validation',
      message:
        e instanceof Error
          ? e.message
          : 'A címkeadatok nem álltak össze mentéshez.'
    }
  }

  const planJson = JSON.stringify(planToSave)
  if (planJson.length > MAX_PLAN_JSON_BYTES) {
    return {
      ok: false,
      code: 'size',
      message: `A terv túl nagy mentéshez (${Math.round(planJson.length / 1024)} KB).`
    }
  }

  const now = new Date().toISOString()
  const existing = deps.existing

  if (!existing) {
    if (input.expectedVerzio != null) {
      return {
        ok: false,
        code: 'conflict',
        message: 'Közben módosították a tervet. Töltsd be újra.'
      }
    }
    const alapPlan = buildAlapPlanForSave(
      input.source,
      planToSave,
      null,
      input.replacedMaterialIds ?? 'all'
    )
    const ins = await deps.insert({
      tenant_id: deps.tenantId,
      quote_id: input.quoteId,
      machine_id: input.machineId,
      verzio: 1,
      // kiadas SZÁNDÉKOSAN nincs — DB default 0; csak kiad_szabasterv()
      motor_verzio: MOTOR_VERZIO,
      panels_fingerprint: validated.panelsFingerprint,
      tartalom_hash: validated.tartalomHash,
      plan: planToSave,
      csoportok: input.csoportok,
      alap_plan: alapPlan,
      source: input.source,
      saved_by: deps.userId,
      updated_at: now
    })
    if (!ins.ok) {
      if (ins.uniqueConflict) {
        return {
          ok: false,
          code: 'conflict',
          message: 'Közben módosították a tervet. Töltsd be újra.'
        }
      }
      return { ok: false, code: 'db', message: ins.message }
    }
    return {
      ok: true,
      id: ins.id,
      verzio: ins.verzio,
      kiadas: ins.kiadas,
      tartalomHash: validated.tartalomHash,
      panelsFingerprint: validated.panelsFingerprint,
      savedAt: ins.updated_at || now
    }
  }

  if (input.expectedVerzio == null || input.expectedVerzio !== existing.verzio) {
    return {
      ok: false,
      code: 'conflict',
      message: 'Közben módosították a tervet. Töltsd be újra.'
    }
  }

  if (existing.tartalom_hash === validated.tartalomHash) {
    return {
      ok: true,
      unchanged: true,
      id: existing.id,
      verzio: existing.verzio,
      kiadas: existing.kiadas,
      tartalomHash: existing.tartalom_hash,
      panelsFingerprint: existing.panels_fingerprint,
      savedAt: existing.updated_at || now
    }
  }

  const nextVerzio = existing.verzio + 1
  const alapPlan = buildAlapPlanForSave(
    input.source,
    planToSave,
    existing.alap_plan,
    input.replacedMaterialIds ?? 'all'
  )

  const upd = await deps.update({
    id: existing.id,
    expectedVerzio: input.expectedVerzio,
    patch: {
      verzio: nextVerzio,
      motor_verzio: MOTOR_VERZIO,
      panels_fingerprint: validated.panelsFingerprint,
      tartalom_hash: validated.tartalomHash,
      plan: planToSave,
      csoportok: input.csoportok,
      alap_plan: alapPlan,
      source: input.source,
      saved_by: deps.userId,
      updated_at: now
      // kiadas SZÁNDÉKOSAN nincs — csak kiad_szabasterv()
    }
  })

  if (!upd.ok) {
    if (upd.conflict) {
      return {
        ok: false,
        code: 'conflict',
        message: 'Közben módosították a tervet. Töltsd be újra.'
      }
    }
    return { ok: false, code: 'db', message: upd.message }
  }

  return {
    ok: true,
    id: upd.id,
    verzio: upd.verzio,
    kiadas: upd.kiadas,
    tartalomHash: validated.tartalomHash,
    panelsFingerprint: validated.panelsFingerprint,
    savedAt: upd.updated_at || now
  }
}

export type { CutMachineProfile }
