import type { SupabaseClient } from '@supabase/supabase-js'

import { bestTip, type TipCandidate } from '@/lib/price-watch/match-tip'
import type { PriceUnit } from '@/lib/price-watch/types'

export const PRICE_WATCH_PAGE_SIZE = 25

export type PriceWatchTab = 'changes' | 'unmapped' | 'log'

export function parsePriceWatchTab(raw: string | null | undefined): PriceWatchTab {
  return raw === 'unmapped' || raw === 'log' ? raw : 'changes'
}

export type ChangeRow = {
  id: string
  status: 'pending' | 'suspect'
  materialId: string
  materialName: string
  supplierId: string
  supplierName: string
  invoiceNumber: string
  invoiceDate: string | null
  lineDescription: string | null
  /** Ft/tábla a számlán (ha ismert). */
  invoiceUnitPrice: number | null
  lineQty: number | null
  lineKey: string | null
  lengthMm: number | null
  widthMm: number | null
  thicknessMm: number | null
  pricePerUnit: number
  priceUnit: PriceUnit
  basePrice: number | null
  currentPurchase: number | null
  /** Eladási nettó Ft/m² (DB). */
  currentSell: number | null
  marginFactor: number | null
  /** ÁFA % az anyag adóneméből — bruttó előnézethez. */
  vatPercent: number
  deltaPct: number | null
  suspectReason: string | null
  confirmedByPrevious: boolean
}

export type UnmappedRow = {
  id: string
  supplierId: string
  supplierName: string
  invoiceNumber: string
  invoiceDate: string | null
  description: string | null
  key: string
  decor: string | null
  lengthMm: number | null
  widthMm: number | null
  thicknessMm: number | null
  unitPriceHuf: number | null
  tip: {
    materialId: string
    name: string
    lengthMm: number
    widthMm: number
    thicknessMm: number | null
    level: 'sure' | 'maybe'
    score: number
    miss: string[]
  } | null
}

export type LogRow = {
  id: string
  createdAt: string
  materialId: string
  materialName: string
  supplierName: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  oldPurchase: number | null
  newPurchase: number
  priceUnit: PriceUnit
  recalcSell: boolean
  revertedAt: string | null
}

export type PriceWatchCounts = {
  changes: number
  unmapped: number
}

/** Sidebar badge: csak drágább (Δ% > 0) függő árváltozások. */
export async function countPriceWatchBadge(
  supabase: SupabaseClient,
  tenantId: string
): Promise<number> {
  const { count, error } = await supabase
    .from('price_watch_changes')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .in('status', ['pending', 'suspect'])
    .gt('delta_pct', 0)
  if (error) throw new Error(error.message)
  return count ?? 0
}

async function countUnmappedApprox(
  supabase: SupabaseClient,
  tenantId: string
): Promise<number> {
  const rows = await listUnmappedKeys(supabase, tenantId, { page: 1, limit: 500 })
  return rows.total
}

export async function loadPriceWatchCounts(
  supabase: SupabaseClient,
  tenantId: string
): Promise<PriceWatchCounts> {
  const [c, u] = await Promise.all([
    supabase
      .from('price_watch_changes')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .in('status', ['pending', 'suspect']),
    countUnmappedApprox(supabase, tenantId)
  ])
  return { changes: c.count ?? 0, unmapped: u }
}

