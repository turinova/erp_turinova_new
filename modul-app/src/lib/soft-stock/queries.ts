import type { SupabaseClient } from '@supabase/supabase-js'

import type {
  SoftBalanceRow,
  SoftKpiSummary,
  SoftLedgerRow,
  SoftLedgerSummary,
  SoftMaterialYearSummary,
  SoftMonthBucket,
  SoftMovementRow,
  SoftSupplierFacet
} from '@/lib/soft-stock/types'

export const SOFT_STOCK_PAGE_SIZE = 25
export const SOFT_MOVEMENT_PAGE_SIZE = 25

function signedQty(direction: string, qty: number): number {
  return direction === 'out' ? -Math.abs(qty) : Math.abs(qty)
}

function sheetAreaM2(lengthMm: number, widthMm: number): number | null {
  if (!(lengthMm > 0) || !(widthMm > 0)) return null
  const a = (lengthMm * widthMm) / 1_000_000
  return a > 0.05 ? a : null
}

function estimatedValue(
  softQty: number,
  purchasePerM2: number | null,
  lengthMm: number,
  widthMm: number
): number | null {
  if (!(softQty > 0) || purchasePerM2 == null || !(purchasePerM2 > 0)) return null
  const area = sheetAreaM2(lengthMm, widthMm)
  if (area == null) return null
  return Math.round(softQty * purchasePerM2 * area)
}

type Agg = {
  soft: number
  lastAt: string | null
  lastSupplierId: string | null
}

async function loadSoftAggregates(
  supabase: SupabaseClient,
  tenantId: string
): Promise<{
  byMat: Map<string, Agg>
  nameById: Map<string, string>
  dimsById: Map<string, { lengthMm: number; widthMm: number; purchase: number | null }>
  supName: Map<string, string>
} | null> {
  const { data: moves, error } = await supabase
    .from('soft_sheet_movements')
    .select(
      'sheet_material_id, direction, qty_sheets, created_at, supplier_id, source_type'
    )
    .eq('tenant_id', tenantId)
  if (error) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      return null
    }
    throw new Error(error.message)
  }

  const byMat = new Map<string, Agg>()
  for (const m of moves ?? []) {
    const id = m.sheet_material_id as string
    const qty = signedQty(String(m.direction), Number(m.qty_sheets) || 0)
    const prev = byMat.get(id) ?? {
      soft: 0,
      lastAt: null,
      lastSupplierId: null
    }
    prev.soft += qty
    const created = m.created_at as string
    if (
      m.source_type === 'nav_inbound' &&
      (!prev.lastAt || created > prev.lastAt)
    ) {
      prev.lastAt = created
      prev.lastSupplierId = (m.supplier_id as string | null) ?? null
    }
    byMat.set(id, prev)
  }

  const matIds = [...byMat.keys()]
  if (matIds.length === 0) {
    return {
      byMat,
      nameById: new Map(),
      dimsById: new Map(),
      supName: new Map()
    }
  }

  const { data: mats, error: matErr } = await supabase
    .from('sheet_materials')
    .select('id, name, length_mm, width_mm, purchase_price_net')
    .eq('tenant_id', tenantId)
    .in('id', matIds)
  if (matErr) throw new Error(matErr.message)

  const nameById = new Map<string, string>()
  const dimsById = new Map<
    string,
    { lengthMm: number; widthMm: number; purchase: number | null }
  >()
  for (const m of mats ?? []) {
    const id = m.id as string
    nameById.set(id, String(m.name))
    dimsById.set(id, {
      lengthMm: Number(m.length_mm) || 0,
      widthMm: Number(m.width_mm) || 0,
      purchase:
        m.purchase_price_net == null ? null : Number(m.purchase_price_net)
    })
  }

  const supIds = [
    ...new Set(
      [...byMat.values()]
        .map((a) => a.lastSupplierId)
        .filter((x): x is string => Boolean(x))
    )
  ]
  const supName = new Map<string, string>()
  if (supIds.length) {
    const { data: sups } = await supabase
      .from('suppliers')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .in('id', supIds)
    for (const s of sups ?? []) {
      supName.set(s.id as string, String(s.name))
    }
  }

  return { byMat, nameById, dimsById, supName }
}

