import type { SupabaseClient } from '@supabase/supabase-js'

import { fetchAllPages } from '@/lib/supabase/fetch-all'
import type {
  BejovoDayRow,
  BejovoExecMetrics,
  BejovoSeasonMonth,
  BejovoSummary,
  BejovoSupplierRow
} from '@/lib/nav/types'

const PAGE_SIZE = 25

const MONTH_SHORT = [
  'jan.',
  'febr.',
  'márc.',
  'ápr.',
  'máj.',
  'jún.',
  'júl.',
  'aug.',
  'szept.',
  'okt.',
  'nov.',
  'dec.'
]

type DigestRow = {
  invoice_operation: string | null
  invoice_net_amount_huf: number | string | null
  invoice_vat_amount_huf: number | string | null
  supplier_tax_number: string | null
  supplier_name: string | null
  invoice_issue_date?: string | null
  invoice_delivery_date?: string | null
}

function emptyDay(day: string): BejovoDayRow {
  return {
    day,
    invoiceNet: 0,
    invoiceVat: 0,
    invoiceCount: 0,
    invoiceStornoNet: 0
  }
}

function eachDay(from: string, to: string): string[] {
  const out: string[] = []
  const cur = new Date(`${from}T12:00:00Z`)
  const end = new Date(`${to}T12:00:00Z`)
  while (cur <= end) {
    out.push(cur.toISOString().slice(0, 10))
    cur.setUTCDate(cur.getUTCDate() + 1)
  }
  return out
}