export async function listPriceChanges(
  supabase: SupabaseClient,
  tenantId: string,
  opts: { page: number }
): Promise<{ rows: ChangeRow[]; total: number }> {
  const from = (opts.page - 1) * PRICE_WATCH_PAGE_SIZE
  const { data, error, count } = await supabase
    .from('price_watch_changes')
    .select(
      'id, status, material_id, supplier_id, invoice_number, invoice_date, price_per_unit, price_unit, base_price, delta_pct, suspect_reason, confirmed_by_previous, line_id',
      { count: 'exact' }
    )
    .eq('tenant_id', tenantId)
    .in('status', ['pending', 'suspect'])
    .eq('material_kind', 'sheet')
    // Legnagyobb +Δ% elöl; null (új ár) a végére.
    .order('delta_pct', { ascending: false, nullsFirst: false })
    .range(from, from + PRICE_WATCH_PAGE_SIZE - 1)
  if (error) throw new Error(error.message)

  const raw = data ?? []
  const matIds = [...new Set(raw.map((r) => r.material_id as string))]
  const supIds = [...new Set(raw.map((r) => r.supplier_id as string))]
  const lineIds = raw.map((r) => r.line_id as string).filter(Boolean)

  const [mats, sups, lines] = await Promise.all([
    matIds.length
      ? supabase
          .from('sheet_materials')
          .select(
            'id, name, purchase_price_net, price_net, margin_factor, tax_rates ( rate_percent )'
          )
          .eq('tenant_id', tenantId)
          .in('id', matIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    supIds.length
      ? supabase
          .from('suppliers')
          .select('id, name')
          .eq('tenant_id', tenantId)
          .in('id', supIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> }),
    lineIds.length
      ? supabase
          .from('price_watch_lines')
          .select(
            'id, description, unit_price_huf, qty, key, length_mm, width_mm, thickness_mm'
          )
          .eq('tenant_id', tenantId)
          .in('id', lineIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> })
  ])

  const matMap = new Map(
    (mats.data ?? []).map((m) => {
      const taxRaw = m.tax_rates as
        | { rate_percent: number | string }
        | { rate_percent: number | string }[]
        | null
        | undefined
      const tax = Array.isArray(taxRaw) ? taxRaw[0] : taxRaw
      return [
        m.id as string,
        {
          name: String(m.name),
          purchase:
            m.purchase_price_net == null ? null : Number(m.purchase_price_net),
          sell: m.price_net == null ? null : Number(m.price_net),
          margin: m.margin_factor == null ? null : Number(m.margin_factor),
          vatPercent: Number(tax?.rate_percent ?? 27)
        }
      ] as const
    })
  )
  const supMap = new Map(
    (sups.data ?? []).map((s) => [s.id as string, String(s.name)])
  )
  const lineMap = new Map(
    (lines.data ?? []).map((l) => [
      l.id as string,
      {
        description: (l.description as string) ?? null,
        unitPrice: l.unit_price_huf == null ? null : Number(l.unit_price_huf),
        qty: l.qty == null ? null : Number(l.qty),
        key: (l.key as string) ?? null,
        lengthMm: l.length_mm == null ? null : Number(l.length_mm),
        widthMm: l.width_mm == null ? null : Number(l.width_mm),
        thicknessMm: l.thickness_mm == null ? null : Number(l.thickness_mm)
      }
    ])
  )

  // pending elöl, aztán |delta| szerint — újrarendezés memóriában
  const rows: ChangeRow[] = raw
    .map((r) => {
      const m = matMap.get(r.material_id as string)
      const l = lineMap.get(r.line_id as string)
      return {
        id: r.id as string,
        status: r.status as 'pending' | 'suspect',
        materialId: r.material_id as string,
        materialName: m?.name ?? 'Anyag',
        supplierId: r.supplier_id as string,
        supplierName: supMap.get(r.supplier_id as string) ?? 'Beszállító',
        invoiceNumber: String(r.invoice_number),
        invoiceDate: (r.invoice_date as string) ?? null,
        lineDescription: l?.description ?? null,
        invoiceUnitPrice: l?.unitPrice ?? null,
        lineQty: l?.qty ?? null,
        lineKey: l?.key ?? null,
        lengthMm: l?.lengthMm ?? null,
        widthMm: l?.widthMm ?? null,
        thicknessMm: l?.thicknessMm ?? null,
        pricePerUnit: Number(r.price_per_unit),
        priceUnit: (r.price_unit as PriceUnit) || 'ft_m2',
        basePrice: r.base_price == null ? null : Number(r.base_price),
        currentPurchase: m?.purchase ?? null,
        currentSell: m?.sell ?? null,
        marginFactor: m?.margin ?? null,
        vatPercent: m?.vatPercent ?? 27,
        deltaPct: r.delta_pct == null ? null : Number(r.delta_pct),
        suspectReason: (r.suspect_reason as string) ?? null,
        confirmedByPrevious: Boolean(r.confirmed_by_previous)
      }
    })
    .sort((a, b) => {
      // Legnagyobb + változás elöl; null (új ár) a végére.
      if (a.deltaPct == null && b.deltaPct == null) return 0
      if (a.deltaPct == null) return 1
      if (b.deltaPct == null) return -1
      return b.deltaPct - a.deltaPct
    })

  return { rows, total: count ?? 0 }
}

