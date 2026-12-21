'use server'

import { revalidatePath } from 'next/cache'

import { getSessionUser } from '@/lib/auth/session'
import { addDaysYmd, budapestTodayYmd } from '@/lib/home/date'
import { loadWorkCalendar } from '@/lib/orders/late-cutoff'
import { formatGyartasDatum } from '@/lib/quotes/cutting-plan-embed'
import { prepareKiadasForPipeline } from '@/lib/quotes/cutting-plan-kiadas-prepare'
import type { CuttingPlanKiadasRow } from '@/lib/quotes/cutting-plan-kiadas'
import {
  loadCuttingPlanKiadasByNumber,
  loadCuttingPlanMeta
} from '@/lib/quotes/cutting-plan-queries'
import { runGyartasbaDbPipeline } from '@/lib/quotes/gyartasba-adas-pipeline-core'
import type { SuggestionSnapshot } from '@/lib/quotes/production-actions'
import { computeReadyEtaYmd } from '@/lib/quotes/production-eta'
import { loadMachineSlips } from '@/lib/quotes/production-machine-slip'
import { loadQuoteCuttingAndEdgeFm } from '@/lib/quotes/suggest-production'
import { createClient } from '@/lib/supabase/server'

export type GyartasbaAdasTurinovaResult =
  | {
      ok: true
      kiadas: number
      uj: boolean
      verzio: number
      barcode: string
      plannedReadyDate: string
      row: CuttingPlanKiadasRow
    }
  | {
      ok: false
      step: 'save' | 'prepare' | 'kiadas_assign' | 'auth' | 'validation'
      message: string
    }

/**
 * Turinova pipeline DB része (Mentés a kliensen, ha dirty).
 * prepare + atomi kiadás+assign. Fail → nincs új snapshot, ordered marad.
 */
