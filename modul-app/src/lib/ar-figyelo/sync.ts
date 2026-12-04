import type { SupabaseClient } from '@supabase/supabase-js'

import { resolveAccessorySkuIndex } from '@/lib/ar-figyelo/accessory-sku-lookup'
import { parseDimsFromDescription } from '@/lib/ar-figyelo/dims-parse'
import {
  deltaPct,
  evaluateInvoiceLine,
  invoiceDiscountFactor,
  invoiceLookupCodes,
  isDiscountLine,
  lineGroupKey,
  matchAccessoryBySku
} from '@/lib/ar-figyelo/engine'
import { loadMaterialRefForMap } from '@/lib/ar-figyelo/material-ref'
import {
  profileKindFromDescription,
  profileNoise,
  resolveArProfile,
  type ArSupplierProfile
} from '@/lib/ar-figyelo/profiles'
import {
  loadArFigyeloSettings,
  type ArFigyeloSettings
} from '@/lib/ar-figyelo/settings'
import {
  PRICE_DELTA_EPS_PCT,
  type InvoiceLineInput,
  type MaterialKind,
  type MaterialRef,
  type PriceUnit
} from '@/lib/ar-figyelo/types'
import { normalizeNavTaxNumber } from '@/lib/nav/crypto'
import { queryInvoiceDataLines } from '@/lib/nav/osa-client'
import type { NavCredentials } from '@/lib/nav/types'

type WatchedSupplier = {
  id: string
  tax_number: string | null
  name: string
  ar_profile?: string | null
}

type DigestRow = {
  invoice_number: string
  batch_index: string
  supplier_tax_number: string | null
  supplier_name: string | null
  invoice_issue_date: string | null
  invoice_operation: string | null
}

type MapHit = { kind: MaterialKind; materialId: string; isPrimary: boolean }

type StoredLine = {
  id: string
  line_index: number
  description: string | null
  quantity: number | null
  unit_of_measure: string | null
  unit_price_net: number | null
  line_net_huf: number | null
  product_codes: unknown
}

export type ArFigyeloSyncStats = {
  invoices: number
  lines: number
  proposals: number
  autoApplied: number
  newPending: number
  newUnknown: number
  /** Utolsó ok, amiért egy sor nem lett javaslat (kézi párosítás üzenethez). */
  lastStuckReason: string | null
}

function emptyStats(): ArFigyeloSyncStats {
  return {
    invoices: 0,
    lines: 0,
    proposals: 0,
    autoApplied: 0,
    newPending: 0,
    newUnknown: 0,
    lastStuckReason: null
  }
}

type SyncCtx = {
  supabase: SupabaseClient
  tenantId: string
  settings: ArFigyeloSettings
  maps: Map<string, MapHit>
  /** kind:materialId → fő beszállító id */
  primaryByMaterial: Map<string, string>
  ignoreMap: Map<string, string[]>
  accessoryBySku: Map<string, string>
  stats: ArFigyeloSyncStats
  nowMs: number
}

