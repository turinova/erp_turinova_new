import type { SupabaseClient } from '@supabase/supabase-js'

import { convertToMasterPrice, deltaPct } from '@/lib/price-watch/convert'
import { readInvoiceLine } from '@/lib/price-watch/read'
import {
  detectPresetKey,
  getPresetRules,
  parseStoredRules,
  resolveRulesForSupplier
} from '@/lib/price-watch/rules'
import { decideSafety, pricesNear, sizesMatch } from '@/lib/price-watch/safety'
import {
  PRICE_WATCH_MANUAL_DAYS,
  PRICE_WATCH_MAX_INVOICES,
  type MaterialKind,
  type SupplierRules
} from '@/lib/price-watch/types'
import { normalizeNavTaxNumber } from '@/lib/nav/crypto'
import { queryInvoiceDataLines } from '@/lib/nav/osa-client'
import type { NavCredentials } from '@/lib/nav/types'
export type PriceWatchSyncStats = {
  invoices: number
  lines: number
  newPending: number
  newUnknown: number
  newSuspect: number
}

export type PriceWatchRunSource = 'cron' | 'manual' | 'backfill'

type Watched = {
  id: string
  name: string
  tax_number: string | null
}

function taxKey(raw: string | null | undefined): string | null {
  if (!raw) return null
  const n = normalizeNavTaxNumber(raw)
  return n || null
}

function emptyStats(): PriceWatchSyncStats {
  return { invoices: 0, lines: 0, newPending: 0, newUnknown: 0, newSuspect: 0 }
}

async function loadWatched(
  supabase: SupabaseClient,
  tenantId: string
): Promise<Watched[]> {
  const { data, error } = await supabase
    .from('suppliers')
    .select('id, name, tax_number')
    .eq('tenant_id', tenantId)
    .eq('price_watch', true)
    .is('deleted_at', null)
  if (error) throw new Error(error.message)
  return (data ?? []) as Watched[]
}

/** Hiányzó szabály → preset a név alapján. */
async function ensureRules(
  supabase: SupabaseClient,
  tenantId: string,
  suppliers: Watched[]
): Promise<Map<string, SupplierRules>> {
  const ids = suppliers.map((s) => s.id)
  const { data } = await supabase
    .from('price_watch_rules')
    .select('supplier_id, rules')
    .eq('tenant_id', tenantId)
    .in('supplier_id', ids)

  const existing = new Map<string, SupplierRules>()
  for (const r of data ?? []) {
    const parsed = parseStoredRules(r.rules)
    if (parsed) existing.set(r.supplier_id as string, parsed)
  }

  const inserts: Array<Record<string, unknown>> = []
  for (const s of suppliers) {
    if (existing.has(s.id)) continue
    const { rules, preset } = resolveRulesForSupplier({ name: s.name })
    existing.set(s.id, rules)
    inserts.push({
      tenant_id: tenantId,
      supplier_id: s.id,
      rules,
      source: preset === 'generic' ? 'detected' : 'preset',
      detected_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    })
  }
  if (inserts.length) {
    await supabase.from('price_watch_rules').upsert(inserts, {
      onConflict: 'tenant_id,supplier_id'
    })
  }
  return existing
}

type MapRow = {
  key: string
  kind: MaterialKind
  material_id: string
  ignored: boolean
}

async function loadMaps(
  supabase: SupabaseClient,
  tenantId: string,
  supplierIds: string[]
): Promise<Map<string, MapRow>> {
  const out = new Map<string, MapRow>()
  if (!supplierIds.length) return out
  const { data } = await supabase
    .from('price_watch_maps')
    .select('supplier_id, key, kind, material_id, ignored')
    .eq('tenant_id', tenantId)
    .in('supplier_id', supplierIds)
  for (const r of data ?? []) {
    out.set(`${r.supplier_id}::${r.key}`, {
      key: String(r.key),
      kind: r.kind as MaterialKind,
      material_id: r.material_id as string,
      ignored: Boolean(r.ignored)
    })
  }
  return out
}