function buildRows(
  agg: NonNullable<Awaited<ReturnType<typeof loadSoftAggregates>>>
): SoftBalanceRow[] {
  return [...agg.byMat.entries()].map(([id, a]) => {
    const dims = agg.dimsById.get(id)
    const soft = Math.round(a.soft * 1000) / 1000
    return {
      sheetMaterialId: id,
      materialName: agg.nameById.get(id) ?? 'Ismeretlen anyag',
      softQty: soft,
      estimatedValueHuf: dims
        ? estimatedValue(soft, dims.purchase, dims.lengthMm, dims.widthMm)
        : null,
      lastSupplierId: a.lastSupplierId,
      lastSupplierName: a.lastSupplierId
        ? (agg.supName.get(a.lastSupplierId) ?? null)
        : null
    }
  })
}

export async function listSoftBalances(
  supabase: SupabaseClient,
  tenantId: string,
  opts: {
    page: number
    q?: string
    supplierId?: string | null
  }
): Promise<{
  rows: SoftBalanceRow[]
  total: number
  summary: SoftKpiSummary
  suppliers: SoftSupplierFacet[]
}> {
  const empty = {
    rows: [] as SoftBalanceRow[],
    total: 0,
    summary: {
      totalSoftQty: 0,
      estimatedValueHuf: null as number | null
    },
    suppliers: [] as SoftSupplierFacet[]
  }

  const agg = await loadSoftAggregates(supabase, tenantId)
  if (!agg || agg.byMat.size === 0) return empty

  let rows = buildRows(agg)

  const facetMap = new Map<string, SoftSupplierFacet>()
  for (const r of rows) {
    if (!r.lastSupplierId || !r.lastSupplierName) continue
    const f = facetMap.get(r.lastSupplierId) ?? {
      id: r.lastSupplierId,
      name: r.lastSupplierName,
      materialCount: 0
    }
    f.materialCount += 1
    facetMap.set(r.lastSupplierId, f)
  }
  const suppliers = [...facetMap.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'hu')
  )

  let totalSoftQty = 0
  let valueSum = 0
  let valueOk = false
  for (const r of rows) {
    totalSoftQty += r.softQty
    if (r.estimatedValueHuf != null) {
      valueSum += r.estimatedValueHuf
      valueOk = true
    }
  }
  const summary: SoftKpiSummary = {
    totalSoftQty: Math.round(totalSoftQty * 1000) / 1000,
    estimatedValueHuf: valueOk ? Math.round(valueSum) : null
  }

  const q = (opts.q ?? '').trim().toLowerCase()
  if (q) {
    rows = rows.filter(
      (r) =>
        r.materialName.toLowerCase().includes(q) ||
        (r.lastSupplierName ?? '').toLowerCase().includes(q)
    )
  }
  if (opts.supplierId) {
    rows = rows.filter((r) => r.lastSupplierId === opts.supplierId)
  }

  rows.sort((a, b) => {
    if (b.softQty !== a.softQty) return b.softQty - a.softQty
    return a.materialName.localeCompare(b.materialName, 'hu')
  })

  const page = Math.max(1, opts.page)
  const total = rows.length
  const from = (page - 1) * SOFT_STOCK_PAGE_SIZE
  return {
    rows: rows.slice(from, from + SOFT_STOCK_PAGE_SIZE),
    total,
    summary,
    suppliers
  }
}

function yearRangeIso(year: number): { from: string; to: string } {
  return {
    from: `${year}-01-01T00:00:00.000Z`,
    to: `${year + 1}-01-01T00:00:00.000Z`
  }
}