/**
 * Párosítandó: sheet sorok key-jel, ami nincs a maps-ben (és nem ignored).
 * Csoportosítva key szerint, legfrissebb számla reprezentál.
 */
export async function listUnmappedKeys(
  supabase: SupabaseClient,
  tenantId: string,
  opts: { page: number; limit?: number }
): Promise<{ rows: UnmappedRow[]; total: number }> {
  const limit = opts.limit ?? PRICE_WATCH_PAGE_SIZE
  const { data: maps } = await supabase
    .from('price_watch_maps')
    .select('supplier_id, key')
    .eq('tenant_id', tenantId)
  const mapped = new Set(
    (maps ?? []).map((m) => `${m.supplier_id}::${m.key}`)
  )

  const { data: lines, error } = await supabase
    .from('price_watch_lines')
    .select(
      'id, supplier_id, invoice_number, invoice_date, description, key, decor, length_mm, width_mm, thickness_mm, unit_price_huf, kind'
    )
    .eq('tenant_id', tenantId)
    .eq('kind', 'sheet')
    .is('skip_reason', null)
    .not('key', 'is', null)
    .order('invoice_date', { ascending: false, nullsFirst: false })
    .limit(2000)
  if (error) throw new Error(error.message)

  const buckets = new Map<string, (typeof lines)[0]>()
  for (const l of lines ?? []) {
    const k = `${l.supplier_id}::${l.key}`
    if (mapped.has(k)) continue
    if (!buckets.has(k)) buckets.set(k, l)
  }
  const groups = [...buckets.values()]
  const total = groups.length
  const slice = groups.slice((opts.page - 1) * limit, opts.page * limit)

  const supIds = [...new Set(slice.map((l) => l.supplier_id as string))]
  const { data: sheets } = await supabase
    .from('sheet_materials')
    .select('id, name, machine_code, length_mm, width_mm, thickness_mm')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .limit(8000)
  const catalog: TipCandidate[] = (sheets ?? []).map((s) => ({
    kind: 'sheet',
    id: s.id as string,
    name: String(s.name),
    machineCode: (s.machine_code as string) ?? null,
    lengthMm: Number(s.length_mm),
    widthMm: Number(s.width_mm),
    thicknessMm: s.thickness_mm == null ? null : Number(s.thickness_mm)
  }))

  const { data: sups } = await supabase
    .from('suppliers')
    .select('id, name')
    .eq('tenant_id', tenantId)
    .in('id', supIds.length ? supIds : ['00000000-0000-0000-0000-000000000000'])
  const supMap = new Map((sups ?? []).map((s) => [s.id as string, String(s.name)]))

  const rows: UnmappedRow[] = slice.map((l) => {
    const tip = bestTip(
      {
        kind: 'sheet',
        decor: (l.decor as string) ?? null,
        lengthMm: l.length_mm == null ? null : Number(l.length_mm),
        widthMm: l.width_mm == null ? null : Number(l.width_mm),
        thicknessMm: l.thickness_mm == null ? null : Number(l.thickness_mm)
      },
      catalog
    )
    return {
      id: l.id as string,
      supplierId: l.supplier_id as string,
      supplierName: supMap.get(l.supplier_id as string) ?? 'Beszállító',
      invoiceNumber: String(l.invoice_number),
      invoiceDate: (l.invoice_date as string) ?? null,
      description: (l.description as string) ?? null,
      key: String(l.key),
      decor: (l.decor as string) ?? null,
      lengthMm: l.length_mm == null ? null : Number(l.length_mm),
      widthMm: l.width_mm == null ? null : Number(l.width_mm),
      thicknessMm: l.thickness_mm == null ? null : Number(l.thickness_mm),
      unitPriceHuf: l.unit_price_huf == null ? null : Number(l.unit_price_huf),
      tip:
        tip && tip.level !== 'none'
          ? {
              materialId: tip.material.id,
              name: tip.material.name,
              lengthMm: tip.material.lengthMm,
              widthMm: tip.material.widthMm,
              thicknessMm: tip.material.thicknessMm,
              level: tip.level,
              score: tip.score,
              miss: tip.miss
            }
          : null
    }
  })

  return { rows, total }
}

