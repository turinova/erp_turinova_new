import type { SupabaseClient } from '@supabase/supabase-js'

import { formatMaterialDims, formatParsedDims } from '@/lib/ar-figyelo/dims-parse'
import { lineGroupKey } from '@/lib/ar-figyelo/engine'
import {
  listArProfiles,
  resolveArProfile,
  type ArProfileKey
} from '@/lib/ar-figyelo/profiles'
import {
  loadArFigyeloSettings,
  type ArFigyeloSettings
} from '@/lib/ar-figyelo/settings'
import type {
  AiMatchCandidate,
  AiMatchSource,
  MaterialKind,
  ParsedDims,
  PriceUnit,
  ProposalStatus
} from '@/lib/ar-figyelo/types'

export type ArFigyeloTab = 'todo' | 'log' | 'skipped'
/** Teendők típusa: árváltozás vagy ismeretlen tétel. */
export type ArFigyeloTodoType = 'price' | 'unknown'
export type ArFigyeloDirection = 'all' | 'up' | 'down'
/** Anyagfajta szűrő (URL `kind`). */
export type ArFigyeloKindFilter = MaterialKind | 'all'

export function parseArFigyeloKind(raw: string | null | undefined): ArFigyeloKindFilter {
  if (raw === 'sheet' || raw === 'linear' || raw === 'accessory') return raw
  return 'all'
}

export function parseArFigyeloTab(raw: string | null | undefined): ArFigyeloTab {
  return raw === 'log' || raw === 'skipped' ? raw : 'todo'
}

/** Árváltozás lista rendezése (URL `sort`). */
export type ArFigyeloSort = 'delta_desc' | 'delta_asc' | 'date_desc'

export function parseArFigyeloSort(raw: string | null | undefined): ArFigyeloSort {
  return raw === 'delta_asc' || raw === 'date_desc' ? raw : 'delta_desc'
}

export function parseArFigyeloDirection(raw: string | null | undefined): ArFigyeloDirection {
  return raw === 'up' || raw === 'down' ? raw : 'all'
}

export type ArFigyeloProposalRow = {
  id: string
  status: ProposalStatus
  materialKind: MaterialKind | null
  materialId: string | null
  materialName: string | null
  supplierId: string | null
  supplierName: string | null
  invoiceNumber: string
  invoiceIssueDate: string | null
  lineDescription: string | null
  oldPriceNet: number | null
  proposedPriceNet: number | null
  priceUnit: PriceUnit
  deltaPct: number | null
  skipReason: string | null
  invoiceLineId: string | null
  groupKey: string | null
  /** Ismeretlen csoport: hány sor tartozik ide */
  occurrenceCount: number
  /** Ismeretlen csoport: összes javaslat id (párosít / kihagy) */
  proposalIds: string[]
  aiSource?: AiMatchSource | null
  aiConfidence?: number | null
  aiReason?: string | null
  aiSuggestedKind?: 'sheet' | 'linear' | 'accessory' | null
  aiSuggestedMaterialId?: string | null
  aiSuggestedMaterialName?: string | null
  aiCandidates?: AiMatchCandidate[] | null
  aiInvoiceDimsLabel?: string | null
  aiMaterialDimsLabel?: string | null
  aiDimsMatch?: boolean | null
  /** Árváltozás: a törzs mostani értékei (élő, nem a javaslatkori pillanatkép). */
  currentPurchaseNet?: number | null
  currentSellNet?: number | null
  marginFactor?: number | null
  /** Árváltozás: a számlasor nyers adatai. */
  invoiceQty?: number | null
  invoiceUom?: string | null
  invoiceUnitPrice?: number | null
  invoiceLineNet?: number | null
  /** Árváltozás: korábbi árak ugyanerre az anyagra (legújabb elöl, max 3). */
  priceHistory?: ArFigyeloPricePoint[]
}

export type ArFigyeloPricePoint = {
  date: string | null
  supplierName: string | null
  price: number
  status: 'accepted' | 'dismissed' | 'pending' | 'other'
}

export type ArFigyeloHistoryRow = {
  id: string
  createdAt: string
  materialKind: MaterialKind
  materialId: string
  materialName: string | null
  supplierName: string | null
  invoiceNumber: string | null
  invoiceIssueDate: string | null
  oldPriceNet: number | null
  newPriceNet: number
  priceUnit: PriceUnit
  auto: boolean
  recalcSell: boolean
  revertedAt: string | null
}

export type ArFigyeloCounts = {
  price: number
  priceUp: number
  priceDown: number
  unknown: number
}