export async function getSoftMaterialYearSummary(
  supabase: SupabaseClient,
  tenantId: string,
  sheetMaterialId: string,
  year: number
): Promise<SoftMaterialYearSummary> {
  const { from, to } = yearRangeIso(year)
  const emptyMonths: SoftMonthBucket[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    inQty: 0,
    outQty: 0,
    invoiceCount: 0
  }))

  const [{ data: moves, error }, bal, mat] = await Promise.all([
    supabase
      .from('soft_sheet_movements')
      .select(
        'direction, qty_sheets, created_at, invoice_number, invoice_date'
      )
      .eq('tenant_id', tenantId)
      .eq('sheet_material_id', sheetMaterialId)
      .gte('created_at', from)
      .lt('created_at', to),
    getSoftBalanceForMaterial(supabase, tenantId, sheetMaterialId),
    supabase
      .from('sheet_materials')
      .select('length_mm, width_mm, purchase_price_net')
      .eq('tenant_id', tenantId)
      .eq('id', sheetMaterialId)
      .maybeSingle()
  ])

  if (error) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      return {
        year,
        softQty: 0,
        estimatedValueHuf: null,
        inQty: 0,
        outQty: 0,
        invoiceCount: 0,
        months: emptyMonths
      }
    }
    throw new Error(error.message)
  }

  let inQty = 0
  let outQty = 0
  const invoices = new Set<string>()
  const monthInvoices = Array.from({ length: 12 }, () => new Set<string>())

  for (const m of moves ?? []) {
    const qty = Math.abs(Number(m.qty_sheets) || 0)
    const created = m.created_at as string
    const monthIdx =
      Number(
        new Intl.DateTimeFormat('en-US', {
          timeZone: 'Europe/Budapest',
          month: 'numeric'
        }).format(new Date(created))
      ) - 1
    if (m.direction === 'out') {
      outQty += qty
      emptyMonths[monthIdx]!.outQty += qty
    } else {
      inQty += qty
      emptyMonths[monthIdx]!.inQty += qty
    }
    const inv = (m.invoice_number as string | null) ?? null
    if (inv) {
      invoices.add(inv)
      monthInvoices[monthIdx]!.add(inv)
    }
  }

  for (let i = 0; i < 12; i++) {
    emptyMonths[i]!.inQty = Math.round(emptyMonths[i]!.inQty * 1000) / 1000
    emptyMonths[i]!.outQty = Math.round(emptyMonths[i]!.outQty * 1000) / 1000
    emptyMonths[i]!.invoiceCount = monthInvoices[i]!.size
  }

  const lengthMm = Number(mat.data?.length_mm) || 0
  const widthMm = Number(mat.data?.width_mm) || 0
  const purchase =
    mat.data?.purchase_price_net == null
      ? null
      : Number(mat.data.purchase_price_net)

  return {
    year,
    softQty: bal.softQty,
    estimatedValueHuf: estimatedValue(
      bal.softQty,
      purchase,
      lengthMm,
      widthMm
    ),
    inQty: Math.round(inQty * 1000) / 1000,
    outQty: Math.round(outQty * 1000) / 1000,
    invoiceCount: invoices.size,
    months: emptyMonths
  }
}

type SoftMovementRaw = {
  id: string
  created_at: string
  direction: string
  qty_sheets: number | string
  source_type: string
  supplier_id: string | null
  invoice_number: string | null
  invoice_date: string | null
  quote_id: string | null
  note: string | null
}

