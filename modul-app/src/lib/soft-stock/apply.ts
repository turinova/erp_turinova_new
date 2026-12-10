/**
 * ARCHÍV — docs/68-soft-keszlet-archived.md
 * Élő flow nem hívja (sync / ready / cancel kikötve). Újraélesztés előtt nyitó kell.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

import { aggregateSoftOutByMaterial } from '@/lib/soft-stock/calc'

export type SoftInboundLine = {
  id: string
  supplier_id: string
  invoice_number: string
  batch_index: string | null
  line_index: number
  invoice_date: string | null
  qty: number | null
  kind: string | null
  unit: string | null
  skip_reason: string | null
}

/**
 * Párosított bútorlap számla-sor → soft IN (tábla db).
 * Csak unit=sheet + qty>0. Idempotens price_watch_line_id-n.
 */
export async function applySoftInboundFromLine(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    sheetMaterialId: string
    line: SoftInboundLine
    createdBy?: string | null
  }
): Promise<{ ok: true; applied: boolean } | { ok: false; message: string }> {
  const { line } = input
  if (line.skip_reason) return { ok: true, applied: false }
  if (line.kind !== 'sheet') return { ok: true, applied: false }
  if (line.unit !== 'sheet') return { ok: true, applied: false }
  const qty = Number(line.qty)
  if (!(qty > 0)) return { ok: true, applied: false }

  const row = {
    tenant_id: input.tenantId,
    sheet_material_id: input.sheetMaterialId,
    direction: 'in' as const,
    qty_sheets: qty,
    source_type: 'nav_inbound' as const,
    source_id: null,
    price_watch_line_id: line.id,
    supplier_id: line.supplier_id,
    invoice_number: line.invoice_number,
    batch_index: line.batch_index ?? '',
    line_index: line.line_index,
    invoice_date: line.invoice_date,
    quote_id: null,
    created_by: input.createdBy ?? null
  }

  const { error } = await supabase.from('soft_sheet_movements').upsert(row, {
    onConflict: 'price_watch_line_id'
  })
  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      return { ok: true, applied: false }
    }
    // Tábla még nincs migrálva
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      console.warn('[soft-stock] skip (no table):', error.message)
      return { ok: true, applied: false }
    }
    return { ok: false, message: error.message }
  }
  return { ok: true, applied: true }
}

/** Map után: supplier+key összes sheet sora → soft IN. */
export async function backfillSoftInboundForMap(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    supplierId: string
    key: string
    sheetMaterialId: string
    createdBy?: string | null
    limit?: number
  }
): Promise<{ applied: number; failed: number }> {
  const limit = Math.min(500, Math.max(1, input.limit ?? 200))
  const { data, error } = await supabase
    .from('price_watch_lines')
    .select(
      'id, supplier_id, invoice_number, batch_index, line_index, invoice_date, qty, kind, unit, skip_reason'
    )
    .eq('tenant_id', input.tenantId)
    .eq('supplier_id', input.supplierId)
    .eq('key', input.key)
    .eq('kind', 'sheet')
    .is('skip_reason', null)
    .order('invoice_date', { ascending: false, nullsFirst: false })
    .limit(limit)
  if (error) {
    console.warn('[soft-stock] backfill select', error.message)
    return { applied: 0, failed: 0 }
  }

  let applied = 0
  let failed = 0
  for (const raw of data ?? []) {
    const r = await applySoftInboundFromLine(supabase, {
      tenantId: input.tenantId,
      sheetMaterialId: input.sheetMaterialId,
      createdBy: input.createdBy,
      line: {
        id: raw.id as string,
        supplier_id: raw.supplier_id as string,
        invoice_number: String(raw.invoice_number),
        batch_index: (raw.batch_index as string | null) ?? '',
        line_index: Number(raw.line_index),
        invoice_date: (raw.invoice_date as string | null) ?? null,
        qty: raw.qty == null ? null : Number(raw.qty),
        kind: (raw.kind as string | null) ?? null,
        unit: (raw.unit as string | null) ?? null,
        skip_reason: (raw.skip_reason as string | null) ?? null
      }
    })
    if (!r.ok) failed += 1
    else if (r.applied) applied += 1
  }
  return { applied, failed }
}

/**
 * Opti készre állítás → soft OUT (tábla-egyenérték).
 * Csak soft_sheet_movements — soha nem ír sheet_stock_movements-be.
 * Idempotens: unique (opti_order, quote_id, sheet_material_id).
 */
