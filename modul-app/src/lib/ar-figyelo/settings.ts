import type { SupabaseClient } from '@supabase/supabase-js'

/** Az Ár figyelő soha nem frissít árat magától — minden frissítés kattintás. */
export type ArFigyeloSettings = {
  /** Frissítéskor az „eladási árat is” jelölő alapértéke. */
  recalcSellDefault: boolean
}

export const AR_FIGYELO_DEFAULT_SETTINGS: ArFigyeloSettings = {
  recalcSellDefault: false
}

export async function loadArFigyeloSettings(
  supabase: SupabaseClient,
  tenantId: string
): Promise<ArFigyeloSettings> {
  const { data, error } = await supabase
    .from('ar_figyelo_settings')
    .select('auto_recalc_sell')
    .eq('tenant_id', tenantId)
    .maybeSingle()
  if (error || !data) return { ...AR_FIGYELO_DEFAULT_SETTINGS }
  return { recalcSellDefault: Boolean(data.auto_recalc_sell) }
}