export type ArFigyeloRunInfo = {
  source: 'cron' | 'manual' | 'backfill'
  startedAt: string
  finishedAt: string | null
  ok: boolean | null
  error: string | null
  invoices: number
  autoApplied: number
  newPending: number
  newUnknown: number
}

export type ArFigyeloStatus = {
  lastRun: ArFigyeloRunInfo | null
  watchedSuppliers: number
  settings: ArFigyeloSettings
}

const PAGE_SIZE = 25

async function materialNames(
  supabase: SupabaseClient,
  tenantId: string,
  rows: Array<{ material_kind: string | null; material_id: string | null }>
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const ids = (kind: string) => [
    ...new Set(
      rows
        .filter((r) => r.material_kind === kind && r.material_id)
        .map((r) => r.material_id!)
    )
  ]
  const sheets = ids('sheet')
  const linears = ids('linear')
  const accessories = ids('accessory')
  const [s, l, a] = await Promise.all([
    sheets.length
      ? supabase.from('sheet_materials').select('id, name').eq('tenant_id', tenantId).in('id', sheets)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    linears.length
      ? supabase.from('linear_materials').select('id, name').eq('tenant_id', tenantId).in('id', linears)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> }),
    accessories.length
      ? supabase.from('accessories').select('id, name').eq('tenant_id', tenantId).in('id', accessories)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }> })
  ])
  for (const r of s.data ?? []) out.set(`sheet:${r.id}`, String(r.name))
  for (const r of l.data ?? []) out.set(`linear:${r.id}`, String(r.name))
  for (const r of a.data ?? []) out.set(`accessory:${r.id}`, String(r.name))
  return out
}

async function loadSupplierNames(
  supabase: SupabaseClient,
  tenantId: string,
  supplierIds: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  if (!supplierIds.length) return out
  const { data } = await supabase
    .from('suppliers')
    .select('id, name')
    .eq('tenant_id', tenantId)
    .in('id', supplierIds)
  for (const s of data ?? []) out.set(s.id as string, String(s.name))
  return out
}

/** Sidebar badge: döntésre váró árváltozások. */
export async function countArFigyeloBadge(
  supabase: SupabaseClient,
  tenantId: string
): Promise<number> {
  const { count, error } = await supabase
    .from('material_price_proposals')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
  if (error) return 0
  return count ?? 0
}

async function countPending(
  supabase: SupabaseClient,
  tenantId: string,
  dir: ArFigyeloDirection
): Promise<number> {
  let q = supabase
    .from('material_price_proposals')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
  if (dir === 'up') q = q.gt('delta_pct', 0)
  if (dir === 'down') q = q.lt('delta_pct', 0)
  const { count, error } = await q
  if (error) return 0
  return count ?? 0
}

async function countUnknownGroups(
  supabase: SupabaseClient,
  tenantId: string
): Promise<number> {
  const { data, error } = await supabase
    .from('material_price_proposals')
    .select('supplier_id, group_key, line_description')
    .eq('tenant_id', tenantId)
    .eq('status', 'needs_match')
    .limit(3000)
  if (error) return 0
  const keys = new Set<string>()
  for (const r of data ?? []) {
    const gk =
      (r.group_key as string | null) ||
      lineGroupKey({ description: r.line_description as string | null })
    keys.add(`${r.supplier_id ?? ''}::${gk}`)
  }
  return keys.size
}

export async function loadArFigyeloCounts(
  supabase: SupabaseClient,
  tenantId: string
): Promise<ArFigyeloCounts> {
  const [price, priceUp, priceDown, unknown] = await Promise.all([
    countPending(supabase, tenantId, 'all'),
    countPending(supabase, tenantId, 'up'),
    countPending(supabase, tenantId, 'down'),
    countUnknownGroups(supabase, tenantId)
  ])
  return { price, priceUp, priceDown, unknown }
}