function taxKey(raw: string | null | undefined): string | null {
  if (!raw) return null
  const digits = raw.replace(/\D/g, '')
  if (digits.length < 8) return null
  return digits.slice(0, 8)
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

async function loadWatchedSuppliers(
  supabase: SupabaseClient,
  tenantId: string
): Promise<WatchedSupplier[]> {
  const { data, error } = await supabase
    .from('suppliers')
    .select('id, tax_number, name, ar_profile')
    .eq('tenant_id', tenantId)
    .eq('price_watch', true)
    .is('deleted_at', null)
  if (error) {
    if (/price_watch|schema cache|column/i.test(error.message)) return []
    throw new Error(`Ár figyelő beszállítók: ${error.message}`)
  }
  return (data ?? []) as WatchedSupplier[]
}

async function loadSuppliersById(
  supabase: SupabaseClient,
  tenantId: string,
  ids: string[]
): Promise<Map<string, WatchedSupplier>> {
  const out = new Map<string, WatchedSupplier>()
  if (ids.length === 0) return out
  const { data } = await supabase
    .from('suppliers')
    .select('id, tax_number, name, ar_profile')
    .eq('tenant_id', tenantId)
    .in('id', ids)
  for (const s of (data ?? []) as WatchedSupplier[]) out.set(s.id, s)
  return out
}

async function loadMaps(
  supabase: SupabaseClient,
  tenantId: string,
  supplierIds: string[]
): Promise<{
  maps: Map<string, MapHit>
  primaryByMaterial: Map<string, string>
}> {
  const maps = new Map<string, MapHit>()
  const primaryByMaterial = new Map<string, string>()
  if (supplierIds.length === 0) return { maps, primaryByMaterial }
  const { data, error } = await supabase
    .from('supplier_material_maps')
    .select('supplier_id, external_code, material_kind, material_id, is_primary')
    .eq('tenant_id', tenantId)
    .in('supplier_id', supplierIds)
  if (error) {
    if (/supplier_material_maps|schema cache/i.test(error.message)) {
      return { maps, primaryByMaterial }
    }
    throw new Error(`Ár figyelő map: ${error.message}`)
  }
  for (const row of data ?? []) {
    const code = String(row.external_code ?? '').trim().toLowerCase()
    if (!code) continue
    const isPrimary = row.is_primary !== false
    maps.set(`${row.supplier_id}::${code}`, {
      kind: row.material_kind as MaterialKind,
      materialId: row.material_id as string,
      isPrimary
    })
    if (isPrimary) {
      primaryByMaterial.set(
        `${row.material_kind}:${row.material_id}`,
        row.supplier_id as string
      )
    }
  }
  return { maps, primaryByMaterial }
}

async function loadIgnorePatterns(
  supabase: SupabaseClient,
  tenantId: string,
  supplierIds: string[]
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>()
  for (const id of supplierIds) out.set(id, [])
  if (supplierIds.length === 0) return out

  const { data, error } = await supabase
    .from('supplier_ar_figyelo_ignores')
    .select('supplier_id, pattern')
    .eq('tenant_id', tenantId)
    .in('supplier_id', supplierIds)
  if (error) {
    if (/supplier_ar_figyelo_ignores|schema cache/i.test(error.message)) {
      return out
    }
    throw new Error(`Ár figyelő ignore: ${error.message}`)
  }
  for (const row of data ?? []) {
    const p = String(row.pattern ?? '').trim()
    if (!p || !row.supplier_id) continue
    const sid = row.supplier_id as string
    if (!out.has(sid)) out.set(sid, [])
    out.get(sid)!.push(p)
  }
  return out
}

async function buildCtx(
  supabase: SupabaseClient,
  tenantId: string,
  supplierIds: string[]
): Promise<SyncCtx> {
  const [settings, mapData, ignoreMap] = await Promise.all([
    loadArFigyeloSettings(supabase, tenantId),
    loadMaps(supabase, tenantId, supplierIds),
    loadIgnorePatterns(supabase, tenantId, supplierIds)
  ])
  return {
    supabase,
    tenantId,
    settings,
    maps: mapData.maps,
    primaryByMaterial: mapData.primaryByMaterial,
    ignoreMap,
    accessoryBySku: new Map(),
    stats: emptyStats(),
    nowMs: Date.now()
  }
}

type ExistingProposal = { status: string; skipReason: string | null }

async function loadExistingProposals(
  supabase: SupabaseClient,
  tenantId: string,
  lineIds: string[]
): Promise<Map<string, ExistingProposal>> {
  const out = new Map<string, ExistingProposal>()
  for (const part of chunk(lineIds, 200)) {
    const { data, error } = await supabase
      .from('material_price_proposals')
      .select('invoice_line_id, status, skip_reason')
      .eq('tenant_id', tenantId)
      .in('invoice_line_id', part)
    if (error) continue
    for (const row of data ?? []) {
      if (!row.invoice_line_id) continue
      out.set(String(row.invoice_line_id), {
        status: String(row.status),
        skipReason: (row.skip_reason as string | null) ?? null
      })
    }
  }
  return out
}

/** Döntött és döntésre váró sorokat a feldolgozás nem írja felül. */
const PROTECTED_STATUSES = new Set(['accepted', 'dismissed', 'pending'])

function toLineInput(row: StoredLine): InvoiceLineInput {
  const codes = Array.isArray(row.product_codes)
    ? (row.product_codes as string[])
    : []
  return {
    lineIndex: Number(row.line_index),
    description: row.description || null,
    quantity: row.quantity == null ? null : Number(row.quantity),
    unitOfMeasure: row.unit_of_measure || null,
    unitPriceNet: row.unit_price_net == null ? null : Number(row.unit_price_net),
    lineNetHuf: row.line_net_huf == null ? null : Number(row.line_net_huf),
    productCodes: codes
  }
}

function applyDiscount(line: InvoiceLineInput, factor: number): InvoiceLineInput {
  return {
    ...line,
    unitPriceNet:
      line.unitPriceNet == null ? null : line.unitPriceNet * factor,
    lineNetHuf: line.lineNetHuf == null ? null : line.lineNetHuf * factor
  }
}

async function upsertProposal(
  ctx: SyncCtx,
  payload: Record<string, unknown>
): Promise<string | null> {
  const { data, error } = await ctx.supabase
    .from('material_price_proposals')
    .upsert(payload, { onConflict: 'tenant_id,invoice_line_id' })
    .select('id')
    .maybeSingle()
  if (error) {
    console.warn('[ar-figyelo] proposal upsert:', error.message)
    return null
  }
  return (data?.id as string | undefined) ?? null
}

async function supersedeOlderPending(
  ctx: SyncCtx,
  kind: MaterialKind,
  materialId: string,
  keepLineId: string
) {
  const now = new Date().toISOString()
  await ctx.supabase
    .from('material_price_proposals')
    .update({
      status: 'dismissed',
      skip_reason: 'superseded',
      resolved_at: now,
      updated_at: now
    })
    .eq('tenant_id', ctx.tenantId)
    .eq('material_kind', kind)
    .eq('material_id', materialId)
    .eq('status', 'pending')
    .neq('invoice_line_id', keepLineId)
}

/** Van-e újabb (elfogadott vagy döntésre váró) számla ugyanerre az anyagra. */
async function hasNewerDecision(
  ctx: SyncCtx,
  kind: MaterialKind,
  materialId: string,
  invoiceDate: string | null,
  lineId: string
): Promise<boolean> {
  if (!invoiceDate) return false
  const { data } = await ctx.supabase
    .from('material_price_proposals')
    .select('invoice_issue_date')
    .eq('tenant_id', ctx.tenantId)
    .eq('material_kind', kind)
    .eq('material_id', materialId)
    .in('status', ['accepted', 'pending'])
    .neq('invoice_line_id', lineId)
    .gt('invoice_issue_date', invoiceDate)
    .limit(1)
  return (data ?? []).length > 0
}

/** Ugyanezt az árat (±2%) a felhasználó korábban elutasította. */
async function wasDismissedBefore(
  ctx: SyncCtx,
  kind: MaterialKind,
  materialId: string,
  supplierId: string,
  proposed: number
): Promise<boolean> {
  const { data } = await ctx.supabase
    .from('material_price_proposals')
    .select('proposed_price_net')
    .eq('tenant_id', ctx.tenantId)
    .eq('material_kind', kind)
    .eq('material_id', materialId)
    .eq('supplier_id', supplierId)
    .eq('status', 'dismissed')
    .or('skip_reason.is.null,skip_reason.eq.reverted')
    .order('resolved_at', { ascending: false, nullsFirst: false })
    .limit(1)
  const prev = data?.[0]?.proposed_price_net
  if (prev == null) return false
  const p = Number(prev)
  if (!Number.isFinite(p) || p <= 0) return false
  return Math.abs((proposed - p) / p) * 100 < PRICE_DELTA_EPS_PCT
}

type PendingCandidate = {
  row: StoredLine
  line: InvoiceLineInput
  gKey: string
  material: MaterialRef
  isPrimary: boolean
  oldPriceNet: number | null
  proposedPriceNet: number
  priceUnit: PriceUnit
  deltaPct: number | null
  note: string | null
  existing: ExistingProposal | undefined
}

type InvoiceMeta = {
  supplier: WatchedSupplier
  invoiceNumber: string
  issueDate: string | null
}

/**
 * Egy számla tételeinek kiértékelése és mentése.
 * Ugyanez fut a NAV-ból frissen letöltött és a már tárolt soroknál.
 */
async function processInvoice(
  ctx: SyncCtx,
  inv: InvoiceMeta,
  rows: StoredLine[]
): Promise<void> {
  const { supabase, tenantId } = ctx
  const profile: ArSupplierProfile = resolveArProfile(inv.supplier)
  const existing = await loadExistingProposals(
    supabase,
    tenantId,
    rows.map((r) => r.id)
  )

  const rawInputs = rows.map(toLineInput)
  const discount = invoiceDiscountFactor(rawInputs)

  if (profile.skuAutoMap) {
    const skus = rawInputs.flatMap((l) => invoiceLookupCodes(l))
    const missing = skus.filter((s) => !ctx.accessoryBySku.has(s))
    if (missing.length > 0) {
      const more = await resolveAccessorySkuIndex(supabase, tenantId, missing)
      for (const [k, v] of more) ctx.accessoryBySku.set(k, v)
    }
  }

  const ignorePatterns = ctx.ignoreMap.get(inv.supplier.id) ?? []
  const pending: PendingCandidate[] = []

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    const prev = existing.get(row.id)
    if (prev && PROTECTED_STATUSES.has(prev.status)) continue

    const rawLine = rawInputs[i]!
    const discounted = discount != null && !isDiscountLine(rawLine)
    const line = discounted ? applyDiscount(rawLine, discount!) : rawLine
    const gKey = lineGroupKey(line)
    const lookupCodes = invoiceLookupCodes(line)
    const forcedKind = profileKindFromDescription(profile, line.description)

    let mapHit: MapHit | undefined
    for (const c of lookupCodes) {
      const hit = ctx.maps.get(`${inv.supplier.id}::${c}`)
      if (hit) {
        mapHit = hit
        break
      }
    }
    if (!mapHit) {
      mapHit =
        ctx.maps.get(`${inv.supplier.id}::${gKey}`) ??
        (gKey.startsWith('code:') || gKey.startsWith('desc:')
          ? ctx.maps.get(`${inv.supplier.id}::${gKey.slice(gKey.indexOf(':') + 1)}`)
          : undefined)
    }

    let mapped: MaterialRef | null = null
    if (mapHit) {
      mapped = await loadMaterialRefForMap(
        supabase,
        tenantId,
        mapHit.kind,
        mapHit.materialId
      )
    } else if (profile.skuAutoMap && forcedKind == null) {
      const skuHit = matchAccessoryBySku(ctx.accessoryBySku, line)
      if (skuHit) {
        mapped = await loadMaterialRefForMap(
          supabase,
          tenantId,
          'accessory',
          skuHit.accessoryId
        )
        if (mapped) {
          const matKey = `accessory:${skuHit.accessoryId}`
          const owner = ctx.primaryByMaterial.get(matKey)
          const isPrimary = owner == null || owner === inv.supplier.id
          if (isPrimary) ctx.primaryByMaterial.set(matKey, inv.supplier.id)
          mapHit = { kind: 'accessory', materialId: skuHit.accessoryId, isPrimary }
          ctx.maps.set(`${inv.supplier.id}::${skuHit.matchedCode}`, mapHit)
          await supabase.from('supplier_material_maps').upsert(
            {
              tenant_id: tenantId,
              supplier_id: inv.supplier.id,
              external_code: skuHit.matchedCode,
              material_kind: 'accessory',
              material_id: skuHit.accessoryId,
              is_primary: isPrimary
            },
            { onConflict: 'tenant_id,supplier_id,external_code' }
          )
        }
      }
    }

    const bypassNoise =
      prev?.status === 'needs_match' && prev.skipReason === 'user_restored'
    const result =
      !bypassNoise && profileNoise(profile, line.description)
        ? ({ status: 'skipped_noise', skipReason: 'noise_keyword' } as const)
        : evaluateInvoiceLine({ line, mapped, ignorePatterns, bypassNoise })

    const baseRow: Record<string, unknown> = {
      tenant_id: tenantId,
      supplier_id: inv.supplier.id,
      invoice_line_id: row.id,
      invoice_number: inv.invoiceNumber,
      invoice_issue_date: inv.issueDate,
      line_description: line.description,
      group_key: gKey,
      updated_at: new Date().toISOString()
    }

    if (result.status === 'skipped_noise') {
      const r = result as {
        skipReason: string
        oldPriceNet?: number | null
        proposedPriceNet?: number
        priceUnit?: string
        deltaPct?: number | null
      }
      await upsertProposal(ctx, {
        ...baseRow,
        material_kind: mapped?.kind ?? forcedKind ?? 'sheet',
        material_id: mapped?.id ?? null,
        old_price_net: r.oldPriceNet ?? mapped?.purchasePriceNet ?? null,
        proposed_price_net: r.proposedPriceNet ?? null,
        price_unit: r.priceUnit ?? 'unknown',
        delta_pct: r.deltaPct ?? null,
        status: 'skipped_noise',
        skip_reason: result.skipReason
      })
      if (mapped) ctx.stats.lastStuckReason = result.skipReason
      continue
    }

    if (result.status === 'needs_match') {
      const dimsHint = parseDimsFromDescription(line.description)
      const hintKind =
        mapped?.kind ??
        forcedKind ??
        dimsHint.kindHint ??
        (lookupCodes.length > 0 ? 'accessory' : 'sheet')
      await upsertProposal(ctx, {
        ...baseRow,
        material_kind: hintKind,
        material_id: mapped?.id ?? null,
        old_price_net: null,
        proposed_price_net:
          result.proposedPriceNet ??
          (line.unitPriceNet == null ? null : Math.round(line.unitPriceNet)),
        price_unit: result.priceUnit ?? 'unknown',
        delta_pct: null,
        status: 'needs_match',
        skip_reason: bypassNoise
          ? 'user_restored'
          : (result.skipReason ?? 'no_map')
      })
      if (!prev) ctx.stats.newUnknown += 1
      ctx.stats.lastStuckReason = result.skipReason ?? 'no_map'
      ctx.stats.proposals += 1
      continue
    }

    pending.push({
      row,
      line,
      gKey,
      material: result.material,
      isPrimary: mapHit?.isPrimary !== false,
      oldPriceNet: result.oldPriceNet,
      proposedPriceNet: result.proposedPriceNet,
      priceUnit: result.priceUnit,
      deltaPct: result.deltaPct,
      note: result.skipReason ?? (discounted ? 'discount_applied' : null),
      existing: prev
    })
  }

  // Ugyanaz az anyag több soron: mennyiséggel súlyozott átlag, egy javaslat.
  const byMaterial = new Map<string, PendingCandidate[]>()
  for (const c of pending) {
    const k = `${c.material.kind}:${c.material.id}`
    const list = byMaterial.get(k)
    if (list) list.push(c)
    else byMaterial.set(k, [c])
  }

  for (const group of byMaterial.values()) {
    let chosen = group[0]!
    if (group.length > 1) {
      let wSum = 0
      let pSum = 0
      for (const c of group) {
        const w = c.line.quantity && c.line.quantity > 0 ? c.line.quantity : 1
        wSum += w
        pSum += w * c.proposedPriceNet
        if ((c.line.quantity ?? 0) > (chosen.line.quantity ?? 0)) chosen = c
      }
      const avg = Math.round(pSum / wSum)
      chosen = {
        ...chosen,
        proposedPriceNet: avg,
        deltaPct: deltaPct(chosen.oldPriceNet, avg),
        note: 'merged_same_invoice'
      }
      for (const c of group) {
        if (c === chosen || c.row.id === chosen.row.id) continue
        await upsertProposal(ctx, {
          tenant_id: tenantId,
          supplier_id: inv.supplier.id,
          invoice_line_id: c.row.id,
          invoice_number: inv.invoiceNumber,
          invoice_issue_date: inv.issueDate,
          line_description: c.line.description,
          group_key: c.gKey,
          material_kind: c.material.kind,
          material_id: c.material.id,
          old_price_net: c.oldPriceNet,
          proposed_price_net: c.proposedPriceNet,
          price_unit: c.priceUnit,
          delta_pct: c.deltaPct,
          status: 'skipped_noise',
          skip_reason: 'merged_same_invoice',
          updated_at: new Date().toISOString()
        })
      }
      if (
        chosen.deltaPct != null &&
        Math.abs(chosen.deltaPct) < PRICE_DELTA_EPS_PCT
      ) {
        await upsertProposal(ctx, {
          tenant_id: tenantId,
          supplier_id: inv.supplier.id,
          invoice_line_id: chosen.row.id,
          invoice_number: inv.invoiceNumber,
          invoice_issue_date: inv.issueDate,
          line_description: chosen.line.description,
          group_key: chosen.gKey,
          material_kind: chosen.material.kind,
          material_id: chosen.material.id,
          old_price_net: chosen.oldPriceNet,
          proposed_price_net: chosen.proposedPriceNet,
          price_unit: chosen.priceUnit,
          delta_pct: chosen.deltaPct,
          status: 'skipped_noise',
          skip_reason: 'delta_below_eps',
          updated_at: new Date().toISOString()
        })
        continue
      }
    }

    await writePriceCandidate(ctx, inv, chosen)
  }
}

