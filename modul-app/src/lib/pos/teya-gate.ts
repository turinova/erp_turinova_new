import type { SupabaseClient } from '@supabase/supabase-js'

import { isPlanKey, type PlanKey } from '@/lib/platform/plan-bundles'
import type { PosCardProvider } from '@/lib/pos/settings-types'

/**
 * POS Teya automatikus terminál-indítás konfigurálható-e.
 * Ingyenes (és ismeretlen plan): nem — kézi terminál elég.
 * Meglévő `card_provider=teya` tenantok: igen (grandfather / szerkesztés).
 */
export function canConfigurePosTeya(input: {
  planKey: string | null | undefined
  cardProvider?: PosCardProvider | null
}): boolean {
  if (input.cardProvider === 'teya') return true
  const key = input.planKey
  if (!key || !isPlanKey(key)) return false
  if (key === 'ingyenes') return false
  return true
}

export async function resolvePosTeyaConfigureGate(
  supabase: SupabaseClient,
  tenantId: string,
  cardProvider?: PosCardProvider | null
): Promise<{ canConfigure: boolean; planKey: PlanKey | null }> {
  const { data: tenant } = await supabase
    .from('tenants')
    .select('plan_id, product_plans ( key )')
    .eq('id', tenantId)
    .maybeSingle()

  const planRaw = tenant?.product_plans as
    | { key: string }
    | { key: string }[]
    | null
    | undefined
  const planRow = Array.isArray(planRaw) ? planRaw[0] : planRaw
  const rawKey = planRow?.key ?? null
  const planKey =
    rawKey && isPlanKey(rawKey)
      ? rawKey
      : rawKey === 'alap'
        ? ('bolt' as PlanKey)
        : null

  return {
    planKey,
    canConfigure: canConfigurePosTeya({
      planKey,
      cardProvider
    })
  }
}