export async function listPriceLog(
  supabase: SupabaseClient,
  tenantId: string,
  opts: { page: number }
): Promise<{ rows: LogRow[]; total: number }> {
  const from = (opts.page - 1) * PRICE_WATCH_PAGE_SIZE
  const { data, error, count } = await supabase
    .from('price_watch_log')
    .select(
      'id, created_at, material_id, supplier_id, invoice_number, invoice_date, old_purchase_net, new_purchase_net, price_unit, recalc_sell, reverted_at',
      { count: 'exact' }
    )
    .eq('tenant_id', tenantId)
    .eq('material_kind', 'sheet')
    .order('created_at', { ascending: false })
    .range(from, from + PRICE_WATCH_PAGE_SIZE - 1)
  if (error) throw new Error(error.message)

  const raw = data ?? []
  const matIds = [...new Set(raw.map((r) => r.material_id as string))]
  const supIds = [
    ...new Set(raw.map((r) => r.supplier_id as string | null).filter(Boolean) as string[])
  ]
  const [mats, sups] = await Promise.all([
    matIds.length
      ? supabase
          .from('sheet_materials')
          .select('id, name')
          .eq('tenant_id', tenantId)
          .in('id', matIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    supIds.length
      ? supabase
          .from('suppliers')
          .select('id, name')
          .eq('tenant_id', tenantId)
          .in('id', supIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> })
  ])
  const matMap = new Map((mats.data ?? []).map((m) => [m.id, String(m.name)]))
  const supMap = new Map((sups.data ?? []).map((s) => [s.id, String(s.name)]))

  return {
    total: count ?? 0,
    rows: raw.map((r) => ({
      id: r.id as string,
      createdAt: r.created_at as string,
      materialId: r.material_id as string,
      materialName: matMap.get(r.material_id as string) ?? 'Anyag',
      supplierName: r.supplier_id
        ? (supMap.get(r.supplier_id as string) ?? null)
        : null,
      invoiceNumber: (r.invoice_number as string) ?? null,
      invoiceDate: (r.invoice_date as string) ?? null,
      oldPurchase: r.old_purchase_net == null ? null : Number(r.old_purchase_net),
      newPurchase: Number(r.new_purchase_net),
      priceUnit: (r.price_unit as PriceUnit) || 'ft_m2',
      recalcSell: Boolean(r.recalc_sell),
      revertedAt: (r.reverted_at as string) ?? null
    }))
  }
}

export type SheetMapRow = {
  id: string
  supplierId: string
  supplierName: string
  key: string
  /** Legfrissebb számlaszöveg ehhez a kulcshoz, ha van. */
  sampleDescription: string | null
  createdAt: string
}