export async function gyartasbaAdasTurinovaAction(input: {
  quoteId: string
  machineId: string
  productionDate: string
  expectedVerzio: number
  suggestionSnapshot?: SuggestionSnapshot | null
}): Promise<GyartasbaAdasTurinovaResult> {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, step: 'auth', message: 'Nincs bejelentkezve.' }
  }
  if (!user.role || user.role === 'viewer') {
    return {
      ok: false,
      step: 'auth',
      message: 'Nincs jog a gyártásba adáshoz.'
    }
  }

  const productionDate = input.productionDate.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate)) {
    return {
      ok: false,
      step: 'validation',
      message: 'Érvénytelen gyártás dátum.'
    }
  }

  const supabase = await createClient()
  if (!supabase) {
    return {
      ok: false,
      step: 'validation',
      message: 'Adatbázis nem elérhető.'
    }
  }

  const tenantId = user.tenantId

  const { data: machine, error: machErr } = await supabase
    .from('production_machines')
    .select('id, machine_type')
    .eq('id', input.machineId)
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)
    .maybeSingle()
  if (machErr || !machine) {
    return {
      ok: false,
      step: 'validation',
      message: 'A választott gyártógép nem elérhető.'
    }
  }

  const today = budapestTodayYmd()
  // A kész dátum számítása párhuzamosan fut a kiadás előkészítésével; az RPC előtt megvárjuk.
  const plannedReadyDatePromise = (async () => {
    const [{ cuttingFm, edgeFm }, calendar, slips] = await Promise.all([
      loadQuoteCuttingAndEdgeFm(supabase, input.quoteId),
      loadWorkCalendar(
        supabase,
        tenantId,
        productionDate < today ? productionDate : today,
        addDaysYmd(productionDate, 21)
      ),
      loadMachineSlips(supabase, tenantId)
    ])
    const machineSlip = slips.get(machine.id as string)?.slipWorkdays ?? 0
    return computeReadyEtaYmd({
      productionDate,
      fm: cuttingFm,
      hasEdge: edgeFm > 0,
      machineType: machine.machine_type === 'manual' ? 'manual' : 'auto',
      slipWorkdays: machineSlip,
      todayYmd: today,
      calendar
    })
  })()
  plannedReadyDatePromise.catch(() => {})

  const pipeline = await runGyartasbaDbPipeline({
    saveIfNeeded: async () => ({ ok: true }),
    prepareKiadas: async () =>
      prepareKiadasForPipeline({
        quoteId: input.quoteId,
        machineId: input.machineId,
        expectedVerzio: input.expectedVerzio,
        gyartasIso: productionDate,
        gyartasLabel: formatGyartasDatum(productionDate),
        // Vonalkód az atomi RPC-ben (rendeles_vonalkod) — ne külön commit.
        deferBarcodeToRpc: true
      }),
    kiadasAndAssignAtomic: async ({ planId, verzio }) => {
      const plannedReadyDate = await plannedReadyDatePromise
      const { data, error } = await supabase.rpc('gyartasba_adas_turinova', {
        p_plan_id: planId,
        p_verzio: verzio,
        p_machine_id: input.machineId,
        p_production_date: productionDate,
        p_planned_ready_date: plannedReadyDate
      })
      if (error) {
        console.error('gyartasba_adas_turinova', error.message)
        return {
          ok: false,
          message: error.message || 'A gyártásba adás sikertelen.'
        }
      }
      const rpcRow = Array.isArray(data) ? data[0] : data
      const row = rpcRow as {
        kiadas?: number
        uj?: boolean
        barcode?: string
      } | null
      return {
        ok: true,
        kiadas: Number(row?.kiadas ?? 0),
        uj: Boolean(row?.uj),
        barcode: typeof row?.barcode === 'string' ? row.barcode.trim() : ''
      }
    }
  })

  if (!pipeline.ok) {
    return {
      ok: false,
      step: pipeline.step,
      message: pipeline.message
    }
  }

  const plannedReadyDate = await plannedReadyDatePromise

  let naploPromise: PromiseLike<unknown> = Promise.resolve()
  if (input.suggestionSnapshot) {
    const snap = input.suggestionSnapshot
    const accepted =
      snap.machineId === input.machineId &&
      snap.productionDate === productionDate
    if (accepted && productionDate !== today) {
      naploPromise = supabase.from('production_suggestion_events').insert({
        tenant_id: tenantId,
        quote_id: input.quoteId,
        suggested_machine_id: snap.machineId,
        suggested_production_date: snap.productionDate,
        planned_ready_date: snap.readyEta,
        accepted_machine_id: input.machineId,
        accepted_production_date: productionDate,
        cutting_fm: snap.cuttingFm,
        edge_fm: snap.edgeFm,
        has_edge: snap.hasEdge
      })
    }
  }

  const [, meta] = await Promise.all([
    Promise.resolve(naploPromise).catch((e: unknown) => {
      console.error('production_suggestion_events', e)
    }),
    loadCuttingPlanMeta(supabase, tenantId, input.quoteId, input.machineId)
  ])
  if (!meta.ok) {
    return {
      ok: false,
      step: 'kiadas_assign',
      message: 'Gyártásba adva, de a terv újratöltése sikertelen.'
    }
  }
  const snap = await loadCuttingPlanKiadasByNumber(
    supabase,
    tenantId,
    meta.id,
    pipeline.kiadas
  )
  if (!snap.ok) {
    return {
      ok: false,
      step: 'kiadas_assign',
      message:
        snap.code === 'not_found'
          ? 'A kiadás létrejött, de az előzménysor nem olvasható.'
          : snap.message
    }
  }

  revalidatePath('/ajanlatok')
  revalidatePath(`/ajanlatok/${input.quoteId}`)
  revalidatePath('/megrendelesek')
  revalidatePath('/gyartas')
  revalidatePath('/home')

  return {
    ok: true,
    kiadas: pipeline.kiadas,
    uj: pipeline.uj,
    verzio: meta.verzio,
    barcode: pipeline.barcode,
    plannedReadyDate,
    row: snap.row
  }
}

/**
 * Újra kiadás — mindig gyartasba_adas_turinova (production_machine_id + dátumok).
 * R-B tiltva az RPC-ben. Már in_production rendelésen is.
 */
export async function ujraKiadasAction(input: {
  quoteId: string
  machineId: string
  expectedVerzio: number
  /** Meglévő vagy Módosítás dialógusból jött nap. */
  productionDate: string
  suggestionSnapshot?: SuggestionSnapshot | null
}): Promise<GyartasbaAdasTurinovaResult> {
  return gyartasbaAdasTurinovaAction({
    quoteId: input.quoteId,
    machineId: input.machineId,
    productionDate: input.productionDate,
    expectedVerzio: input.expectedVerzio,
    suggestionSnapshot: input.suggestionSnapshot ?? null
  })
}
