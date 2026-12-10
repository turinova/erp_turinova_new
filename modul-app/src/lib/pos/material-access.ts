import type { SupabaseClient } from '@supabase/supabase-js'

import { tenantHasLapszabaszat } from '@/lib/lapszabaszat/entitlement'
import { pathIsAllowed } from '@/lib/permissions/pages'

export const POS_SHEET_PAGE = '/torzsadatok/alapanyagok/tablas-anyagok'
export const POS_LINEAR_PAGE = '/torzsadatok/alapanyagok/szalas-anyagok'

export type PosMaterialAccess = {
  canSheet: boolean
  canLinear: boolean
}

/** Session pages + lapszab → POS anyag chip / keresés. */
export function posMaterialAccessFromPages(
  hasLapszabaszat: boolean,
  allowedPages: string[]
): PosMaterialAccess {
  if (!hasLapszabaszat) {
    return { canSheet: false, canLinear: false }
  }
  return {
    canSheet: pathIsAllowed(POS_SHEET_PAGE, allowedPages),
    canLinear: pathIsAllowed(POS_LINEAR_PAGE, allowedPages)
  }
}

/** API / lean auth: entitlement tábla + lapszab. */
export async function resolvePosMaterialAccess(
  supabase: SupabaseClient,
  tenantId: string
): Promise<PosMaterialAccess> {
  const hasLapszabaszat = await tenantHasLapszabaszat(supabase, tenantId)
  if (!hasLapszabaszat) {
    return { canSheet: false, canLinear: false }
  }

  const { data, error } = await supabase
    .from('tenant_entitlements')
    .select('feature_key')
    .eq('tenant_id', tenantId)
    .in('feature_key', [POS_SHEET_PAGE, POS_LINEAR_PAGE])

  if (error) {
    console.error('resolvePosMaterialAccess', error.message)
    // Lapszab megvan — legacy: mindkét anyag típus (ne törjük a Bolt POS-t)
    return { canSheet: true, canLinear: true }
  }

  const keys = new Set((data ?? []).map((r) => r.feature_key as string))
  const canSheet = keys.has(POS_SHEET_PAGE)
  const canLinear = keys.has(POS_LINEAR_PAGE)
  // Ha a page key-ek még nincsenek materializálva, lapszab = mindkettő
  if (!canSheet && !canLinear) {
    return { canSheet: true, canLinear: true }
  }
  return { canSheet, canLinear }
}