/** Táblás anyaghoz tartozó aktív (nem ignored) párosítások. */
export async function listMapsForSheetMaterial(
  supabase: SupabaseClient,
  tenantId: string,
  materialId: string
): Promise<SheetMapRow[]> {
  const { data: maps, error } = await supabase
    .from('price_watch_maps')
    .select('id, supplier_id, key, created_at')
    .eq('tenant_id', tenantId)
    .eq('kind', 'sheet')
    .eq('material_id', materialId)
    .eq('ignored', false)
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  if (!maps?.length) return []

  const supIds = [...new Set(maps.map((m) => m.supplier_id as string))]
  const keys = maps.map((m) => String(m.key))
  const [{ data: sups }, { data: lines }] = await Promise.all([
    supabase
      .from('suppliers')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .in('id', supIds),
    supabase
      .from('price_watch_lines')
      .select('supplier_id, key, description, invoice_date')
      .eq('tenant_id', tenantId)
      .in('supplier_id', supIds)
      .in('key', keys)
      .order('invoice_date', { ascending: false, nullsFirst: false })
      .limit(400)
  ])
  const supMap = new Map((sups ?? []).map((s) => [s.id as string, String(s.name)]))
  const descBySk = new Map<string, string>()
  for (const l of lines ?? []) {
    const sk = `${l.supplier_id}::${l.key}`
    if (descBySk.has(sk)) continue
    if (l.description) descBySk.set(sk, String(l.description))
  }

  return maps.map((m) => ({
    id: m.id as string,
    supplierId: m.supplier_id as string,
    supplierName: supMap.get(m.supplier_id as string) ?? 'Beszállító',
    key: String(m.key),
    sampleDescription: descBySk.get(`${m.supplier_id}::${m.key}`) ?? null,
    createdAt: m.created_at as string
  }))
}

/** Párosítatlan kulcsok egy beszállítótól (anyaglap hozzáadáshoz). */
export async function listUnmappedKeysForSupplier(
  supabase: SupabaseClient,
  tenantId: string,
  supplierId: string,
  limit = 40
): Promise<Array<{ key: string; description: string | null; invoiceDate: string | null }>> {
  const { data: maps } = await supabase
    .from('price_watch_maps')
    .select('key')
    .eq('tenant_id', tenantId)
    .eq('supplier_id', supplierId)
  const mapped = new Set((maps ?? []).map((m) => String(m.key)))

  const { data: lines, error } = await supabase
    .from('price_watch_lines')
    .select('key, description, invoice_date')
    .eq('tenant_id', tenantId)
    .eq('supplier_id', supplierId)
    .eq('kind', 'sheet')
    .is('skip_reason', null)
    .not('key', 'is', null)
    .order('invoice_date', { ascending: false, nullsFirst: false })
    .limit(500)
  if (error) throw new Error(error.message)

  const out: Array<{
    key: string
    description: string | null
    invoiceDate: string | null
  }> = []
  const seen = new Set<string>()
  for (const l of lines ?? []) {
    const key = String(l.key)
    if (!key || mapped.has(key) || seen.has(key)) continue
    seen.add(key)
    out.push({
      key,
      description: (l.description as string) ?? null,
      invoiceDate: (l.invoice_date as string) ?? null
    })
    if (out.length >= limit) break
  }
  return out
}

export async function loadLastRun(
  supabase: SupabaseClient,
  tenantId: string
): Promise<{
  startedAt: string
  finishedAt: string | null
  ok: boolean | null
  error: string | null
  invoices: number
  newPending: number
  newUnknown: number
  newSuspect: number
} | null> {
  const { data } = await supabase
    .from('price_watch_runs')
    .select(
      'started_at, finished_at, ok, error, invoices, new_pending, new_unknown, new_suspect'
    )
    .eq('tenant_id', tenantId)
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!data) return null
  return {
    startedAt: data.started_at as string,
    finishedAt: (data.finished_at as string) ?? null,
    ok: data.ok == null ? null : Boolean(data.ok),
    error: (data.error as string) ?? null,
    invoices: Number(data.invoices ?? 0),
    newPending: Number(data.new_pending ?? 0),
    newUnknown: Number(data.new_unknown ?? 0),
    newSuspect: Number(data.new_suspect ?? 0)
  }
}