export async function loadArFigyeloStatus(
  supabase: SupabaseClient,
  tenantId: string
): Promise<ArFigyeloStatus> {
  const [runRes, watchedRes, settings] = await Promise.all([
    supabase
      .from('ar_figyelo_runs')
      .select(
        'source, started_at, finished_at, ok, error, invoices, auto_applied, new_pending, new_unknown'
      )
      .eq('tenant_id', tenantId)
      .in('source', ['cron', 'manual'])
      .order('started_at', { ascending: false })
      .limit(1),
    supabase
      .from('suppliers')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', tenantId)
      .eq('price_watch', true)
      .is('deleted_at', null),
    loadArFigyeloSettings(supabase, tenantId)
  ])
  const r = runRes.data?.[0]
  return {
    lastRun: r
      ? {
          source: r.source as ArFigyeloRunInfo['source'],
          startedAt: r.started_at as string,
          finishedAt: (r.finished_at as string | null) ?? null,
          ok: r.ok == null ? null : Boolean(r.ok),
          error: (r.error as string | null) ?? null,
          invoices: Number(r.invoices ?? 0),
          autoApplied: Number(r.auto_applied ?? 0),
          newPending: Number(r.new_pending ?? 0),
          newUnknown: Number(r.new_unknown ?? 0)
        }
      : null,
    watchedSuppliers: watchedRes.count ?? 0,
    settings
  }
}

export async function listWatchedSupplierOptions(
  supabase: SupabaseClient,
  tenantId: string
): Promise<Array<{ id: string; name: string }>> {
  const { data } = await supabase
    .from('suppliers')
    .select('id, name')
    .eq('tenant_id', tenantId)
    .eq('price_watch', true)
    .is('deleted_at', null)
    .order('name')
  return (data ?? []).map((s) => ({ id: s.id as string, name: String(s.name) }))
}

type RawProp = {
  id: string
  status: string
  material_kind: string | null
  material_id: string | null
  supplier_id: string | null
  invoice_number: string
  invoice_issue_date: string | null
  line_description: string | null
  old_price_net: number | null
  proposed_price_net: number | null
  price_unit: string | null
  delta_pct: number | null
  skip_reason: string | null
  invoice_line_id: string | null
  group_key: string | null
  created_at?: string
  ai_match_status?: string | null
  ai_source?: string | null
  ai_suggested_kind?: string | null
  ai_suggested_material_id?: string | null
  ai_confidence?: number | null
  ai_reason?: string | null
  ai_candidates?: unknown
  ai_parsed_dims?: unknown
}

const BASE_COLS =
  'id, status, material_kind, material_id, supplier_id, invoice_number, invoice_issue_date, line_description, old_price_net, proposed_price_net, price_unit, delta_pct, skip_reason, invoice_line_id, group_key, created_at'
const AI_COLS =
  'ai_match_status, ai_source, ai_suggested_kind, ai_suggested_material_id, ai_confidence, ai_reason, ai_candidates, ai_parsed_dims'

function toRow(
  r: RawProp,
  names: Map<string, string>,
  supplierNames: Map<string, string>,
  extra?: Partial<ArFigyeloProposalRow>
): ArFigyeloProposalRow {
  const kind = (r.material_kind as MaterialKind | null) ?? null
  const mid = r.material_id ?? null
  return {
    id: r.id,
    status: r.status as ProposalStatus,
    materialKind: kind,
    materialId: mid,
    materialName: kind && mid ? names.get(`${kind}:${mid}`) ?? null : null,
    supplierId: r.supplier_id,
    supplierName: r.supplier_id ? supplierNames.get(r.supplier_id) ?? null : null,
    invoiceNumber: String(r.invoice_number),
    invoiceIssueDate: r.invoice_issue_date,
    lineDescription: r.line_description,
    oldPriceNet: r.old_price_net == null ? null : Number(r.old_price_net),
    proposedPriceNet: r.proposed_price_net == null ? null : Number(r.proposed_price_net),
    priceUnit: (r.price_unit as PriceUnit) || 'unknown',
    deltaPct: r.delta_pct == null ? null : Number(r.delta_pct),
    skipReason: r.skip_reason,
    invoiceLineId: r.invoice_line_id,
    groupKey: r.group_key,
    occurrenceCount: 1,
    proposalIds: [r.id],
    ...extra
  }
}

function searchOr(q: string): string {
  const term = `%${q.replace(/[,()]/g, ' ').trim()}%`
  return `invoice_number.ilike.${term},line_description.ilike.${term}`
}

export type ArFigyeloListOpts = {
  page: number
  q?: string
  supplierId?: string
  kind: ArFigyeloKindFilter
}

type MaterialPriceInfo = {
  purchase: number | null
  sell: number | null
  margin: number | null
}

