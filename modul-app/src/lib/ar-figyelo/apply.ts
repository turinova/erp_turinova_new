import type { SupabaseClient } from '@supabase/supabase-js'

import type { MaterialKind, PriceUnit } from '@/lib/ar-figyelo/types'
import { sellNetFromPurchase } from '@/lib/pricing/margin'

export function materialTable(
  kind: MaterialKind
): 'sheet_materials' | 'linear_materials' | 'accessories' {
  if (kind === 'sheet') return 'sheet_materials'
  if (kind === 'linear') return 'linear_materials'
  return 'accessories'
}

type MaterialPriceRow = {
  purchase_price_net: number | null
  margin_factor: number | null
  price_net: number | null
}

export async function loadMaterialPrices(
  supabase: SupabaseClient,
  tenantId: string,
  kind: MaterialKind,
  materialId: string
): Promise<MaterialPriceRow | null> {
  let q = supabase
    .from(materialTable(kind))
    .select('purchase_price_net, margin_factor, price_net')
    .eq('tenant_id', tenantId)
    .eq('id', materialId)
  if (kind === 'accessory') q = q.is('deleted_at', null)
  const { data, error } = await q.maybeSingle()
  if (error || !data) return null
  return {
    purchase_price_net:
      data.purchase_price_net == null ? null : Number(data.purchase_price_net),
    margin_factor: data.margin_factor == null ? null : Number(data.margin_factor),
    price_net: data.price_net == null ? null : Number(data.price_net)
  }
}

export type ApplyPriceInput = {
  tenantId: string
  proposalId: string
  kind: MaterialKind
  materialId: string
  newPrice: number
  priceUnit: PriceUnit
  recalcSell: boolean
  auto: boolean
  userId: string | null
  supplierId: string | null
  invoiceNumber: string | null
  invoiceIssueDate: string | null
}

export type ApplyPriceResult =
  | { ok: true; oldPrice: number | null }
  | { ok: false; message: string }

/**
 * Beszerzési ár írása + ártörténet + javaslat lezárása (accepted).
 * Kézi és automatikus frissítés ugyanezt használja.
 */
export async function applyPriceChange(
  supabase: SupabaseClient,
  input: ApplyPriceInput
): Promise<ApplyPriceResult> {
  const mat = await loadMaterialPrices(
    supabase,
    input.tenantId,
    input.kind,
    input.materialId
  )
  if (!mat) return { ok: false, message: 'Az anyag nem található.' }

  const newPurchase = Math.round(input.newPrice)
  const patch: Record<string, unknown> = {
    purchase_price_net: newPurchase,
    updated_at: new Date().toISOString()
  }
  let newSell: number | null = null
  if (input.recalcSell) {
    const margin = mat.margin_factor
    if (margin == null || margin <= 0) {
      if (!input.auto) {
        return {
          ok: false,
          message:
            'Nincs árrés szorzó az anyagon — előbb állítsd be, vagy frissíts szorzó nélkül.'
        }
      }
    } else {
      newSell = sellNetFromPurchase(newPurchase, margin)
      patch.price_net = newSell
    }
  }

  let upd = supabase
    .from(materialTable(input.kind))
    .update(patch)
    .eq('tenant_id', input.tenantId)
    .eq('id', input.materialId)
  if (input.kind === 'accessory') upd = upd.is('deleted_at', null)
  const { error: updErr } = await upd
  if (updErr) return { ok: false, message: updErr.message }

  const { error: histErr } = await supabase.from('material_price_history').insert({
    tenant_id: input.tenantId,
    material_kind: input.kind,
    material_id: input.materialId,
    old_price_net: mat.purchase_price_net,
    new_price_net: newPurchase,
    price_unit: input.priceUnit,
    invoice_number: input.invoiceNumber,
    invoice_issue_date: input.invoiceIssueDate,
    supplier_id: input.supplierId,
    proposal_id: input.proposalId,
    recalc_sell: newSell != null,
    old_sell_net: newSell != null ? mat.price_net : null,
    new_sell_net: newSell,
    auto_applied: input.auto,
    created_by: input.userId
  })
  if (histErr) return { ok: false, message: histErr.message }

  const now = new Date().toISOString()
  const { error: propErr } = await supabase
    .from('material_price_proposals')
    .update({
      status: 'accepted',
      decided_by: input.auto ? 'auto' : 'user',
      resolved_at: now,
      resolved_by: input.userId,
      updated_at: now
    })
    .eq('id', input.proposalId)
    .eq('tenant_id', input.tenantId)
  if (propErr) return { ok: false, message: propErr.message }

  return { ok: true, oldPrice: mat.purchase_price_net }
}

/**
 * Visszavonás: csak akkor, ha azóta senki nem írta át az árat.
 * A javaslat „elutasított” lesz, így ugyanez az ár nem jön vissza.
 */
export async function revertPriceChange(
  supabase: SupabaseClient,
  tenantId: string,
  historyId: string,
  userId: string | null
): Promise<{ ok: true; kind: MaterialKind; materialId: string } | { ok: false; message: string }> {
  const { data: h, error } = await supabase
    .from('material_price_history')
    .select(
      'id, material_kind, material_id, old_price_net, new_price_net, old_sell_net, new_sell_net, proposal_id, reverted_at'
    )
    .eq('tenant_id', tenantId)
    .eq('id', historyId)
    .maybeSingle()
  if (error) return { ok: false, message: error.message }
  if (!h) return { ok: false, message: 'A bejegyzés nem található.' }
  if (h.reverted_at) return { ok: false, message: 'Ezt már visszavontad.' }
  if (h.old_price_net == null) {
    return {
      ok: false,
      message: 'Előtte nem volt beszerzési ár — kézzel javítsd az anyagnál.'
    }
  }

  const kind = h.material_kind as MaterialKind
  const materialId = h.material_id as string
  const mat = await loadMaterialPrices(supabase, tenantId, kind, materialId)
  if (!mat) return { ok: false, message: 'Az anyag nem található.' }
  if (mat.purchase_price_net !== Number(h.new_price_net)) {
    return {
      ok: false,
      message: `Azóta újra változott az ár (most ${mat.purchase_price_net ?? '—'} Ft) — nem vonom vissza, nehogy felülírjam.`
    }
  }

  const patch: Record<string, unknown> = {
    purchase_price_net: Number(h.old_price_net),
    updated_at: new Date().toISOString()
  }
  if (
    h.new_sell_net != null &&
    h.old_sell_net != null &&
    mat.price_net === Number(h.new_sell_net)
  ) {
    patch.price_net = Number(h.old_sell_net)
  }
  let upd = supabase
    .from(materialTable(kind))
    .update(patch)
    .eq('tenant_id', tenantId)
    .eq('id', materialId)
  if (kind === 'accessory') upd = upd.is('deleted_at', null)
  const { error: updErr } = await upd
  if (updErr) return { ok: false, message: updErr.message }

  const now = new Date().toISOString()
  const { error: hErr } = await supabase
    .from('material_price_history')
    .update({ reverted_at: now, reverted_by: userId })
    .eq('tenant_id', tenantId)
    .eq('id', historyId)
  if (hErr) return { ok: false, message: hErr.message }

  if (h.proposal_id) {
    await supabase
      .from('material_price_proposals')
      .update({
        status: 'dismissed',
        skip_reason: 'reverted',
        resolved_at: now,
        resolved_by: userId,
        updated_at: now
      })
      .eq('tenant_id', tenantId)
      .eq('id', h.proposal_id as string)
  }

  return { ok: true, kind, materialId }
}