async function writePriceCandidate(
  ctx: SyncCtx,
  inv: InvoiceMeta,
  c: PendingCandidate
): Promise<void> {
  const { tenantId } = ctx
  const base: Record<string, unknown> = {
    tenant_id: tenantId,
    supplier_id: inv.supplier.id,
    invoice_line_id: c.row.id,
    invoice_number: inv.invoiceNumber,
    invoice_issue_date: inv.issueDate,
    line_description: c.line.description,
    group_key: c.gKey,
    material_kind: c.material.kind,
    material_id: c.material.id,
    old_price_net: c.oldPriceNet,
    proposed_price_net: c.proposedPriceNet,
    price_unit: c.priceUnit,
    delta_pct: c.deltaPct,
    updated_at: new Date().toISOString()
  }

  if (
    await hasNewerDecision(
      ctx,
      c.material.kind,
      c.material.id,
      inv.issueDate,
      c.row.id
    )
  ) {
    await upsertProposal(ctx, {
      ...base,
      status: 'skipped_noise',
      skip_reason: 'older_invoice'
    })
    ctx.stats.lastStuckReason = 'older_invoice'
    return
  }

  if (
    await wasDismissedBefore(
      ctx,
      c.material.kind,
      c.material.id,
      inv.supplier.id,
      c.proposedPriceNet
    )
  ) {
    await upsertProposal(ctx, {
      ...base,
      status: 'skipped_noise',
      skip_reason: 'previously_dismissed'
    })
    ctx.stats.lastStuckReason = 'previously_dismissed'
    return
  }

  await supersedeOlderPending(ctx, c.material.kind, c.material.id, c.row.id)

  await upsertProposal(ctx, {
    ...base,
    status: 'pending',
    skip_reason: c.note,
    decided_by: null,
    resolved_at: null,
    resolved_by: null
  })
  ctx.stats.proposals += 1
  if (c.existing?.status !== 'pending') ctx.stats.newPending += 1
}

