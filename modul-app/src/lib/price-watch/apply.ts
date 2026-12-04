import type { SupabaseClient } from '@supabase/supabase-js'

import { sellNetFromPurchase } from '@/lib/pricing/margin'
import type { PriceUnit } from '@/lib/price-watch/types'

export async function loadSheetPrices(
  supabase: SupabaseClient,
  tenantId: string,
  materialId: string
): Promise<{
  purchase_price_net: number | null
  margin_factor: number | null
  price_net: number | null
} | null> {
  const { data, error } = await supabase
    .from('sheet_materials')
    .select('purchase_price_net, margin_factor, price_net')
    .eq('tenant_id', tenantId)
    .eq('id', materialId)
    .maybeSingle()
  if (error || !data) return null
  return {
    purchase_price_net:
      data.purchase_price_net == null ? null : Number(data.purchase_price_net),
    margin_factor: data.margin_factor == null ? null : Number(data.margin_factor),
    price_net: data.price_net == null ? null : Number(data.price_net)
  }
}

export async function applySheetPriceChange(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    changeId: string
    materialId: string
    newPrice: number
    priceUnit: PriceUnit
    recalcSell: boolean
    userId: string
    supplierId: string | null
    invoiceNumber: string | null
    invoiceDate: string | null
  }
): Promise<{ ok: true } | { ok: false; message: string }> {
  const mat = await loadSheetPrices(supabase, input.tenantId, input.materialId)
  if (!mat) return { ok: false, message: 'A táblás anyag nem található.' }

  const newPurchase = Math.round(input.newPrice)
  const margin = mat.margin_factor
  if (margin == null || margin <= 0) {
    return {
      ok: false,
      message:
        'Nincs árrés szorzó az anyagon — állítsd be a táblás anyaglapon, aztán frissítsd újra az árat.'
    }
  }
  const newSell = sellNetFromPurchase(newPurchase, margin)
  const patch: Record<string, unknown> = {
    purchase_price_net: newPurchase,
    price_net: newSell,
    updated_at: new Date().toISOString()
  }

  const { error: upErr } = await supabase
    .from('sheet_materials')
    .update(patch)
    .eq('tenant_id', input.tenantId)
    .eq('id', input.materialId)
  if (upErr) return { ok: false, message: upErr.message }

  const { error: logErr } = await supabase.from('price_watch_log').insert({
    tenant_id: input.tenantId,
    change_id: input.changeId,
    material_kind: 'sheet',
    material_id: input.materialId,
    supplier_id: input.supplierId,
    invoice_number: input.invoiceNumber,
    invoice_date: input.invoiceDate,
    old_purchase_net: mat.purchase_price_net,
    new_purchase_net: newPurchase,
    old_sell_net: mat.price_net,
    new_sell_net: newSell,
    price_unit: input.priceUnit,
    recalc_sell: true,
    created_by: input.userId
  })
  if (logErr) console.warn('[price-watch] log:', logErr.message)

  const { error: chErr } = await supabase
    .from('price_watch_changes')
    .update({
      status: 'accepted',
      decided_at: new Date().toISOString(),
      decided_by: input.userId,
      updated_at: new Date().toISOString()
    })
    .eq('id', input.changeId)
    .eq('tenant_id', input.tenantId)
  if (chErr) return { ok: false, message: chErr.message }

  return { ok: true }
}

export async function revertSheetPriceChange(
  supabase: SupabaseClient,
  input: { tenantId: string; logId: string; userId: string }
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data: log, error } = await supabase
    .from('price_watch_log')
    .select(
      'id, material_id, old_purchase_net, new_purchase_net, old_sell_net, new_sell_net, recalc_sell, reverted_at, change_id'
    )
    .eq('tenant_id', input.tenantId)
    .eq('id', input.logId)
    .maybeSingle()
  if (error || !log) return { ok: false, message: 'A naplóbejegyzés nem található.' }
  if (log.reverted_at) return { ok: false, message: 'Ez már vissza van vonva.' }
  if (log.old_purchase_net == null) {
    return { ok: false, message: 'Nincs régi ár, amit visszaállíthatnánk.' }
  }

  const mat = await loadSheetPrices(supabase, input.tenantId, log.material_id as string)
  if (!mat) return { ok: false, message: 'Az anyag nem található.' }
  if (
    mat.purchase_price_net != null &&
    Math.round(mat.purchase_price_net) !== Math.round(Number(log.new_purchase_net))
  ) {
    return {
      ok: false,
      message: 'Az ár azóta megváltozott — nem vonható vissza biztonságosan.'
    }
  }

  const patch: Record<string, unknown> = {
    purchase_price_net: Number(log.old_purchase_net),
    updated_at: new Date().toISOString()
  }
  if (
    log.recalc_sell &&
    log.new_sell_net != null &&
    mat.price_net != null &&
    Math.round(mat.price_net) === Math.round(Number(log.new_sell_net)) &&
    log.old_sell_net != null
  ) {
    patch.price_net = Number(log.old_sell_net)
  }

  const { error: upErr } = await supabase
    .from('sheet_materials')
    .update(patch)
    .eq('tenant_id', input.tenantId)
    .eq('id', log.material_id)
  if (upErr) return { ok: false, message: upErr.message }

  await supabase
    .from('price_watch_log')
    .update({
      reverted_at: new Date().toISOString(),
      reverted_by: input.userId
    })
    .eq('id', input.logId)

  if (log.change_id) {
    await supabase
      .from('price_watch_changes')
      .update({
        status: 'dismissed',
        suspect_reason: 'reverted',
        updated_at: new Date().toISOString()
      })
      .eq('id', log.change_id)
  }

  return { ok: true }
}