function rowCap(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00Z`).getTime()
  const b = new Date(`${to}T12:00:00Z`).getTime()
  const days = Math.max(1, Math.round((b - a) / 86_400_000) + 1)
  return Math.min(50_000, Math.max(5_000, days * 80))
}

function supplierKey(
  tax: string | null,
  name: string | null
): { key: string; label: string; taxNumber: string | null } {
  const t = tax?.trim() || null
  const n = name?.trim() || null
  const key = t || n || 'ismeretlen'
  const label = n || (t ? `Adószám ${t}` : 'Ismeretlen beszállító')
  return { key, label, taxNumber: t }
}

export async function getBejovoSummary(
  supabase: SupabaseClient,
  tenantId: string,
  opts: {
    from: string
    to: string
    dateAxis: 'issue' | 'delivery'
    page?: number
  }
): Promise<BejovoSummary> {
  const page = Math.max(1, opts.page ?? 1)
  const dateCol =
    opts.dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'
  const max = rowCap(opts.from, opts.to)

  const digestsRes = await fetchAllPages<DigestRow>(
    (from, to) =>
      supabase
        .from('nav_inbound_digests')
        .select(
          `invoice_operation, invoice_net_amount_huf, invoice_vat_amount_huf, supplier_tax_number, supplier_name, ${dateCol}`
        )
        .eq('tenant_id', tenantId)
        .gte(dateCol, opts.from)
        .lte(dateCol, opts.to)
        .order(dateCol, { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    max
  )

  if (digestsRes.error) {
    console.error('getBejovoSummary', digestsRes.error)
  }

  const byDay = new Map<string, BejovoDayRow>()
  for (const day of eachDay(opts.from, opts.to)) {
    byDay.set(day, emptyDay(day))
  }

  const bySupplier = new Map<
    string,
    Omit<BejovoSupplierRow, 'sharePct'>
  >()

  let invoiceStornoCount = 0

  for (const d of digestsRes.data) {
    const dayRaw = (d as Record<string, unknown>)[dateCol]
    const day = String(dayRaw ?? '').slice(0, 10)
    if (!day || !byDay.has(day)) continue
    const slot = byDay.get(day)!
    const net = Number(d.invoice_net_amount_huf) || 0
    const vat = Number(d.invoice_vat_amount_huf) || 0
    const op = String(d.invoice_operation ?? 'CREATE').toUpperCase()
    slot.invoiceCount += 1
    slot.invoiceNet += net
    slot.invoiceVat += vat
    if (op === 'STORNO' || net < 0) {
      slot.invoiceStornoNet += Math.abs(net)
      invoiceStornoCount += 1
    }

    const { key, label, taxNumber } = supplierKey(
      d.supplier_tax_number,
      d.supplier_name
    )
    const existing = bySupplier.get(key)
    if (existing) {
      existing.invoiceCount += 1
      existing.invoiceNet += net
      existing.invoiceVat += vat
    } else {
      bySupplier.set(key, {
        key,
        label,
        taxNumber,
        invoiceNet: net,
        invoiceVat: vat,
        invoiceCount: 1
      })
    }
  }

  const descending = [...byDay.values()].sort((a, b) =>
    b.day.localeCompare(a.day)
  )
  const ascending = [...byDay.values()].sort((a, b) =>
    a.day.localeCompare(b.day)
  )

  let invoiceNet = 0
  let invoiceVat = 0
  let invoiceCount = 0
  let invoiceStornoNet = 0
  for (const d of descending) {
    invoiceNet += d.invoiceNet
    invoiceVat += d.invoiceVat
    invoiceCount += d.invoiceCount
    invoiceStornoNet += d.invoiceStornoNet
  }

  const absTotal = Math.abs(invoiceNet) || 0
  const suppliers: BejovoSupplierRow[] = [...bySupplier.values()]
    .sort((a, b) => Math.abs(b.invoiceNet) - Math.abs(a.invoiceNet))
    .map((s) => ({
      ...s,
      sharePct:
        absTotal > 0
          ? Math.round((Math.abs(s.invoiceNet) / absTotal) * 1000) / 10
          : 0
    }))

  const totalDays = descending.length
  const start = (page - 1) * PAGE_SIZE
  const days = descending.slice(start, start + PAGE_SIZE)

  return {
    from: opts.from,
    to: opts.to,
    dateAxis: opts.dateAxis,
    invoiceNet,
    invoiceVat,
    invoiceCount,
    invoiceStornoNet,
    invoiceStornoCount,
    allDays: ascending,
    days,
    suppliers,
    totalDays
  }
}

/** Gyors nettó összeg — összevetéshez (YoY / MoM / kimenő). */
export async function getBejovoNetTotal(
  supabase: SupabaseClient,
  tenantId: string,
  opts: { from: string; to: string; dateAxis: 'issue' | 'delivery' }
): Promise<number> {
  const dateCol =
    opts.dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'
  const max = rowCap(opts.from, opts.to)
  const res = await fetchAllPages<{ invoice_net_amount_huf: number | string | null }>(
    (from, to) =>
      supabase
        .from('nav_inbound_digests')
        .select('invoice_net_amount_huf')
        .eq('tenant_id', tenantId)
        .gte(dateCol, opts.from)
        .lte(dateCol, opts.to)
        .order(dateCol, { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    max
  )
  if (res.error) {
    console.error('getBejovoNetTotal', res.error)
    return 0
  }
  return res.data.reduce((s, r) => s + (Number(r.invoice_net_amount_huf) || 0), 0)
}

export async function getOutboundNetTotal(
  supabase: SupabaseClient,
  tenantId: string,
  opts: { from: string; to: string; dateAxis: 'issue' | 'delivery' }
): Promise<number> {
  const dateCol =
    opts.dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'
  const max = rowCap(opts.from, opts.to)
  const res = await fetchAllPages<{ invoice_net_amount_huf: number | string | null }>(
    (from, to) =>
      supabase
        .from('nav_outbound_digests')
        .select('invoice_net_amount_huf')
        .eq('tenant_id', tenantId)
        .gte(dateCol, opts.from)
        .lte(dateCol, opts.to)
        .order(dateCol, { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    max
  )
  if (res.error) {
    console.error('getOutboundNetTotal', res.error)
    return 0
  }
  return res.data.reduce((s, r) => s + (Number(r.invoice_net_amount_huf) || 0), 0)
}

/**
 * Új beszállítók: első megjelenés a DB-ben a [from, to] ablakba esik.
 */
export async function countNewInboundSuppliers(
  supabase: SupabaseClient,
  tenantId: string,
  opts: { from: string; to: string; dateAxis: 'issue' | 'delivery' }
): Promise<number> {
  const dateCol =
    opts.dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'
  const res = await fetchAllPages<{
    supplier_tax_number: string | null
    supplier_name: string | null
    invoice_issue_date: string | null
    invoice_delivery_date: string | null
  }>(
    (from, to) =>
      supabase
        .from('nav_inbound_digests')
        .select(
          'supplier_tax_number, supplier_name, invoice_issue_date, invoice_delivery_date'
        )
        .eq('tenant_id', tenantId)
        .lte(dateCol, opts.to)
        .order(dateCol, { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    50_000
  )
  if (res.error) {
    console.error('countNewInboundSuppliers', res.error)
    return 0
  }

  const first = new Map<string, string>()
  for (const r of res.data) {
    const day = String(
      (r as Record<string, unknown>)[dateCol] ?? ''
    ).slice(0, 10)
    if (!day) continue
    const { key } = supplierKey(r.supplier_tax_number, r.supplier_name)
    const prev = first.get(key)
    if (!prev || day < prev) first.set(key, day)
  }

  let n = 0
  for (const day of first.values()) {
    if (day >= opts.from && day <= opts.to) n += 1
  }
  return n
}

export function buildBejovoExecMetrics(
  summary: BejovoSummary,
  newSuppliers: number | null = null
): BejovoExecMetrics {
  const absTotal = Math.abs(summary.invoiceNet)
  const top5 = summary.suppliers.slice(0, 5)
  const top5Sum = top5.reduce((s, r) => s + Math.abs(r.invoiceNet), 0)
  const top5SharePct =
    absTotal > 0 ? Math.round((top5Sum / absTotal) * 1000) / 10 : null

  let running = 0
  let suppliersFor80Pct: number | null = null
  if (absTotal > 0 && summary.suppliers.length > 0) {
    for (let i = 0; i < summary.suppliers.length; i++) {
      running += Math.abs(summary.suppliers[i]!.invoiceNet)
      if (running / absTotal >= 0.8) {
        suppliersFor80Pct = i + 1
        break
      }
    }
    if (suppliersFor80Pct == null) suppliersFor80Pct = summary.suppliers.length
  }

  const stornoRatePct =
    summary.invoiceCount > 0
      ? Math.round(
          (summary.invoiceStornoCount / summary.invoiceCount) * 1000
        ) / 10
      : null

  const avgInvoiceNet =
    summary.invoiceCount > 0
      ? Math.round(summary.invoiceNet / summary.invoiceCount)
      : null

  return {
    top5SharePct,
    activeSuppliers: summary.suppliers.length,
    avgInvoiceNet,
    stornoRatePct,
    suppliersFor80Pct,
    newSuppliers
  }
}

export function buildBejovoSeasonMonths(
  days: BejovoDayRow[],
  year: number
): BejovoSeasonMonth[] {
  const byMonth = new Map<number, number>()
  for (let m = 1; m <= 12; m++) byMonth.set(m, 0)
  for (const d of days) {
    if (!d.day.startsWith(String(year))) continue
    const month = Number(d.day.slice(5, 7))
    byMonth.set(month, (byMonth.get(month) ?? 0) + d.invoiceNet)
  }
  return Array.from(byMonth.entries()).map(([month, invoice]) => ({
    year,
    month,
    label: MONTH_SHORT[month - 1]!,
    invoice,
    hasData: invoice !== 0
  }))
}

export { PAGE_SIZE as BEJOVO_PAGE_SIZE }