/**
 * Figyelt beszállítók bejövő számláiból tétel + javaslat (árat soha nem módosít — csak javaslat).
 * A legfrissebb N számlát választja, de régebbitől újabb felé dolgozza fel,
 * így anyagonként mindig a legutolsó számla ára marad meg.
 */
export async function syncArFigyeloFromInbound(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  opts?: { daysBack?: number; maxInvoices?: number; fromDate?: string }
): Promise<ArFigyeloSyncStats> {
  const daysBack = opts?.daysBack ?? 14
  const maxInvoices = opts?.maxInvoices ?? 80

  const watched = await loadWatchedSuppliers(supabase, tenantId)
  if (watched.length === 0) return emptyStats()

  const byTax = new Map<string, WatchedSupplier>()
  for (const s of watched) {
    const k = taxKey(s.tax_number)
    if (k) byTax.set(k, s)
  }
  if (byTax.size === 0) return emptyStats()

  let fromIso = opts?.fromDate
  if (!fromIso) {
    const from = new Date()
    from.setUTCDate(from.getUTCDate() - daysBack)
    fromIso = from.toISOString().slice(0, 10)
  }

  const digestLimit = Math.min(4000, Math.max(500, maxInvoices * 6))
  const { data: digests, error: digErr } = await supabase
    .from('nav_inbound_digests')
    .select(
      'invoice_number, batch_index, supplier_tax_number, supplier_name, invoice_issue_date, invoice_operation'
    )
    .eq('tenant_id', tenantId)
    .gte('invoice_issue_date', fromIso)
    .order('invoice_issue_date', { ascending: false })
    .limit(digestLimit)

  if (digErr) throw new Error(`Ár figyelő digest: ${digErr.message}`)

  const relevant: Array<DigestRow & { supplier: WatchedSupplier }> = []
  for (const d of (digests ?? []) as DigestRow[]) {
    const k = taxKey(d.supplier_tax_number)
    if (!k) continue
    const supplier = byTax.get(k)
    if (!supplier) continue
    const op = (d.invoice_operation || '').toUpperCase()
    if (op.includes('STORNO') || op === 'MODIFY') continue
    relevant.push({ ...d, supplier })
    if (relevant.length >= maxInvoices) break
  }
  relevant.reverse()

  const ctx = await buildCtx(
    supabase,
    tenantId,
    [...new Set(relevant.map((r) => r.supplier.id))]
  )

  for (const dig of relevant) {
    let lines
    try {
      lines = await queryInvoiceDataLines(creds, {
        invoiceNumber: dig.invoice_number,
        direction: 'INBOUND',
        batchIndex: dig.batch_index,
        supplierTaxNumber: dig.supplier_tax_number
      })
    } catch (err) {
      console.warn(
        `[ar-figyelo] queryInvoiceData ${dig.invoice_number}:`,
        err instanceof Error ? err.message : err
      )
      continue
    }
    if (lines.length === 0) continue
    ctx.stats.invoices += 1

    const lineRows = lines.map((l) => ({
      tenant_id: tenantId,
      invoice_number: dig.invoice_number,
      batch_index: dig.batch_index || '',
      supplier_tax_number: dig.supplier_tax_number
        ? normalizeNavTaxNumber(dig.supplier_tax_number)
        : null,
      supplier_name: dig.supplier_name,
      invoice_issue_date: dig.invoice_issue_date,
      invoice_operation: dig.invoice_operation,
      line_index: l.lineIndex,
      description: l.description,
      quantity: l.quantity,
      unit_of_measure: l.unitOfMeasure,
      unit_price_net: l.unitPriceNet,
      line_net_huf: l.lineNetHuf,
      product_codes: l.productCodes,
      vtsz: l.vtsz,
      synced_at: new Date().toISOString()
    }))

    const { data: upserted, error: lineErr } = await supabase
      .from('nav_inbound_invoice_lines')
      .upsert(lineRows, {
        onConflict: 'tenant_id,invoice_number,batch_index,line_index'
      })
      .select(
        'id, line_index, description, quantity, unit_of_measure, unit_price_net, line_net_huf, product_codes'
      )

    if (lineErr) {
      if (/nav_inbound_invoice_lines|schema cache/i.test(lineErr.message)) {
        return ctx.stats
      }
      throw new Error(`Ár figyelő tétel mentés: ${lineErr.message}`)
    }

    const saved = (upserted ?? []) as StoredLine[]
    ctx.stats.lines += saved.length
    await processInvoice(
      ctx,
      {
        supplier: dig.supplier,
        invoiceNumber: dig.invoice_number,
        issueDate: dig.invoice_issue_date
      },
      saved
    )

    await new Promise((r) => setTimeout(r, 200))
  }

  return ctx.stats
}