export async function applySoftOptiOutForQuote(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    quoteId: string
    orderNumber?: string | null
    createdBy?: string | null
    /** Backfill: ready_at időbélyeg a havi bontáshoz. */
    createdAt?: string | null
  }
): Promise<{ ok: true; applied: number } | { ok: false; message: string }> {
  const quoteId = input.quoteId.trim()
  if (!quoteId) return { ok: false, message: 'Hiányzik a megrendelés.' }

  const { data: lines, error } = await supabase
    .from('quote_material_lines')
    .select(
      'sheet_material_id, board_grain_mm, board_cross_mm, boards_charged, charged_sqm'
    )
    .eq('quote_id', quoteId)
  if (error) {
    console.warn('[soft-stock] opti out select lines', error.message)
    return { ok: false, message: error.message }
  }

  const byMat = aggregateSoftOutByMaterial(
    (lines ?? []).map((l) => ({
      sheetMaterialId: l.sheet_material_id as string,
      boardGrainMm: Number(l.board_grain_mm) || 0,
      boardCrossMm: Number(l.board_cross_mm) || 0,
      boardsCharged: Number(l.boards_charged) || 0,
      chargedSqm: Number(l.charged_sqm) || 0
    }))
  )
  if (byMat.size === 0) return { ok: true, applied: 0 }

  const orderLabel = (input.orderNumber ?? '').trim()
  const note = orderLabel
    ? `Megrendelés ${orderLabel} · készre állításkor`
    : 'Készre állításkor'

  let applied = 0
  for (const [sheetMaterialId, qty] of byMat) {
    const row: Record<string, unknown> = {
      tenant_id: input.tenantId,
      sheet_material_id: sheetMaterialId,
      direction: 'out' as const,
      qty_sheets: qty,
      source_type: 'opti_order' as const,
      source_id: quoteId,
      price_watch_line_id: null,
      supplier_id: null,
      invoice_number: null,
      batch_index: null,
      line_index: null,
      invoice_date: null,
      quote_id: quoteId,
      note,
      created_by: input.createdBy ?? null
    }
    const { data: inserted, error: insErr } = await supabase
      .from('soft_sheet_movements')
      .insert(row)
      .select('id')
      .maybeSingle()
    if (insErr) {
      if (/duplicate|unique/i.test(insErr.message)) {
        // Már létezik — dátumot mégis ready_at-re igazítjuk.
        if (input.createdAt) {
          await supabase
            .from('soft_sheet_movements')
            .update({ created_at: input.createdAt })
            .eq('tenant_id', input.tenantId)
            .eq('source_type', 'opti_order')
            .eq('source_id', quoteId)
            .eq('sheet_material_id', sheetMaterialId)
            .eq('direction', 'out')
        }
        continue
      }
      if (
        /soft_sheet_movements|schema cache|does not exist/i.test(insErr.message)
      ) {
        console.warn('[soft-stock] skip opti out (no table):', insErr.message)
        return { ok: true, applied: 0 }
      }
      console.warn('[soft-stock] opti out insert', insErr.message)
      return { ok: false, message: insErr.message }
    }
    // Default now() felülírása ready_at-tel (ha a DB default nyert).
    if (input.createdAt && inserted?.id) {
      await supabase
        .from('soft_sheet_movements')
        .update({ created_at: input.createdAt })
        .eq('id', inserted.id as string)
        .eq('tenant_id', input.tenantId)
    }
    applied += 1
  }
  return { ok: true, applied }
}

