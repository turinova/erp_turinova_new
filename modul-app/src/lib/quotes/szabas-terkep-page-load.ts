import type { SupabaseClient } from '@supabase/supabase-js'

import { getTenantCompany } from '@/lib/company/queries'
import { panelsFingerprint } from '@/lib/opti/cutting-plan-hash'
import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import {
  listOptiEdgeMaterials,
  listOptiSheetMaterialsByIds,
  type OptiEdgeMaterialOption,
  type OptiSheetMaterialOption
} from '@/lib/opti/queries'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import {
  loadCuttingPlanRow,
  loadLatestKiadasHash,
  loadQuoteGepreTorlesPending
} from '@/lib/quotes/cutting-plan-queries'
import type { QuoteGepreTorlesPending } from '@/lib/quotes/cutting-plan-types'
import { getQuoteForOptiEdit, type QuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import {
  listSzabasCutMachineIds,
  pickSzabasDefaultMachineId
} from '@/lib/quotes/szabas-default-machine'
import { getWorkshopSettings } from '@/lib/workshop-settings/queries'
import type { CsikBeallitas } from '@/lib/opti/engine/csikok'
import { workshopToCsikok } from '@/lib/workshop-settings/types'

export type SzabasTerkepMachine = {
  id: string
  name: string
  machine_type: 'manual' | 'auto'
  cut_controller: 'sigma' | 'gabbiani' | null
  cut_settings: Record<string, unknown> | null
}

export type SzabasTerkepInitialBoot =
  | {
      kind: 'plan'
      machineId: string
      id: string
      verzio: number
      kiadas: number
      plan: SzabasSavedPlan
      alapPlan: SzabasSavedPlan
      csoportok: Record<string, Csoport[]>
      panelsFingerprint: string
      tartalomHash: string
      source: 'optimize' | 'manual'
      motorVerzio: string
      latestKiadas: { kiadas: number; tartalomHash: string } | null
      latestKiadasError: string | null
      panelsStale: boolean
    }
  | { kind: 'none'; machineId: string }
  | { kind: 'error'; machineId: string; message: string }

export type SzabasTerkepPageData = {
  quote: QuoteForOptiEdit
  sheetMaterials: OptiSheetMaterialOption[]
  edgeMaterials: OptiEdgeMaterialOption[]
  machines: SzabasTerkepMachine[]
  workshopCsikok: CsikBeallitas
  companyName: string | null
  initialMachineId: string | null
  productionMachineId: string | null
  productionMachineName: string | null
  gepreTorlesPending: QuoteGepreTorlesPending | null
  initialBoot: SzabasTerkepInitialBoot | null
}

function mapMachines(
  rows: Array<Record<string, unknown>> | null
): SzabasTerkepMachine[] {
  return (rows ?? []).map((row) => ({
    id: row.id as string,
    name: String(row.name),
    machine_type: (row.machine_type === 'manual' ? 'manual' : 'auto') as
      | 'manual'
      | 'auto',
    cut_controller:
      row.cut_controller === 'sigma' || row.cut_controller === 'gabbiani'
        ? row.cut_controller
        : null,
    cut_settings:
      row.cut_settings && typeof row.cut_settings === 'object'
        ? (row.cut_settings as Record<string, unknown>)
        : null
  }))
}

function planMaterialIds(plan: SzabasSavedPlan | null | undefined): string[] {
  if (!plan?.materials?.length) return []
  return plan.materials.map((m) => m.material_id).filter(Boolean)
}

export async function loadSzabasTerkepPageData(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string,
  opts?: { partnerMode?: boolean }
): Promise<SzabasTerkepPageData | null> {
  const partnerMode = Boolean(opts?.partnerMode)

  const [quote, edgeMaterials, machineRows, workshop, company, planRows] =
    await Promise.all([
      getQuoteForOptiEdit(supabase, tenantId, quoteId, [], [], {
        partnerMode,
        loadPanelsWhenLocked: true
      }).catch((err) => {
        console.error('szabas-terkep quote', err)
        return null
      }),
      listOptiEdgeMaterials(supabase, tenantId),
      supabase
        .from('production_machines')
        .select('id, name, machine_type, cut_controller, cut_settings')
        .eq('tenant_id', tenantId)
        .eq('active', true)
        .is('deleted_at', null)
        .order('name'),
      getWorkshopSettings(supabase, tenantId),
      getTenantCompany(supabase, tenantId).catch(() => null),
      supabase
        .from('quote_cutting_plans')
        .select('machine_id, kiadas')
        .eq('tenant_id', tenantId)
        .eq('quote_id', quoteId)
    ])

  if (machineRows.error) {
    console.error('szabas-terkep machines', machineRows.error.message)
  }
  if (!quote) return null

  const machines = mapMachines(
    (machineRows.data ?? []) as Array<Record<string, unknown>>
  )
  const productionMachineId = partnerMode
    ? null
    : quote.production_machine_id
  const initialMachineId = pickSzabasDefaultMachineId({
    productionMachineId,
    cutMachineIds: listSzabasCutMachineIds(machines),
    plans: (planRows.data ?? []).map((r) => ({
      machine_id: String(r.machine_id),
      kiadas: Number(r.kiadas) || 0
    }))
  })

  const panelMaterialIds = quote.panels.map((p) => p.sheetMaterialId)
  let sheetMaterials = await listOptiSheetMaterialsByIds(
    supabase,
    tenantId,
    panelMaterialIds
  )

  let initialBoot: SzabasTerkepInitialBoot | null = null
  if (initialMachineId) {
    const loaded = await loadCuttingPlanRow(
      supabase,
      tenantId,
      quote.id,
      initialMachineId
    )
    if (!loaded.ok && loaded.code === 'db') {
      initialBoot = {
        kind: 'error',
        machineId: initialMachineId,
        message: loaded.message
      }
    } else if (!loaded.ok) {
      initialBoot = { kind: 'none', machineId: initialMachineId }
    } else {
      const extraIds = planMaterialIds(loaded.row.plan).filter(
        (id) => !sheetMaterials.some((m) => m.id === id)
      )
      if (extraIds.length) {
        const extra = await listOptiSheetMaterialsByIds(
          supabase,
          tenantId,
          extraIds
        )
        sheetMaterials = [...sheetMaterials, ...extra]
      }
      const latest = await loadLatestKiadasHash(
        supabase,
        tenantId,
        loaded.row.id,
        loaded.row.kiadas
      )
      const grainByMaterialId: Record<string, boolean> = {}
      for (const s of sheetMaterials) {
        grainByMaterialId[s.id] = Boolean(s.grain_direction)
      }
      const currentFp = panelsFingerprint({
        panels: quote.panels,
        grainByMaterialId
      })
      initialBoot = {
        kind: 'plan',
        machineId: initialMachineId,
        id: loaded.row.id,
        verzio: loaded.row.verzio,
        kiadas:
          latest.ok && latest.latest
            ? latest.latest.kiadas
            : loaded.row.kiadas,
        plan: loaded.row.plan,
        alapPlan: loaded.row.alap_plan,
        csoportok: loaded.row.csoportok,
        panelsFingerprint: loaded.row.panels_fingerprint,
        tartalomHash: loaded.row.tartalom_hash,
        source: loaded.row.source,
        motorVerzio: loaded.row.motor_verzio,
        latestKiadas: latest.ok ? latest.latest : null,
        latestKiadasError: latest.ok ? null : latest.message,
        panelsStale: loaded.row.panels_fingerprint !== currentFp
      }
    }
  }

  const gepreTorlesPending = partnerMode
    ? null
    : await loadQuoteGepreTorlesPending(supabase, tenantId, quote.id).catch(
        () => null
      )

  return {
    quote,
    sheetMaterials,
    edgeMaterials,
    machines,
    workshopCsikok: workshopToCsikok(workshop),
    companyName: company?.name?.trim() || null,
    initialMachineId,
    productionMachineId,
    productionMachineName: partnerMode ? null : quote.production_machine_name,
    gepreTorlesPending,
    initialBoot
  }
}