async function enrichSoftMovementRows(
  supabase: SupabaseClient,
  tenantId: string,
  data: SoftMovementRaw[]
): Promise<SoftMovementRow[]> {
  const supIds = [
    ...new Set(
      data
        .map((r) => r.supplier_id)
        .filter((x): x is string => Boolean(x))
    )
  ]
  const names = new Map<string, string>()
  if (supIds.length) {
    const { data: sups } = await supabase
      .from('suppliers')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .in('id', supIds)
    for (const s of sups ?? []) names.set(s.id as string, String(s.name))
  }

  const quoteIds = [
    ...new Set(
      data.map((r) => r.quote_id).filter((x): x is string => Boolean(x))
    )
  ]
  const orderByQuote = new Map<string, string>()
  if (quoteIds.length) {
    const { data: quotes } = await supabase
      .from('quotes')
      .select('id, order_number')
      .eq('tenant_id', tenantId)
      .in('id', quoteIds)
    for (const q of quotes ?? []) {
      const on = (q.order_number as string | null)?.trim()
      if (on) orderByQuote.set(q.id as string, on)
    }
  }

  return data.map((r) => {
    const quoteId = r.quote_id
    return {
      id: r.id,
      createdAt: r.created_at,
      direction: r.direction as SoftMovementRow['direction'],
      qtySheets: Number(r.qty_sheets),
      sourceType: r.source_type as SoftMovementRow['sourceType'],
      supplierId: r.supplier_id,
      supplierName: r.supplier_id
        ? (names.get(r.supplier_id) ?? null)
        : null,
      invoiceNumber: r.invoice_number,
      invoiceDate: r.invoice_date,
      quoteId,
      orderNumber: quoteId ? (orderByQuote.get(quoteId) ?? null) : null,
      note: r.note
    }
  })
}

/** Flat kronológia: év + opcionális irány, újabb elöl, 25/lap. */
export async function listSoftMovementsForMaterial(
  supabase: SupabaseClient,
  tenantId: string,
  sheetMaterialId: string,
  opts: {
    year: number
    page: number
    direction?: 'in' | 'out' | 'all'
  }
): Promise<{ rows: SoftMovementRow[]; total: number }> {
  const year = opts.year
  const page = Math.max(1, opts.page)
  const direction = opts.direction ?? 'all'
  const { from, to } = yearRangeIso(year)

  let countQ = supabase
    .from('soft_sheet_movements')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('sheet_material_id', sheetMaterialId)
    .gte('created_at', from)
    .lt('created_at', to)
  if (direction === 'in' || direction === 'out') {
    countQ = countQ.eq('direction', direction)
  }
  const { count, error: countErr } = await countQ
  if (countErr) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(countErr.message)) {
      return { rows: [], total: 0 }
    }
    throw new Error(countErr.message)
  }

  const fromIdx = (page - 1) * SOFT_MOVEMENT_PAGE_SIZE
  let dataQ = supabase
    .from('soft_sheet_movements')
    .select(
      'id, created_at, direction, qty_sheets, source_type, supplier_id, invoice_number, invoice_date, quote_id, note'
    )
    .eq('tenant_id', tenantId)
    .eq('sheet_material_id', sheetMaterialId)
    .gte('created_at', from)
    .lt('created_at', to)
    .order('created_at', { ascending: false })
    .range(fromIdx, fromIdx + SOFT_MOVEMENT_PAGE_SIZE - 1)
  if (direction === 'in' || direction === 'out') {
    dataQ = dataQ.eq('direction', direction)
  }
  const { data, error } = await dataQ
  if (error) throw new Error(error.message)

  return {
    total: count ?? 0,
    rows: await enrichSoftMovementRows(
      supabase,
      tenantId,
      (data ?? []) as SoftMovementRaw[]
    )
  }
}