async function loadMaterial(
  supabase: SupabaseClient,
  tenantId: string,
  kind: MaterialKind,
  id: string
): Promise<{
  purchase: number | null
  lengthMm: number
  widthMm: number
  thicknessMm: number | null
} | null> {
  const table = kind === 'sheet' ? 'sheet_materials' : 'linear_materials'
  const { data } = await supabase
    .from(table)
    .select('purchase_price_net, length_mm, width_mm, thickness_mm')
    .eq('tenant_id', tenantId)
    .eq('id', id)
    .maybeSingle()
  if (!data) return null
  return {
    purchase: data.purchase_price_net == null ? null : Number(data.purchase_price_net),
    lengthMm: Number(data.length_mm),
    widthMm: Number(data.width_mm),
    thicknessMm: data.thickness_mm == null ? null : Number(data.thickness_mm)
  }
}

/**
 * Figyelt beszállítók számlái → price_watch_lines + changes.
 * Árat soha nem módosít.
 */
export async function syncPriceWatchFromInbound(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  opts?: { daysBack?: number; maxInvoices?: number; fromDate?: string }
): Promise<PriceWatchSyncStats> {
  const daysBack = opts?.daysBack ?? PRICE_WATCH_MANUAL_DAYS
  const maxInvoices = opts?.maxInvoices ?? PRICE_WATCH_MAX_INVOICES
  const stats = emptyStats()

  const watchedAll = await loadWatched(supabase, tenantId)
  // v1: Fa-Feri + ER-FA + Forest táblás. Szálas / munkalap később.
  const watched = watchedAll.filter((s) => {
    const k = detectPresetKey(s.name)
    return k === 'fafer' || k === 'erfa' || k === 'forest'
  })
  if (!watched.length) return stats

  const byTax = new Map<string, Watched>()
  for (const s of watched) {
    const k = taxKey(s.tax_number)
    if (k) byTax.set(k, s)
  }
  if (!byTax.size) return stats

  const rulesBySupplier = await ensureRules(supabase, tenantId, watched)
  const maps = await loadMaps(
    supabase,
    tenantId,
    watched.map((s) => s.id)
  )

  let fromIso = opts?.fromDate
  if (!fromIso) {
    const from = new Date()
    from.setUTCDate(from.getUTCDate() - daysBack)
    fromIso = from.toISOString().slice(0, 10)
  }

  const { data: digests, error: digErr } = await supabase
    .from('nav_inbound_digests')
    .select(
      'invoice_number, batch_index, supplier_tax_number, invoice_issue_date, invoice_operation'
    )
    .eq('tenant_id', tenantId)
    .gte('invoice_issue_date', fromIso)
    .order('invoice_issue_date', { ascending: false })
    .limit(Math.min(4000, Math.max(500, maxInvoices * 6)))
  if (digErr) throw new Error(digErr.message)

  type Dig = {
    invoice_number: string
    batch_index: string
    supplier_tax_number: string | null
    invoice_issue_date: string | null
    invoice_operation: string | null
    supplier: Watched
  }
  const relevant: Dig[] = []
  for (const d of digests ?? []) {
    const k = taxKey(d.supplier_tax_number as string | null)
    if (!k) continue
    const supplier = byTax.get(k)
    if (!supplier) continue
    const op = String(d.invoice_operation || '').toUpperCase()
    if (op.includes('STORNO') || op === 'MODIFY') continue
    relevant.push({
      invoice_number: String(d.invoice_number),
      batch_index: String(d.batch_index || ''),
      supplier_tax_number: d.supplier_tax_number as string | null,
      invoice_issue_date: d.invoice_issue_date as string | null,
      invoice_operation: d.invoice_operation as string | null,
      supplier
    })
    if (relevant.length >= maxInvoices) break
  }
  relevant.reverse()

  for (const dig of relevant) {
    const rules = rulesBySupplier.get(dig.supplier.id) ?? getPresetRules(detectPresetKey(dig.supplier.name))
    let navLines
    try {
      navLines = await queryInvoiceDataLines(creds, {
        invoiceNumber: dig.invoice_number,
        direction: 'INBOUND',
        batchIndex: dig.batch_index,
        supplierTaxNumber: dig.supplier_tax_number
      })
    } catch (err) {
      console.warn(
        `[price-watch] queryInvoiceData ${dig.invoice_number}:`,
        err instanceof Error ? err.message : err
      )
      continue
    }
    if (!navLines.length) continue
    stats.invoices += 1

    for (const nl of navLines) {
      stats.lines += 1
      const read = readInvoiceLine(
        {
          lineIndex: nl.lineIndex,
          description: nl.description,
          quantity: nl.quantity,
          unitOfMeasure: nl.unitOfMeasure,
          unitOfMeasureOwn: null,
          unitPriceNet: nl.unitPriceNet,
          lineNetHuf: nl.lineNetHuf,
          productCodes: nl.productCodes
        },
        rules
      )

      const lineRow: Record<string, unknown> = {
        tenant_id: tenantId,
        supplier_id: dig.supplier.id,
        invoice_number: dig.invoice_number,
        batch_index: dig.batch_index,
        invoice_date: dig.invoice_issue_date,
        line_index: nl.lineIndex,
        description: nl.description,
        qty: nl.quantity,
        uom_raw: nl.unitOfMeasure,
        unit_price_huf: read.unitPriceHuf ?? nl.unitPriceNet,
        line_net_huf: nl.lineNetHuf,
        product_code: read.productCode ?? nl.productCodes[0] ?? null,
        key: read.key ?? null,
        kind: read.kind ?? null,
        unit: read.unit ?? null,
        decor: read.decor ?? null,
        length_mm: read.lengthMm ?? null,
        width_mm: read.widthMm ?? null,
        thickness_mm: read.thicknessMm ?? null,
        skip_reason: read.skip
      }

      const { data: upserted, error: upErr } = await supabase
        .from('price_watch_lines')
        .upsert(lineRow, {
          onConflict: 'tenant_id,invoice_number,batch_index,line_index'
        })
        .select('id')
        .maybeSingle()
      if (upErr || !upserted) {
        console.warn('[price-watch] line upsert:', upErr?.message)
        continue
      }
      const lineId = upserted.id as string

      if (read.skip) continue
      const map = maps.get(`${dig.supplier.id}::${read.key}`)
      if (!map || map.ignored) {
        if (!map) stats.newUnknown += 1
        continue
      }
      if (map.kind !== read.kind) continue

      // Soft készlet IN archiválva — lásd docs/68-soft-keszlet-archived.md

      const mat = await loadMaterial(supabase, tenantId, map.kind, map.material_id)
      if (!mat) continue

      const converted = convertToMasterPrice({
        kind: map.kind,
        unit: read.unit,
        unitPriceHuf: read.unitPriceHuf,
        material: { lengthMm: mat.lengthMm, widthMm: mat.widthMm }
      })
      if (!converted.ok) continue

      const dPct = deltaPct(mat.purchase, converted.pricePerUnit)
      const size = sizesMatch({
        invoice: {
          lengthMm: read.lengthMm,
          widthMm: read.widthMm,
          thicknessMm: read.thicknessMm
        },
        material: {
          lengthMm: mat.lengthMm,
          widthMm: mat.widthMm,
          thicknessMm: mat.thicknessMm
        }
      })

      const { data: prev } = await supabase
        .from('price_watch_changes')
        .select('price_per_unit, status, invoice_date')
        .eq('tenant_id', tenantId)
        .eq('material_kind', map.kind)
        .eq('material_id', map.material_id)
        .eq('supplier_id', dig.supplier.id)
        .in('status', ['accepted', 'pending', 'dismissed'])
        .order('invoice_date', { ascending: false, nullsFirst: false })
        .limit(8)

      const dismissedSame = (prev ?? []).some(
        (p) =>
          p.status === 'dismissed' &&
          pricesNear(Number(p.price_per_unit), converted.pricePerUnit, 2)
      )
      if (dismissedSame) continue

      const newer = (prev ?? []).find(
        (p) =>
          p.invoice_date &&
          dig.invoice_issue_date &&
          p.invoice_date > dig.invoice_issue_date
      )
      if (newer) continue

      const confirmed = (prev ?? []).some(
        (p) =>
          (p.status === 'accepted' || p.status === 'pending') &&
          pricesNear(Number(p.price_per_unit), converted.pricePerUnit, 1) &&
          p.invoice_date &&
          dig.invoice_issue_date &&
          p.invoice_date < dig.invoice_issue_date
      )

      const decision = decideSafety({
        deltaPct: dPct,
        outlierPct: rules.outlierPct,
        sizeOk: size.ok,
        sizeDetail: size.detail,
        confirmedByPrevious: confirmed
      })
      if (decision.action === 'ignore') continue

      // Régi pending ugyanarra az anyagra + beszállítóra → superseded
      // (másik beszállító pendingje megmarad)
      await supabase
        .from('price_watch_changes')
        .update({ status: 'superseded', updated_at: new Date().toISOString() })
        .eq('tenant_id', tenantId)
        .eq('material_kind', map.kind)
        .eq('material_id', map.material_id)
        .eq('supplier_id', dig.supplier.id)
        .eq('status', 'pending')

      const status = decision.action === 'suspect' ? 'suspect' : 'pending'
      const { error: chErr } = await supabase.from('price_watch_changes').insert({
        tenant_id: tenantId,
        line_id: lineId,
        supplier_id: dig.supplier.id,
        material_kind: map.kind,
        material_id: map.material_id,
        price_per_unit: converted.pricePerUnit,
        price_unit: converted.priceUnit,
        base_price: mat.purchase,
        delta_pct: dPct,
        status,
        suspect_reason:
          decision.action === 'suspect' ? decision.detail : null,
        confirmed_by_previous:
          decision.action === 'propose' ? decision.confirmedByPrevious : false,
        invoice_number: dig.invoice_number,
        invoice_date: dig.invoice_issue_date,
        updated_at: new Date().toISOString()
      })
      if (chErr) {
        console.warn('[price-watch] change insert:', chErr.message)
        continue
      }
      if (status === 'pending') stats.newPending += 1
      else stats.newSuspect += 1
    }
  }

  return stats
}