async function loadMaterialPriceInfo(
  supabase: SupabaseClient,
  tenantId: string,
  rows: Array<{ material_kind: string | null; material_id: string | null }>
): Promise<Map<string, MaterialPriceInfo>> {
  const out = new Map<string, MaterialPriceInfo>()
  const tables = [
    ['sheet', 'sheet_materials'],
    ['linear', 'linear_materials'],
    ['accessory', 'accessories']
  ] as const
  await Promise.all(
    tables.map(async ([kind, table]) => {
      const ids = [
        ...new Set(
          rows
            .filter((r) => r.material_kind === kind && r.material_id)
            .map((r) => r.material_id!)
        )
      ]
      if (!ids.length) return
      const { data } = await supabase
        .from(table)
        .select('id, purchase_price_net, price_net, margin_factor')
        .eq('tenant_id', tenantId)
        .in('id', ids)
      for (const r of data ?? []) {
        out.set(`${kind}:${r.id}`, {
          purchase: r.purchase_price_net == null ? null : Number(r.purchase_price_net),
          sell: r.price_net == null ? null : Number(r.price_net),
          margin: r.margin_factor == null ? null : Number(r.margin_factor)
        })
      }
    })
  )
  return out
}

async function loadInvoiceLineInfo(
  supabase: SupabaseClient,
  tenantId: string,
  lineIds: string[]
): Promise<
  Map<string, { qty: number | null; uom: string | null; unitPrice: number | null; lineNet: number | null }>
> {
  const out = new Map<
    string,
    { qty: number | null; uom: string | null; unitPrice: number | null; lineNet: number | null }
  >()
  if (!lineIds.length) return out
  const { data } = await supabase
    .from('nav_inbound_invoice_lines')
    .select('id, quantity, unit_of_measure, unit_price_net, line_net_huf')
    .eq('tenant_id', tenantId)
    .in('id', lineIds)
  for (const r of data ?? []) {
    out.set(r.id as string, {
      qty: r.quantity == null ? null : Number(r.quantity),
      uom: (r.unit_of_measure as string | null) ?? null,
      unitPrice: r.unit_price_net == null ? null : Number(r.unit_price_net),
      lineNet: r.line_net_huf == null ? null : Number(r.line_net_huf)
    })
  }
  return out
}

/** Korábbi árak anyagonként (1 lekérdezés a teljes oldalra). */
async function loadPriceHistory(
  supabase: SupabaseClient,
  tenantId: string,
  raw: RawProp[],
  supplierNames: Map<string, string>
): Promise<Map<string, ArFigyeloPricePoint[]>> {
  const out = new Map<string, ArFigyeloPricePoint[]>()
  const ids = [...new Set(raw.map((r) => r.material_id).filter(Boolean) as string[])]
  if (!ids.length) return out
  const exclude = new Set(raw.map((r) => r.id))
  const { data } = await supabase
    .from('material_price_proposals')
    .select('id, material_kind, material_id, supplier_id, invoice_issue_date, proposed_price_net, status')
    .eq('tenant_id', tenantId)
    .in('material_id', ids)
    .in('status', ['accepted', 'dismissed', 'pending'])
    .not('proposed_price_net', 'is', null)
    .order('invoice_issue_date', { ascending: false, nullsFirst: false })
    .limit(ids.length * 8)
  for (const r of data ?? []) {
    if (exclude.has(r.id as string)) continue
    const key = `${r.material_kind}:${r.material_id}`
    const list = out.get(key) ?? []
    if (list.length >= 3) continue
    const st = r.status as string
    list.push({
      date: (r.invoice_issue_date as string | null) ?? null,
      supplierName: r.supplier_id ? supplierNames.get(r.supplier_id as string) ?? null : null,
      price: Number(r.proposed_price_net),
      status: st === 'accepted' || st === 'dismissed' || st === 'pending' ? st : 'other'
    })
    out.set(key, list)
  }
  return out
}

