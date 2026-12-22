/**
 * Szabástérkép mutációk fetch-en — a Server Action auto-refresh
 * ne szakítsa meg a boot / gyártásba adás klienst.
 */

async function postCuttingPlan<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/quotes/cutting-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  const data = (await res.json().catch(() => null)) as T | null
  if (data) return data
  return {
    ok: false,
    code: 'db',
    message: 'A kérés sikertelen.'
  } as T
}

export function cuttingPlanLoad(quoteId: string, machineId: string) {
  return postCuttingPlan<{
    ok: true
    id: string
    verzio: number
    kiadas: number
    plan: import('@/lib/opti/szabas-plan').SzabasSavedPlan
    alapPlan: import('@/lib/opti/szabas-plan').SzabasSavedPlan
    csoportok: Record<string, import('@/lib/opti/engine/szerkeszto').Csoport[]>
    panelsFingerprint: string
    tartalomHash: string
    source: 'optimize' | 'manual'
    motorVerzio: string
    latestKiadas: { kiadas: number; tartalomHash: string } | null
    latestKiadasError: string | null
  } | { ok: false; code: string; message: string }>({
    op: 'load',
    quoteId,
    machineId
  })
}

export function cuttingPlanSave(
  input: import('@/lib/quotes/cutting-plan-actions').SaveCuttingPlanInput
) {
  return postCuttingPlan<
    import('@/lib/quotes/cutting-plan-types').SaveCuttingPlanResult
  >({ op: 'save', input })
}

export function cuttingPlanListKiadas(quoteId: string, machineId: string) {
  return postCuttingPlan<
    | {
        ok: true
        latestKiadas: number
        rows: import('@/lib/quotes/cutting-plan-kiadas').CuttingPlanKiadasRow[]
      }
    | { ok: false; code: string; message: string }
  >({ op: 'listKiadas', quoteId, machineId })
}

export function cuttingPlanLoadKiadasSnapshot(
  quoteId: string,
  machineId: string,
  kiadas: number
) {
  return postCuttingPlan<
    | {
        ok: true
        row: import('@/lib/quotes/cutting-plan-kiadas').CuttingPlanKiadasRow
      }
    | { ok: false; code: string; message: string }
  >({ op: 'loadKiadasSnapshot', quoteId, machineId, kiadas })
}

export function cuttingPlanMachineIds(quoteId: string) {
  return postCuttingPlan<
    | {
        ok: true
        machineIds: string[]
        maxKiadas: number
        preferredMachineId: string | null
      }
    | { ok: false; code: string; message: string }
  >({ op: 'planMachines', quoteId })
}

export function cuttingPlanMarkSent(input: {
  quoteId: string
  machineId: string
  kiadas: number
  files?: { name: string; role: 'program' | 'list' }[]
}) {
  return postCuttingPlan<
    | { ok: true }
    | { ok: false; code: string; message: string }
  >({ op: 'markSent', ...input })
}

export function cuttingPlanGyartasba(input: {
  quoteId: string
  machineId: string
  productionDate: string
  expectedVerzio: number
  suggestionSnapshot?:
    | import('@/lib/quotes/production-actions').SuggestionSnapshot
    | null
}) {
  return postCuttingPlan<
    import('@/lib/quotes/gyartasba-adas-pipeline').GyartasbaAdasTurinovaResult
  >({ op: 'gyartasba', ...input })
}

export function cuttingPlanSuggest(quoteId: string) {
  return postCuttingPlan<
    import('@/lib/quotes/suggest-production-action').SuggestProductionResult
  >({ op: 'suggest', quoteId })
}