export async function runPriceWatch(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  opts: {
    source: PriceWatchRunSource
    daysBack?: number
    fromDate?: string
    maxInvoices?: number
  }
): Promise<PriceWatchSyncStats & { ok: boolean; error: string | null }> {
  const { data: run, error: runErr } = await supabase
    .from('price_watch_runs')
    .insert({
      tenant_id: tenantId,
      source: opts.source
    })
    .select('id')
    .maybeSingle()
  if (runErr) {
    console.warn('[price-watch] run insert:', runErr.message)
  }
  const runId = run?.id as string | undefined

  try {
    const stats = await syncPriceWatchFromInbound(supabase, tenantId, creds, {
      daysBack: opts.daysBack,
      fromDate: opts.fromDate,
      maxInvoices: opts.maxInvoices
    })
    if (runId) {
      await supabase
        .from('price_watch_runs')
        .update({
          finished_at: new Date().toISOString(),
          ok: true,
          invoices: stats.invoices,
          lines: stats.lines,
          new_pending: stats.newPending,
          new_unknown: stats.newUnknown,
          new_suspect: stats.newSuspect
        })
        .eq('id', runId)
    }
    return { ...stats, ok: true, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ár figyelő hiba.'
    if (runId) {
      await supabase
        .from('price_watch_runs')
        .update({
          finished_at: new Date().toISOString(),
          ok: false,
          error: message
        })
        .eq('id', runId)
    }
    return { ...emptyStats(), ok: false, error: message }
  }
}