/**
 * Már tárolt számlák újraértékelése NAV hívás nélkül
 * (új párosítás, profil vagy kihagyás után).
 * `proposalIds` nélkül: a legfrissebb ismeretlen tételek számlái.
 */
export async function reevaluateStoredInvoices(
  supabase: SupabaseClient,
  tenantId: string,
  opts?: { proposalIds?: string[]; limit?: number }
): Promise<ArFigyeloSyncStats> {
  let q = supabase
    .from('material_price_proposals')
    .select('invoice_line_id, supplier_id')
    .eq('tenant_id', tenantId)
    .not('invoice_line_id', 'is', null)
  if (opts?.proposalIds?.length) {
    q = q.in('id', opts.proposalIds.slice(0, 500))
  } else {
    q = q
      .eq('status', 'needs_match')
      .order('invoice_issue_date', { ascending: false, nullsFirst: false })
      .limit(opts?.limit ?? 300)
  }
  const { data: props, error } = await q
  if (error || !props?.length) return emptyStats()

  const supplierByLine = new Map<string, string>()
  for (const p of props) {
    if (p.invoice_line_id && p.supplier_id) {
      supplierByLine.set(p.invoice_line_id as string, p.supplier_id as string)
    }
  }
  const lineIds = [...supplierByLine.keys()]
  if (lineIds.length === 0) return emptyStats()

  const invoiceKeys = new Map<
    string,
    { invoiceNumber: string; batchIndex: string; supplierId: string; issueDate: string | null }
  >()
  for (const part of chunk(lineIds, 200)) {
    const { data } = await supabase
      .from('nav_inbound_invoice_lines')
      .select('id, invoice_number, batch_index, invoice_issue_date')
      .eq('tenant_id', tenantId)
      .in('id', part)
    for (const l of data ?? []) {
      const supplierId = supplierByLine.get(l.id as string)
      if (!supplierId) continue
      const key = `${l.invoice_number}::${l.batch_index ?? ''}`
      if (!invoiceKeys.has(key)) {
        invoiceKeys.set(key, {
          invoiceNumber: l.invoice_number as string,
          batchIndex: (l.batch_index as string) ?? '',
          supplierId,
          issueDate: (l.invoice_issue_date as string | null) ?? null
        })
      }
    }
  }

  const invoices = [...invoiceKeys.values()].sort((a, b) =>
    (a.issueDate ?? '').localeCompare(b.issueDate ?? '')
  )
  const supplierIds = [...new Set(invoices.map((i) => i.supplierId))]
  const suppliers = await loadSuppliersById(supabase, tenantId, supplierIds)
  const ctx = await buildCtx(supabase, tenantId, supplierIds)

  for (const inv of invoices) {
    const supplier = suppliers.get(inv.supplierId)
    if (!supplier) continue
    const { data: rows } = await supabase
      .from('nav_inbound_invoice_lines')
      .select(
        'id, line_index, description, quantity, unit_of_measure, unit_price_net, line_net_huf, product_codes'
      )
      .eq('tenant_id', tenantId)
      .eq('invoice_number', inv.invoiceNumber)
      .eq('batch_index', inv.batchIndex)
      .order('line_index', { ascending: true })
    if (!rows?.length) continue
    ctx.stats.invoices += 1
    ctx.stats.lines += rows.length
    await processInvoice(
      ctx,
      {
        supplier,
        invoiceNumber: inv.invoiceNumber,
        issueDate: inv.issueDate
      },
      rows as StoredLine[]
    )
  }
  return ctx.stats
}