/** Teendők → Árváltozás (táblázat: élő törzsár + számlasor + előzmény). */
export async function listPriceChanges(
  supabase: SupabaseClient,
  tenantId: string,
  opts: ArFigyeloListOpts & { direction: ArFigyeloDirection; sort: ArFigyeloSort }
): Promise<{ rows: ArFigyeloProposalRow[]; total: number }> {
  const from = (opts.page - 1) * PAGE_SIZE
  let q = supabase
    .from('material_price_proposals')
    .select(BASE_COLS, { count: 'exact' })
    .eq('tenant_id', tenantId)
    .eq('status', 'pending')
  if (opts.sort === 'date_desc') {
    q = q.order('invoice_issue_date', { ascending: false, nullsFirst: false })
  } else {
    q = q.order('delta_pct', { ascending: opts.sort === 'delta_asc', nullsFirst: false })
  }
  q = q.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1)
  if (opts.direction === 'up') q = q.gt('delta_pct', 0)
  if (opts.direction === 'down') q = q.lt('delta_pct', 0)
  if (opts.kind !== 'all') q = q.eq('material_kind', opts.kind)
  if (opts.supplierId) q = q.eq('supplier_id', opts.supplierId)
  if (opts.q?.trim()) q = q.or(searchOr(opts.q))

  const { data, error, count } = await q
  if (error) throw new Error(error.message)
  const raw = (data ?? []) as RawProp[]
  const supplierNames = await loadSupplierNames(supabase, tenantId, [
    ...new Set(raw.map((r) => r.supplier_id).filter(Boolean) as string[])
  ])
  const [names, prices, lines, history] = await Promise.all([
    materialNames(supabase, tenantId, raw),
    loadMaterialPriceInfo(supabase, tenantId, raw),
    loadInvoiceLineInfo(
      supabase,
      tenantId,
      raw.map((r) => r.invoice_line_id).filter(Boolean) as string[]
    ),
    loadPriceHistory(supabase, tenantId, raw, supplierNames)
  ])
  return {
    rows: raw.map((r) => {
      const key = `${r.material_kind}:${r.material_id}`
      const p = prices.get(key)
      const l = r.invoice_line_id ? lines.get(r.invoice_line_id) : undefined
      return toRow(r, names, supplierNames, {
        currentPurchaseNet: p ? p.purchase : null,
        currentSellNet: p?.sell ?? null,
        marginFactor: p?.margin ?? null,
        invoiceQty: l?.qty ?? null,
        invoiceUom: l?.uom ?? null,
        invoiceUnitPrice: l?.unitPrice ?? null,
        invoiceLineNet: l?.lineNet ?? null,
        priceHistory: history.get(key) ?? []
      })
    }),
    total: count ?? 0
  }
}

function nearDim(a: number | null | undefined, b: number | null | undefined, tol: number) {
  if (a == null || b == null) return true
  return Math.abs(a - b) <= tol
}

async function loadMaterialDims(
  supabase: SupabaseClient,
  tenantId: string,
  items: Array<{ kind: 'sheet' | 'linear'; id: string }>
): Promise<
  Map<string, { label: string; lengthMm: number | null; widthMm: number | null; thicknessMm: number | null }>
> {
  const out = new Map<
    string,
    { label: string; lengthMm: number | null; widthMm: number | null; thicknessMm: number | null }
  >()
  for (const kind of ['sheet', 'linear'] as const) {
    const ids = [...new Set(items.filter((i) => i.kind === kind).map((i) => i.id))]
    if (!ids.length) continue
    const { data } = await supabase
      .from(kind === 'sheet' ? 'sheet_materials' : 'linear_materials')
      .select('id, length_mm, width_mm, thickness_mm')
      .eq('tenant_id', tenantId)
      .in('id', ids)
    for (const r of data ?? []) {
      const dims = {
        lengthMm: r.length_mm == null ? null : Number(r.length_mm),
        widthMm: r.width_mm == null ? null : Number(r.width_mm),
        thicknessMm: r.thickness_mm == null ? null : Number(r.thickness_mm)
      }
      out.set(`${kind}:${r.id}`, { ...dims, label: formatMaterialDims(dims) })
    }
  }
  return out
}

/**
 * Teendők → Ismeretlen tétel. Csoportosítva (beszállító + tétel), a tippel
 * rendelkezők elöl (biztosság szerint), utána a legfrissebbek.
 */