export async function listSoftMovementsForMonth(
  supabase: SupabaseClient,
  tenantId: string,
  sheetMaterialId: string,
  opts: { year: number; month: number; page: number }
): Promise<{ rows: SoftMovementRow[]; total: number }> {
  const year = opts.year
  const month = Math.min(12, Math.max(1, opts.month))
  const page = Math.max(1, opts.page)
  const from = new Date(Date.UTC(year, month - 1, 1)).toISOString()
  const to = new Date(Date.UTC(year, month, 1)).toISOString()

  const { count, error: countErr } = await supabase
    .from('soft_sheet_movements')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('sheet_material_id', sheetMaterialId)
    .gte('created_at', from)
    .lt('created_at', to)
  if (countErr) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(countErr.message)) {
      return { rows: [], total: 0 }
    }
    throw new Error(countErr.message)
  }

  const fromIdx = (page - 1) * SOFT_MOVEMENT_PAGE_SIZE
  const { data, error } = await supabase
    .from('soft_sheet_movements')
    .select(
      'id, created_at, direction, qty_sheets, source_type, supplier_id, invoice_number, invoice_date, quote_id, note'
    )
    .eq('tenant_id', tenantId)
    .eq('sheet_material_id', sheetMaterialId)
    .gte('created_at', from)
    .lt('created_at', to)
    .order('created_at', { ascending: false })
    .range(fromIdx, fromIdx + SOFT_MOVEMENT_PAGE_SIZE - 1)
  if (error) throw new Error(error.message)

  return {
    total: count ?? 0,
    rows: await enrichSoftMovementRows(
      supabase,
      tenantId,
      (data ?? []) as SoftMovementRaw[]
    )
  }
}

/**
 * Soft ledger oldal — kronológia, tenant vagy egy anyag, Be/Ki szűrő, keresés.
 * Nem nyúl sheet_stock_movements-hez.
 */