export type ArFigyeloRunSource = 'cron' | 'manual' | 'backfill'

/**
 * Teljes Ár figyelő kör: NAV számlák → tárolt ismeretlenek újraértékelése →
 * szabály alapú tippek. Futásnaplót ír (a felület állapotsávjához).
 */
export async function runArFigyelo(
  supabase: SupabaseClient,
  tenantId: string,
  creds: NavCredentials,
  opts: {
    source: ArFigyeloRunSource
    daysBack?: number
    fromDate?: string
    maxInvoices?: number
  }
): Promise<ArFigyeloSyncStats & { ok: boolean; error: string | null }> {
  const { data: runRow } = await supabase
    .from('ar_figyelo_runs')
    .insert({ tenant_id: tenantId, source: opts.source })
    .select('id')
    .maybeSingle()
  const runId = (runRow?.id as string | undefined) ?? null

  const total = emptyStats()
  let error: string | null = null
  try {
    const fresh = await syncArFigyeloFromInbound(supabase, tenantId, creds, {
      daysBack: opts.daysBack,
      fromDate: opts.fromDate,
      maxInvoices: opts.maxInvoices
    })
    const stored = await reevaluateStoredInvoices(supabase, tenantId, {
      limit: 300
    })
    for (const s of [fresh, stored]) {
      total.invoices += s.invoices
      total.lines += s.lines
      total.proposals += s.proposals
      total.autoApplied += s.autoApplied
      total.newPending += s.newPending
      total.newUnknown += s.newUnknown
    }
    total.invoices = fresh.invoices
    total.lines = fresh.lines

    try {
      const { runArFigyeloAiMatch } = await import('@/lib/ar-figyelo/match-run')
      await runArFigyeloAiMatch(supabase, tenantId, {
        limit: 80,
        rulesOnly: true
      })
    } catch (aiErr) {
      console.warn(
        '[ar-figyelo] ai match',
        aiErr instanceof Error ? aiErr.message : aiErr
      )
    }
  } catch (err) {
    error = err instanceof Error ? err.message : 'Ár figyelő hiba.'
  }

  if (runId) {
    await supabase
      .from('ar_figyelo_runs')
      .update({
        finished_at: new Date().toISOString(),
        ok: error == null,
        error,
        invoices: total.invoices,
        lines: total.lines,
        auto_applied: total.autoApplied,
        new_pending: total.newPending,
        new_unknown: total.newUnknown
      })
      .eq('id', runId)
  }

  return { ...total, ok: error == null, error }
}
