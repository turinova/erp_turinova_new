import type { SupabaseClient } from '@supabase/supabase-js'

import type { MaterialKind, MaterialRef } from '@/lib/ar-figyelo/types'

/** Törzs anyag betöltése párosításhoz / accept utáni újraértékeléshez. */
export async function loadMaterialRefForMap(
  supabase: SupabaseClient,
  tenantId: string,
  kind: MaterialKind,
  id: string
): Promise<MaterialRef | null> {
  if (kind === 'accessory') {
    const { data, error } = await supabase
      .from('accessories')
      .select('id, name, purchase_price_net, active')
      .eq('tenant_id', tenantId)
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle()
    if (error || !data) return null
    return {
      kind: 'accessory',
      id: data.id as string,
      name: String(data.name),
      purchasePriceNet:
        data.purchase_price_net == null
          ? null
          : Number(data.purchase_price_net),
      lengthMm: null,
      widthMm: null,
      stockUnit: 'db',
      active: Boolean(data.active)
    }
  }
  if (kind === 'sheet') {
    const { data, error } = await supabase
      .from('sheet_materials')
      .select('id, name, purchase_price_net, length_mm, width_mm, active')
      .eq('tenant_id', tenantId)
      .eq('id', id)
      .maybeSingle()
    if (error || !data) return null
    return {
      kind: 'sheet',
      id: data.id as string,
      name: String(data.name),
      purchasePriceNet:
        data.purchase_price_net == null
          ? null
          : Number(data.purchase_price_net),
      lengthMm: Number(data.length_mm),
      widthMm: Number(data.width_mm),
      stockUnit: null,
      active: Boolean(data.active)
    }
  }
  const { data, error } = await supabase
    .from('linear_materials')
    .select(
      'id, name, purchase_price_net, length_mm, width_mm, stock_unit, active'
    )
    .eq('tenant_id', tenantId)
    .eq('id', id)
    .maybeSingle()
  if (error || !data) return null
  return {
    kind: 'linear',
    id: data.id as string,
    name: String(data.name),
    purchasePriceNet:
      data.purchase_price_net == null
        ? null
        : Number(data.purchase_price_net),
    lengthMm: Number(data.length_mm),
    widthMm: data.width_mm == null ? null : Number(data.width_mm),
    stockUnit: (data.stock_unit as 'db' | 'fm') ?? 'fm',
    active: Boolean(data.active)
  }
}
