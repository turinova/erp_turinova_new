import type { SupabaseClient } from '@supabase/supabase-js'

/** Ingyenes POS gyorstermék SKU-k (accessories seed után). */
export const FREE_POS_QUICK_SKUS = ['VZ-LED-01', 'ZS-POLC-02'] as const

/** Ingyenes: számla gomb ki a pulton (nincs számlázás entitlement). */
export async function seedFreePosSettings(
  admin: SupabaseClient,
  tenantId: string
): Promise<void> {
  const { data: existing } = await admin
    .from('tenant_pos_settings')
    .select('tenant_id')
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (existing) {
    const { error } = await admin
      .from('tenant_pos_settings')
      .update({ show_invoice_button: false })
      .eq('tenant_id', tenantId)
    if (error) {
      console.error('seedFreePosSettings update', error.message)
    }
    return
  }

  const { error } = await admin.from('tenant_pos_settings').insert({
    tenant_id: tenantId,
    show_invoice_button: false,
    stock_policy: 'warn',
    allow_cash: true,
    allow_card: true,
    allow_split: true
  })
  if (error) {
    console.error('seedFreePosSettings insert', error.message)
  }
}

/** Ingyenes tenant POS gyorstermék seed (service role). */
export async function seedFreePosQuickItems(
  admin: SupabaseClient,
  tenantId: string
): Promise<void> {
  const { count } = await admin
    .from('pos_quick_items')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)

  if ((count ?? 0) > 0) return

  const { data: accessories, error } = await admin
    .from('accessories')
    .select('id, sku')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .in('sku', [...FREE_POS_QUICK_SKUS])

  if (error) {
    throw new Error(error.message ?? 'POS gyorstermék seed: termékek nem találhatók.')
  }

  const bySku = new Map(
    (accessories ?? []).map((a) => [a.sku as string, a.id as string])
  )

  const rows: Array<{
    tenant_id: string
    accessory_id: string
    sort_order: number
    pos_label: string | null
  }> = []

  for (let i = 0; i < FREE_POS_QUICK_SKUS.length; i++) {
    const sku = FREE_POS_QUICK_SKUS[i]!
    const id = bySku.get(sku)
    if (!id) continue
    rows.push({
      tenant_id: tenantId,
      accessory_id: id,
      sort_order: i,
      pos_label: null
    })
  }

  if (rows.length === 0) {
    throw new Error(
      'POS gyorstermék seed: hiányoznak a seed termékek (VZ-LED-01 / ZS-POLC-02).'
    )
  }

  const { error: insErr } = await admin.from('pos_quick_items').insert(rows)
  if (insErr) {
    if (insErr.message.includes('pos_label')) {
      const legacy = rows.map((row) => ({
        tenant_id: row.tenant_id,
        accessory_id: row.accessory_id,
        sort_order: row.sort_order
      }))
      const { error: legacyErr } = await admin
        .from('pos_quick_items')
        .insert(legacy)
      if (legacyErr) throw new Error(legacyErr.message)
      return
    }
    throw new Error(insErr.message)
  }
}