export async function listUnknownItems(
  supabase: SupabaseClient,
  tenantId: string,
  opts: ArFigyeloListOpts
): Promise<{ rows: ArFigyeloProposalRow[]; total: number }> {
  let q = supabase
    .from('material_price_proposals')
    .select(`${BASE_COLS}, ${AI_COLS}`)
    .eq('tenant_id', tenantId)
    .eq('status', 'needs_match')
    .order('invoice_issue_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(3000)
  if (opts.supplierId) q = q.eq('supplier_id', opts.supplierId)
  if (opts.q?.trim()) q = q.or(searchOr(opts.q))

  const { data, error } = await q
  if (error) throw new Error(error.message)

  // Fajta: a tipp fajtája, ha van tipp; különben a feldolgozás becslése.
  const raw = ((data ?? []) as RawProp[]).filter((r) => {
    if (opts.kind === 'all') return true
    const k =
      r.ai_match_status === 'suggested' && r.ai_suggested_kind
        ? r.ai_suggested_kind
        : r.material_kind
    return k === opts.kind
  })
  const buckets = new Map<string, RawProp[]>()
  for (const r of raw) {
    const gk = r.group_key || lineGroupKey({ description: r.line_description })
    const key = `${r.supplier_id ?? ''}::${gk}`
    const b = buckets.get(key)
    if (b) b.push(r)
    else buckets.set(key, [r])
  }

  const tipOf = (rows: RawProp[]) =>
    rows.find((r) => r.ai_match_status === 'suggested' && r.ai_suggested_material_id)
  const groups = [...buckets.values()].sort((a, b) => {
    const ta = tipOf(a)
    const tb = tipOf(b)
    if (ta && !tb) return -1
    if (tb && !ta) return 1
    if (ta && tb) {
      const d = Number(tb.ai_confidence ?? 0) - Number(ta.ai_confidence ?? 0)
      if (d !== 0) return d
    }
    return (b[0]?.invoice_issue_date ?? '').localeCompare(a[0]?.invoice_issue_date ?? '')
  })

  const total = groups.length
  const slice = groups.slice((opts.page - 1) * PAGE_SIZE, opts.page * PAGE_SIZE)
  const reps = slice.map((g) => ({ rep: g[0]!, tip: tipOf(g) ?? null, rows: g }))

  const tipRefs = reps
    .filter((r) => r.tip?.ai_suggested_kind && r.tip.ai_suggested_material_id)
    .map((r) => ({
      material_kind: r.tip!.ai_suggested_kind as string,
      material_id: r.tip!.ai_suggested_material_id as string
    }))
  const [names, supplierNames, dimMap] = await Promise.all([
    materialNames(supabase, tenantId, [
      ...reps.map((r) => ({ material_kind: r.rep.material_kind, material_id: r.rep.material_id })),
      ...tipRefs
    ]),
    loadSupplierNames(supabase, tenantId, [
      ...new Set(reps.map((r) => r.rep.supplier_id).filter(Boolean) as string[])
    ]),
    loadMaterialDims(
      supabase,
      tenantId,
      tipRefs
        .filter((r) => r.material_kind === 'sheet' || r.material_kind === 'linear')
        .map((r) => ({ kind: r.material_kind as 'sheet' | 'linear', id: r.material_id }))
    )
  ])

  const rows = reps.map(({ rep, tip, rows: g }) => {
    const gk = rep.group_key || lineGroupKey({ description: rep.line_description })
    const base: Partial<ArFigyeloProposalRow> = {
      groupKey: gk,
      occurrenceCount: g.length,
      proposalIds: g.map((r) => r.id)
    }
    if (!tip) return toRow(rep, names, supplierNames, base)

    const kind =
      tip.ai_suggested_kind === 'sheet' ||
      tip.ai_suggested_kind === 'linear' ||
      tip.ai_suggested_kind === 'accessory'
        ? (tip.ai_suggested_kind as 'sheet' | 'linear' | 'accessory')
        : null
    const mid = (tip.ai_suggested_material_id as string | null) ?? null
    const parsed = (tip.ai_parsed_dims ?? null) as Partial<ParsedDims> | null
    const matDims = kind && kind !== 'accessory' && mid ? dimMap.get(`${kind}:${mid}`) : undefined
    const dimsMatch =
      kind === 'accessory' || !matDims || !parsed
        ? null
        : nearDim(parsed.thicknessMm, matDims.thicknessMm, 1) &&
          nearDim(
            parsed.lengthMm != null && parsed.widthMm != null
              ? Math.max(parsed.lengthMm, parsed.widthMm)
              : parsed.lengthMm,
            matDims.lengthMm != null && matDims.widthMm != null
              ? Math.max(matDims.lengthMm, matDims.widthMm)
              : matDims.lengthMm,
            10
          ) &&
          nearDim(
            parsed.lengthMm != null && parsed.widthMm != null
              ? Math.min(parsed.lengthMm, parsed.widthMm)
              : parsed.widthMm,
            matDims.lengthMm != null && matDims.widthMm != null
              ? Math.min(matDims.lengthMm, matDims.widthMm)
              : matDims.widthMm,
            10
          )

    return toRow(rep, names, supplierNames, {
      ...base,
      aiSource: (tip.ai_source as AiMatchSource | null) ?? null,
      aiConfidence: tip.ai_confidence == null ? null : Number(tip.ai_confidence),
      aiReason: tip.ai_reason ?? null,
      aiSuggestedKind: kind,
      aiSuggestedMaterialId: mid,
      aiSuggestedMaterialName: kind && mid ? names.get(`${kind}:${mid}`) ?? null : null,
      aiCandidates: Array.isArray(tip.ai_candidates)
        ? (tip.ai_candidates as AiMatchCandidate[])
        : null,
      aiInvoiceDimsLabel: parsed
        ? formatParsedDims({
            thicknessMm: parsed.thicknessMm ?? null,
            lengthMm: parsed.lengthMm ?? null,
            widthMm: parsed.widthMm ?? null,
            tokens: [],
            kindHint: parsed.kindHint ?? null
          })
        : null,
      aiMaterialDimsLabel: matDims?.label ?? null,
      aiDimsMatch: dimsMatch
    })
  })

  return { rows, total }
}

/** Kihagyott: ezeket a beszerző visszahozhatja (a többi kihagyás technikai). */
export const RESTORABLE_SKIP_REASONS = [
  'noise_keyword',
  'deferred_category',
  'fragment_sheet',
  'user_ignored',
  'previously_dismissed',
  'older_invoice',
  'not_full_sheet',
  'inactive_material'
] as const

export async function listSkipped(
  supabase: SupabaseClient,
  tenantId: string,
  opts: ArFigyeloListOpts
): Promise<{ rows: ArFigyeloProposalRow[]; total: number }> {
  const from = (opts.page - 1) * PAGE_SIZE
  let q = supabase
    .from('material_price_proposals')
    .select(BASE_COLS, { count: 'exact' })
    .eq('tenant_id', tenantId)
    .eq('status', 'skipped_noise')
    .in('skip_reason', [...RESTORABLE_SKIP_REASONS])
    .order('invoice_issue_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (opts.kind !== 'all') q = q.eq('material_kind', opts.kind)
  if (opts.supplierId) q = q.eq('supplier_id', opts.supplierId)
  if (opts.q?.trim()) q = q.or(searchOr(opts.q))
  const { data, error, count } = await q
  if (error) throw new Error(error.message)
  const raw = (data ?? []) as RawProp[]
  const [names, supplierNames] = await Promise.all([
    materialNames(supabase, tenantId, raw),
    loadSupplierNames(supabase, tenantId, [
      ...new Set(raw.map((r) => r.supplier_id).filter(Boolean) as string[])
    ])
  ])
  return { rows: raw.map((r) => toRow(r, names, supplierNames)), total: count ?? 0 }
}

/** Napló: minden árváltozás (automatikus + kézi). */
export async function listPriceLog(
  supabase: SupabaseClient,
  tenantId: string,
  opts: ArFigyeloListOpts
): Promise<{ rows: ArFigyeloHistoryRow[]; total: number }> {
  const from = (opts.page - 1) * PAGE_SIZE
  let q = supabase
    .from('material_price_history')
    .select(
      'id, created_at, material_kind, material_id, supplier_id, invoice_number, invoice_issue_date, old_price_net, new_price_net, price_unit, auto_applied, recalc_sell, reverted_at',
      { count: 'exact' }
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1)
  if (opts.kind !== 'all') q = q.eq('material_kind', opts.kind)
  if (opts.supplierId) q = q.eq('supplier_id', opts.supplierId)
  if (opts.q?.trim()) {
    q = q.ilike('invoice_number', `%${opts.q.trim()}%`)
  }
  const { data, error, count } = await q
  if (error) throw new Error(error.message)
  const raw = data ?? []
  const [names, supplierNames] = await Promise.all([
    materialNames(
      supabase,
      tenantId,
      raw.map((r) => ({
        material_kind: r.material_kind as string,
        material_id: r.material_id as string
      }))
    ),
    loadSupplierNames(supabase, tenantId, [
      ...new Set(raw.map((r) => r.supplier_id).filter(Boolean) as string[])
    ])
  ])
  return {
    rows: raw.map((r) => ({
      id: r.id as string,
      createdAt: r.created_at as string,
      materialKind: r.material_kind as MaterialKind,
      materialId: r.material_id as string,
      materialName: names.get(`${r.material_kind}:${r.material_id}`) ?? null,
      supplierName: r.supplier_id ? supplierNames.get(r.supplier_id as string) ?? null : null,
      invoiceNumber: (r.invoice_number as string | null) ?? null,
      invoiceIssueDate: (r.invoice_issue_date as string | null) ?? null,
      oldPriceNet: r.old_price_net == null ? null : Number(r.old_price_net),
      newPriceNet: Number(r.new_price_net),
      priceUnit: ((r.price_unit as string) || 'unknown') as PriceUnit,
      auto: Boolean(r.auto_applied),
      recalcSell: Boolean(r.recalc_sell),
      revertedAt: (r.reverted_at as string | null) ?? null
    })),
    total: count ?? 0
  }
}

export const AR_FIGYELO_PAGE_SIZE = PAGE_SIZE

/* ---------------------------------------------------------------------------
 * Beállítások oldal
 * ------------------------------------------------------------------------- */

export type ArFigyeloSupplierSetup = {
  id: string
  name: string
  profileKey: ArProfileKey
  profileExplicit: boolean
  profileLabel: string
  profileNote: string
  mapCount: number
  unknownCount: number
  lastInvoiceDate: string | null
  ignores: Array<{ id: string; pattern: string }>
}

export async function loadArFigyeloSetup(
  supabase: SupabaseClient,
  tenantId: string
): Promise<{
  settings: ArFigyeloSettings
  suppliers: ArFigyeloSupplierSetup[]
  profiles: Array<{ key: ArProfileKey; label: string }>
}> {
  const [settings, supRes] = await Promise.all([
    loadArFigyeloSettings(supabase, tenantId),
    supabase
      .from('suppliers')
      .select('id, name, ar_profile')
      .eq('tenant_id', tenantId)
      .eq('price_watch', true)
      .is('deleted_at', null)
      .order('name')
  ])
  const sups = supRes.data ?? []
  const ids = sups.map((s) => s.id as string)

  const [mapsRes, unknownRes, ignoresRes, lastRes] = await Promise.all([
    ids.length
      ? supabase
          .from('supplier_material_maps')
          .select('supplier_id')
          .eq('tenant_id', tenantId)
          .in('supplier_id', ids)
          .limit(20000)
      : Promise.resolve({ data: [] as Array<{ supplier_id: string }> }),
    ids.length
      ? supabase
          .from('material_price_proposals')
          .select('supplier_id')
          .eq('tenant_id', tenantId)
          .eq('status', 'needs_match')
          .in('supplier_id', ids)
          .limit(5000)
      : Promise.resolve({ data: [] as Array<{ supplier_id: string }> }),
    ids.length
      ? supabase
          .from('supplier_ar_figyelo_ignores')
          .select('id, supplier_id, pattern')
          .eq('tenant_id', tenantId)
          .in('supplier_id', ids)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as Array<{ id: string; supplier_id: string; pattern: string }> }),
    ids.length
      ? supabase
          .from('material_price_proposals')
          .select('supplier_id, invoice_issue_date')
          .eq('tenant_id', tenantId)
          .in('supplier_id', ids)
          .order('invoice_issue_date', { ascending: false, nullsFirst: false })
          .limit(500)
      : Promise.resolve({ data: [] as Array<{ supplier_id: string; invoice_issue_date: string | null }> })
  ])

  const tally = (rows: Array<{ supplier_id: unknown }> | null | undefined) => {
    const m = new Map<string, number>()
    for (const r of rows ?? []) {
      const k = String(r.supplier_id)
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return m
  }
  const mapCounts = tally(mapsRes.data)
  const unknownCounts = tally(unknownRes.data)
  const lastBySupplier = new Map<string, string>()
  for (const r of lastRes.data ?? []) {
    const k = String(r.supplier_id)
    if (!lastBySupplier.has(k) && r.invoice_issue_date) {
      lastBySupplier.set(k, r.invoice_issue_date as string)
    }
  }
  const ignoresBySupplier = new Map<string, Array<{ id: string; pattern: string }>>()
  for (const r of ignoresRes.data ?? []) {
    const k = String(r.supplier_id)
    const list = ignoresBySupplier.get(k) ?? []
    list.push({ id: r.id as string, pattern: String(r.pattern) })
    ignoresBySupplier.set(k, list)
  }

  return {
    settings,
    profiles: listArProfiles().map((p) => ({ key: p.key, label: p.label })),
    suppliers: sups.map((s) => {
      const profile = resolveArProfile({
        name: s.name as string,
        ar_profile: s.ar_profile as string | null
      })
      return {
        id: s.id as string,
        name: String(s.name),
        profileKey: profile.key,
        profileExplicit: Boolean(s.ar_profile),
        profileLabel: profile.label,
        profileNote: profile.note,
        mapCount: mapCounts.get(s.id as string) ?? 0,
        unknownCount: unknownCounts.get(s.id as string) ?? 0,
        lastInvoiceDate: lastBySupplier.get(s.id as string) ?? null,
        ignores: ignoresBySupplier.get(s.id as string) ?? []
      }
    })
  }
}