/** Meglévő opti OUT created_at → quotes.ready_at (kronológia). */
export async function repairSoftOptiOutTimestamps(
  supabase: SupabaseClient,
  input: { tenantId: string; limit?: number }
): Promise<{ updated: number }> {
  const limit = Math.min(2000, Math.max(1, input.limit ?? 500))
  const { data: outs, error } = await supabase
    .from('soft_sheet_movements')
    .select('id, source_id, quote_id')
    .eq('tenant_id', input.tenantId)
    .eq('source_type', 'opti_order')
    .eq('direction', 'out')
    .limit(limit)
  if (error || !outs?.length) return { updated: 0 }

  const quoteIds = [
    ...new Set(
      outs
        .map((o) => (o.source_id as string | null) ?? (o.quote_id as string | null))
        .filter((x): x is string => Boolean(x))
    )
  ]
  if (!quoteIds.length) return { updated: 0 }

  const { data: quotes } = await supabase
    .from('quotes')
    .select('id, ready_at, finished_at')
    .eq('tenant_id', input.tenantId)
    .in('id', quoteIds)
  const atById = new Map<string, string>()
  for (const q of quotes ?? []) {
    const at =
      (q.ready_at as string | null) ?? (q.finished_at as string | null) ?? null
    if (at) atById.set(q.id as string, at)
  }

  let updated = 0
  for (const o of outs) {
    const qid =
      (o.source_id as string | null) ?? (o.quote_id as string | null)
    if (!qid) continue
    const at = atById.get(qid)
    if (!at) continue
    const { error: upErr } = await supabase
      .from('soft_sheet_movements')
      .update({ created_at: at })
      .eq('id', o.id as string)
      .eq('tenant_id', input.tenantId)
    if (!upErr) updated += 1
  }
  return { updated }
}

/**
 * Soft OUT backfill: kész / átadott megrendelések az ablakban (Ár figyelő manuális ~90 nap).
 * Idempotens. created_at = ready_at (havi bontás helyes legyen).
 */
export async function backfillSoftOptiOut(
  supabase: SupabaseClient,
  input: {
    tenantId: string
    daysBack?: number
    createdBy?: string | null
    limit?: number
  }
): Promise<{
  quotes: number
  applied: number
  skipped: number
  failed: number
  timestampsFixed: number
}> {
  const daysBack = Math.min(365, Math.max(1, input.daysBack ?? 90))
  const limit = Math.min(2000, Math.max(1, input.limit ?? 500))
  const from = new Date()
  from.setUTCDate(from.getUTCDate() - daysBack)
  const fromIso = from.toISOString()

  const repaired = await repairSoftOptiOutTimestamps(supabase, {
    tenantId: input.tenantId,
    limit
  })

  const { data: quotes, error } = await supabase
    .from('quotes')
    .select('id, order_number, ready_at, finished_at')
    .eq('tenant_id', input.tenantId)
    .in('status', ['ready', 'finished'])
    .is('deleted_at', null)
    .not('order_number', 'is', null)
    .or(`ready_at.gte."${fromIso}",finished_at.gte."${fromIso}"`)
    .order('ready_at', { ascending: false, nullsFirst: false })
    .limit(limit)
  if (error) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      return {
        quotes: 0,
        applied: 0,
        skipped: 0,
        failed: 0,
        timestampsFixed: repaired.updated
      }
    }
    console.warn('[soft-stock] backfill opti out select', error.message)
    return {
      quotes: 0,
      applied: 0,
      skipped: 0,
      failed: 0,
      timestampsFixed: repaired.updated
    }
  }

  let applied = 0
  let skipped = 0
  let failed = 0
  for (const q of quotes ?? []) {
    const quoteId = q.id as string
    const createdAt =
      (q.ready_at as string | null) ??
      (q.finished_at as string | null) ??
      null
    const res = await applySoftOptiOutForQuote(supabase, {
      tenantId: input.tenantId,
      quoteId,
      orderNumber: (q.order_number as string | null) ?? null,
      createdBy: input.createdBy,
      createdAt
    })
    if (!res.ok) {
      failed += 1
      continue
    }
    if (res.applied > 0) applied += res.applied
    else skipped += 1
  }
  return {
    quotes: (quotes ?? []).length,
    applied,
    skipped,
    failed,
    timestampsFixed: repaired.updated
  }
}

/** Lemondás (ready-ről) → soft OUT sorok törlése ehhez a quote-hoz. */
export async function removeSoftOptiOutForQuote(
  supabase: SupabaseClient,
  input: { tenantId: string; quoteId: string }
): Promise<{ ok: true; removed: number } | { ok: false; message: string }> {
  const quoteId = input.quoteId.trim()
  if (!quoteId) return { ok: false, message: 'Hiányzik a megrendelés.' }

  const { data, error } = await supabase
    .from('soft_sheet_movements')
    .delete()
    .eq('tenant_id', input.tenantId)
    .eq('source_type', 'opti_order')
    .eq('source_id', quoteId)
    .eq('direction', 'out')
    .select('id')
  if (error) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      console.warn('[soft-stock] skip remove opti out (no table):', error.message)
      return { ok: true, removed: 0 }
    }
    return { ok: false, message: error.message }
  }
  return { ok: true, removed: data?.length ?? 0 }
}