export async function listSoftMovementsLedger(
  supabase: SupabaseClient,
  tenantId: string,
  opts: {
    page: number
    q?: string
    sheetMaterialId?: string | null
    direction?: 'in' | 'out' | 'all'
  }
): Promise<{
  rows: SoftLedgerRow[]
  total: number
  summary: SoftLedgerSummary
}> {
  const page = Math.max(1, opts.page)
  const direction = opts.direction ?? 'all'
  const q = (opts.q ?? '').trim()
  const materialId = (opts.sheetMaterialId ?? '').trim() || null

  const emptySummary: SoftLedgerSummary = {
    softQty: 0,
    inQty: 0,
    outQty: 0,
    estimatedValueHuf: null
  }

  let nameMatchIds: string[] = []
  if (q && !materialId) {
    const { data: mats } = await supabase
      .from('sheet_materials')
      .select('id')
      .eq('tenant_id', tenantId)
      .ilike('name', `%${q}%`)
      .limit(50)
    nameMatchIds = (mats ?? []).map((m) => m.id as string)
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function withLedgerFilters(query: any) {
    let qy = query.eq('tenant_id', tenantId)
    if (direction === 'in' || direction === 'out') {
      qy = qy.eq('direction', direction)
    }
    if (materialId) {
      qy = qy.eq('sheet_material_id', materialId)
      if (q) {
        qy = qy.or(`invoice_number.ilike.%${q}%,note.ilike.%${q}%`)
      }
    } else if (q && nameMatchIds.length) {
      qy = qy.or(
        `invoice_number.ilike.%${q}%,note.ilike.%${q}%,sheet_material_id.in.(${nameMatchIds.join(',')})`
      )
    } else if (q) {
      qy = qy.or(`invoice_number.ilike.%${q}%,note.ilike.%${q}%`)
    }
    return qy
  }

  const { count, error: countErr } = await withLedgerFilters(
    supabase.from('soft_sheet_movements').select('id', { count: 'exact', head: true })
  )
  if (countErr) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(countErr.message)) {
      return { rows: [], total: 0, summary: emptySummary }
    }
    throw new Error(countErr.message)
  }

  const { data: aggs, error: aggErr } = await withLedgerFilters(
    supabase.from('soft_sheet_movements').select('direction, qty_sheets')
  )
  if (aggErr) throw new Error(aggErr.message)

  let inQty = 0
  let outQty = 0
  for (const a of aggs ?? []) {
    const qty = Math.abs(Number(a.qty_sheets) || 0)
    if (a.direction === 'out') outQty += qty
    else inQty += qty
  }

  let softQty = 0
  let estimatedValueHuf: number | null = null
  if (materialId) {
    softQty = (await getSoftBalanceForMaterial(supabase, tenantId, materialId))
      .softQty
    const { data: mat } = await supabase
      .from('sheet_materials')
      .select('length_mm, width_mm, purchase_price_net')
      .eq('tenant_id', tenantId)
      .eq('id', materialId)
      .maybeSingle()
    if (mat) {
      const purchase =
        mat.purchase_price_net == null ? null : Number(mat.purchase_price_net)
      const area = sheetAreaM2(
        Number(mat.length_mm) || 0,
        Number(mat.width_mm) || 0
      )
      if (softQty > 0 && purchase != null && purchase > 0 && area != null) {
        estimatedValueHuf = Math.round(softQty * purchase * area)
      }
    }
  } else {
    const bal = await listSoftBalances(supabase, tenantId, { page: 1 })
    softQty = bal.summary.totalSoftQty
    estimatedValueHuf = bal.summary.estimatedValueHuf
  }

  const fromIdx = (page - 1) * SOFT_MOVEMENT_PAGE_SIZE
  const { data, error } = await withLedgerFilters(
    supabase
      .from('soft_sheet_movements')
      .select(
        'id, created_at, direction, qty_sheets, source_type, supplier_id, invoice_number, invoice_date, quote_id, note, sheet_material_id'
      )
  )
    .order('created_at', { ascending: false })
    .range(fromIdx, fromIdx + SOFT_MOVEMENT_PAGE_SIZE - 1)
  if (error) throw new Error(error.message)

  const raw = (data ?? []) as Array<
    SoftMovementRaw & { sheet_material_id: string }
  >
  const base = await enrichSoftMovementRows(supabase, tenantId, raw)
  const matIds = [...new Set(raw.map((r) => r.sheet_material_id))]
  const matNames = new Map<string, string>()
  if (matIds.length) {
    const { data: mats } = await supabase
      .from('sheet_materials')
      .select('id, name')
      .eq('tenant_id', tenantId)
      .in('id', matIds)
    for (const m of mats ?? []) matNames.set(m.id as string, String(m.name))
  }

  const rows: SoftLedgerRow[] = base.map((r, i) => {
    const sid = raw[i]!.sheet_material_id
    return {
      ...r,
      sheetMaterialId: sid,
      materialName: matNames.get(sid) ?? 'Ismeretlen anyag'
    }
  })

  return {
    rows,
    total: count ?? 0,
    summary: {
      softQty: Math.round(softQty * 1000) / 1000,
      inQty: Math.round(inQty * 1000) / 1000,
      outQty: Math.round(outQty * 1000) / 1000,
      estimatedValueHuf
    }
  }
}

export async function getSoftBalanceForMaterial(
  supabase: SupabaseClient,
  tenantId: string,
  sheetMaterialId: string
): Promise<{ softQty: number }> {
  const { data, error } = await supabase
    .from('soft_sheet_movements')
    .select('direction, qty_sheets')
    .eq('tenant_id', tenantId)
    .eq('sheet_material_id', sheetMaterialId)
  if (error) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      return { softQty: 0 }
    }
    throw new Error(error.message)
  }
  let soft = 0
  for (const m of data ?? []) {
    soft += signedQty(String(m.direction), Number(m.qty_sheets))
  }
  return { softQty: Math.round(soft * 1000) / 1000 }
}

export async function countSoftBalanceMaterials(
  supabase: SupabaseClient,
  tenantId: string
): Promise<number> {
  const { data, error } = await supabase
    .from('soft_sheet_movements')
    .select('sheet_material_id')
    .eq('tenant_id', tenantId)
  if (error) {
    if (/soft_sheet_movements|schema cache|does not exist/i.test(error.message)) {
      return 0
    }
    return 0
  }
  return new Set((data ?? []).map((r) => r.sheet_material_id as string)).size
}
