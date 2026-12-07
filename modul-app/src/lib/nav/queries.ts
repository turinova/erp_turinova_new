import type { SupabaseClient } from '@supabase/supabase-js'

import { isForgalomClosedDay, medianBasket } from '@/lib/nav/forgalom-range'
import {
  budapestDayEndInclusiveIso,
  budapestDayRangeIso,
  budapestYmd
} from '@/lib/nav/opg-time'
import { fetchAllPages } from '@/lib/supabase/fetch-all'
import type {
  ForgalomDayDetail,
  ForgalomDayInvoice,
  ForgalomDayReceipt,
  ForgalomDayRow,
  ForgalomSummary
} from '@/lib/nav/types'

const PAGE_SIZE = 25

type DigestRow = {
  invoice_operation: string | null
  invoice_net_amount_huf: number | string | null
  invoice_vat_amount_huf: number | string | null
  payment_method?: string | null
  invoice_issue_date?: string | null
  invoice_delivery_date?: string | null
}

type ReceiptRow = {
  dts: string
  sum_gross: number | string | null
  pay_cash: number | string | null
  pay_card: number | string | null
  cnc: string | null
}

type HeatReceiptRow = {
  dts: string
  sum_gross: number | string | null
  cnc: string | null
}

function emptyDay(day: string): ForgalomDayRow {
  return {
    day,
    receiptGross: 0,
    receiptCount: 0,
    medianBasket: null,
    payCash: 0,
    payCard: 0,
    payTransfer: 0,
    receiptStorno: 0,
    invoiceNet: 0,
    invoiceVat: 0,
    invoiceCount: 0,
    invoiceStornoNet: 0,
    dayRevenueGross: 0
  }
}

function normalizePayMethod(raw: string | null | undefined): string {
  const v = String(raw ?? '')
    .trim()
    .toUpperCase()
  if (v === 'CASH' || v === 'CARD' || v === 'TRANSFER') return v
  if (v === 'VOUCHER' || v === 'OTHER') return v
  return ''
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

/** Éves forgalom: ~5–25k sor; PostgREST max_rows=1000 → fetchAllPages. */
function rowCap(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00Z`).getTime()
  const b = new Date(`${to}T12:00:00Z`).getTime()
  const days = Math.max(1, Math.round((b - a) / 86_400_000) + 1)
  return Math.min(50_000, Math.max(5_000, days * 120))
}

function summarizeDays(
  ascending: ForgalomDayRow[],
  opts: {
    from: string
    to: string
    dateAxis: 'issue' | 'delivery'
    page?: number
  }
): ForgalomSummary {
  const page = Math.max(1, opts.page ?? 1)
  // Napi tábla / lapozó: vasárnap (zárva) kimarad; KPI összegek allDays-ből jönnek.
  const descending = [...ascending]
    .filter((d) => !isForgalomClosedDay(d.day))
    .sort((a, b) => b.day.localeCompare(a.day))
  const totalDays = descending.length
  const start = (page - 1) * PAGE_SIZE
  const days = descending.slice(start, start + PAGE_SIZE)

  let receiptGross = 0
  let receiptCount = 0
  let payCash = 0
  let payCard = 0
  let payTransfer = 0
  let invoiceNet = 0
  let invoiceCount = 0
  let invoiceStornoNet = 0
  let dayRevenueGross = 0
  const periodAmounts: number[] = []
  for (const d of ascending) {
    receiptGross += d.receiptGross
    receiptCount += d.receiptCount
    payCash += d.payCash
    payCard += d.payCard
    payTransfer += d.payTransfer
    invoiceNet += d.invoiceNet
    invoiceCount += d.invoiceCount
    invoiceStornoNet += d.invoiceStornoNet
    dayRevenueGross += d.dayRevenueGross
    if (d.medianBasket != null && d.receiptCount > 0) {
      // Period medián proxy: nap mediánok súlyozatlan átlaga helyett
      // a napi mediánokat csak ha egy nap van — különben null + hero a napokból.
      periodAmounts.push(d.medianBasket)
    }
  }

  const medianFromDays =
    ascending.length === 1
      ? (ascending[0]?.medianBasket ?? null)
      : medianBasket(periodAmounts)

  return {
    from: opts.from,
    to: opts.to,
    dateAxis: opts.dateAxis,
    receiptGross,
    receiptCount,
    medianBasket: medianFromDays,
    payCash,
    payCard,
    payTransfer,
    invoiceNet,
    invoiceCount,
    invoiceStornoNet,
    dayRevenueGross,
    allDays: ascending,
    days,
    totalDays
  }
}

/** Hónap kivágása egy már betöltött éves summary-ból (extra DB nélkül). */
export function sliceForgalomSummary(
  yearSummary: ForgalomSummary,
  opts: {
    from: string
    to: string
    page?: number
  }
): ForgalomSummary {
  const ascending = yearSummary.allDays.filter(
    (d) => d.day >= opts.from && d.day <= opts.to
  )
  return summarizeDays(ascending, {
    from: opts.from,
    to: opts.to,
    dateAxis: yearSummary.dateAxis,
    page: opts.page
  })
}

type RpcDayRow = {
  day: string
  receipt_gross: number | string | null
  receipt_count: number | string | null
  pay_cash: number | string | null
  pay_card: number | string | null
  pay_transfer: number | string | null
  invoice_net: number | string | null
  invoice_vat: number | string | null
  invoice_count: number | string | null
  receipt_storno: number | string | null
  invoice_storno_net: number | string | null
  median_basket: number | string | null
}

async function getForgalomSummaryViaRpc(
  supabase: SupabaseClient,
  tenantId: string,
  opts: {
    from: string
    to: string
    dateAxis: 'issue' | 'delivery'
    page?: number
  }
): Promise<ForgalomSummary | null> {
  const { data, error } = await supabase.rpc('forgalom_day_totals', {
    p_tenant_id: tenantId,
    p_from: opts.from,
    p_to: opts.to,
    p_axis: opts.dateAxis
  })
  if (error) {
    console.warn('forgalom_day_totals RPC', error.message)
    return null
  }
  const rows = (data ?? []) as RpcDayRow[]
  const ascending: ForgalomDayRow[] = rows.map((r) => {
    const payCash = Number(r.pay_cash) || 0
    const payCard = Number(r.pay_card) || 0
    const medianRaw = r.median_basket
    return {
      day: String(r.day).slice(0, 10),
      receiptGross: Number(r.receipt_gross) || 0,
      receiptCount: Number(r.receipt_count) || 0,
      medianBasket:
        medianRaw == null || medianRaw === ''
          ? null
          : Number(medianRaw) || null,
      payCash,
      payCard,
      payTransfer: Number(r.pay_transfer) || 0,
      receiptStorno: Number(r.receipt_storno) || 0,
      invoiceNet: Number(r.invoice_net) || 0,
      invoiceVat: Number(r.invoice_vat) || 0,
      invoiceCount: Number(r.invoice_count) || 0,
      invoiceStornoNet: Number(r.invoice_storno_net) || 0,
      dayRevenueGross: payCash + payCard
    }
  })
  return summarizeDays(ascending, opts)
}

export async function getForgalomSummary(
  supabase: SupabaseClient,
  tenantId: string,
  opts: {
    from: string
    to: string
    dateAxis: 'issue' | 'delivery'
    page?: number
  }
): Promise<ForgalomSummary> {
  const viaRpc = await getForgalomSummaryViaRpc(supabase, tenantId, opts)
  if (viaRpc) return viaRpc

  const dateCol =
    opts.dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'

  const { fromIso } = budapestDayRangeIso(opts.from, opts.to)
  const toTs = budapestDayEndInclusiveIso(opts.to)
  const max = rowCap(opts.from, opts.to)

  const [receiptsRes, digestsPrimary] = await Promise.all([
    fetchAllPages<ReceiptRow>(
      (from, to) =>
        supabase
          .from('nav_opg_receipts')
          .select('dts, sum_gross, pay_cash, pay_card, cnc')
          .eq('tenant_id', tenantId)
          .gte('dts', fromIso)
          .lte('dts', toTs)
          .order('dts', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      max
    ),
    fetchAllPages<DigestRow>(
      (from, to) =>
        supabase
          .from('nav_outbound_digests')
          .select(
            `invoice_operation, invoice_net_amount_huf, invoice_vat_amount_huf, payment_method, ${dateCol}`
          )
          .eq('tenant_id', tenantId)
          .gte(dateCol, opts.from)
          .lte(dateCol, opts.to)
          .order(dateCol, { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      max
    )
  ])

  let digestsRes = digestsPrimary
  if (digestsRes.error && /payment_method/i.test(digestsRes.error)) {
    digestsRes = await fetchAllPages<DigestRow>(
      (from, to) =>
        supabase
          .from('nav_outbound_digests')
          .select(
            `invoice_operation, invoice_net_amount_huf, invoice_vat_amount_huf, ${dateCol}`
          )
          .eq('tenant_id', tenantId)
          .gte(dateCol, opts.from)
          .lte(dateCol, opts.to)
          .order(dateCol, { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      max
    )
  }

  if (receiptsRes.error) {
    console.error('getForgalomSummary receipts', receiptsRes.error)
  }
  if (digestsRes.error) {
    console.error('getForgalomSummary digests', digestsRes.error)
  }

  const byDay = new Map<string, ForgalomDayRow>()
  const dayAmounts = new Map<string, number[]>()
  for (const day of eachDay(opts.from, opts.to)) {
    byDay.set(day, emptyDay(day))
    dayAmounts.set(day, [])
  }

  const periodAmounts: number[] = []
  for (const r of receiptsRes.data) {
    const day = budapestYmd(String(r.dts ?? ''))
    if (!day || !byDay.has(day)) continue
    const slot = byDay.get(day)!
    const cnc = String(r.cnc ?? '0')
    if (cnc !== '0') {
      slot.receiptStorno += 1
      continue
    }
    const gross = Number(r.sum_gross) || 0
    slot.receiptCount += 1
    slot.receiptGross += gross
    slot.payCash += Number(r.pay_cash) || 0
    slot.payCard += Number(r.pay_card) || 0
    periodAmounts.push(gross)
    dayAmounts.get(day)!.push(gross)
  }

  for (const [day, amounts] of dayAmounts) {
    const slot = byDay.get(day)
    if (slot) slot.medianBasket = medianBasket(amounts)
  }

  for (const d of digestsRes.data) {
    const dayRaw = (d as Record<string, unknown>)[dateCol]
    const day = String(dayRaw ?? '').slice(0, 10)
    if (!day || !byDay.has(day)) continue
    const slot = byDay.get(day)!
    const net = Number(d.invoice_net_amount_huf) || 0
    const vat = Number(d.invoice_vat_amount_huf) || 0
    const gross = net + vat
    const op = String(d.invoice_operation ?? 'CREATE').toUpperCase()
    slot.invoiceCount += 1
    slot.invoiceNet += net
    slot.invoiceVat += vat
    if (op === 'STORNO' || net < 0) {
      slot.invoiceStornoNet += Math.abs(net)
    }
    const method = normalizePayMethod(d.payment_method)
    if (method === 'CASH') slot.payCash += gross
    else if (method === 'CARD') slot.payCard += gross
    else slot.payTransfer += gross
  }

  for (const slot of byDay.values()) {
    // Azonnali bevételek: KP + kártya (átutalásos számla szándékosan kimarad).
    slot.dayRevenueGross = slot.payCash + slot.payCard
  }

  const ascending = [...byDay.values()].sort((a, b) =>
    a.day.localeCompare(b.day)
  )
  const summary = summarizeDays(ascending, opts)
  return {
    ...summary,
    medianBasket: medianBasket(periodAmounts)
  }
}

export async function listOpgReceiptsForHeatmap(
  supabase: SupabaseClient,
  tenantId: string,
  from: string,
  to: string
): Promise<Array<{ dts: string; sum_gross: number; cnc: string }>> {
  const { fromIso } = budapestDayRangeIso(from, to)
  const toTs = budapestDayEndInclusiveIso(to)
  const { data, error } = await fetchAllPages<HeatReceiptRow>(
    (a, b) =>
      supabase
        .from('nav_opg_receipts')
        .select('dts, sum_gross, cnc')
        .eq('tenant_id', tenantId)
        .gte('dts', fromIso)
        .lte('dts', toTs)
        .order('dts', { ascending: true })
        .order('id', { ascending: true })
        .range(a, b) as PromiseLike<{
          data: HeatReceiptRow[] | null
          error: { message: string } | null
        }>,
    rowCap(from, to)
  )

  if (error) {
    console.error('listOpgReceiptsForHeatmap', error)
    return []
  }
  return data.map((r) => ({
    dts: String(r.dts ?? ''),
    sum_gross: Number(r.sum_gross) || 0,
    cnc: String(r.cnc ?? '0')
  }))
}

export async function getForgalomDayDetail(
  supabase: SupabaseClient,
  tenantId: string,
  day: string,
  dateAxis: 'issue' | 'delivery'
): Promise<ForgalomDayDetail> {
  const dateCol =
    dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'
  const { fromIso } = budapestDayRangeIso(day, day)
  const toTs = budapestDayEndInclusiveIso(day)

  type DayReceiptRow = ReceiptRow & { receipt_no?: string | null }
  type DayDigestRow = DigestRow & { invoice_number?: string | null }

  const [receiptsRes, digestsPrimary] = await Promise.all([
    supabase
      .from('nav_opg_receipts')
      .select('dts, receipt_no, sum_gross, pay_cash, pay_card, cnc')
      .eq('tenant_id', tenantId)
      .gte('dts', fromIso)
      .lte('dts', toTs)
      .order('dts', { ascending: true })
      .limit(500),
    supabase
      .from('nav_outbound_digests')
      .select(
        `invoice_number, invoice_operation, invoice_net_amount_huf, invoice_vat_amount_huf, payment_method, ${dateCol}`
      )
      .eq('tenant_id', tenantId)
      .gte(dateCol, day)
      .lte(dateCol, day)
      .order(dateCol, { ascending: true })
      .limit(500)
  ])

  let digestRows: DayDigestRow[] = (digestsPrimary.data ??
    []) as DayDigestRow[]
  let digestError = digestsPrimary.error
  if (digestError && /payment_method/i.test(digestError.message)) {
    const fallback = await supabase
      .from('nav_outbound_digests')
      .select(
        `invoice_number, invoice_operation, invoice_net_amount_huf, invoice_vat_amount_huf, ${dateCol}`
      )
      .eq('tenant_id', tenantId)
      .gte(dateCol, day)
      .lte(dateCol, day)
      .order(dateCol, { ascending: true })
      .limit(500)
    digestRows = (fallback.data ?? []) as DayDigestRow[]
    digestError = fallback.error
  }

  if (receiptsRes.error) {
    console.error('getForgalomDayDetail receipts', receiptsRes.error)
  }
  if (digestError) {
    console.error('getForgalomDayDetail digests', digestError)
  }

  const receipts: ForgalomDayReceipt[] = ((receiptsRes.data ??
    []) as DayReceiptRow[]).map((r) => ({
    dts: String(r.dts ?? ''),
    receiptNo: String(r.receipt_no ?? ''),
    sumGross: Number(r.sum_gross) || 0,
    payCash: Number(r.pay_cash) || 0,
    payCard: Number(r.pay_card) || 0,
    cnc: String(r.cnc ?? '0')
  }))

  const paidInvoices: ForgalomDayInvoice[] = []
  const transferInvoices: ForgalomDayInvoice[] = []
  let payCash = 0
  let payCard = 0

  for (const r of receipts) {
    if (r.cnc !== '0') continue
    payCash += r.payCash
    payCard += r.payCard
  }

  for (const d of digestRows) {
    const net = Number(d.invoice_net_amount_huf) || 0
    const vat = Number(d.invoice_vat_amount_huf) || 0
    const gross = net + vat
    const method = normalizePayMethod(d.payment_method)
    const inv: ForgalomDayInvoice = {
      invoiceNumber: String(d.invoice_number ?? ''),
      net,
      vat,
      gross,
      paymentMethod: method || 'OTHER',
      operation: String(d.invoice_operation ?? 'CREATE').toUpperCase()
    }
    if (method === 'CASH') {
      payCash += gross
      paidInvoices.push(inv)
    } else if (method === 'CARD') {
      payCard += gross
      paidInvoices.push(inv)
    } else {
      transferInvoices.push(inv)
    }
  }

  return {
    day,
    dateAxis,
    receipts,
    paidInvoices,
    transferInvoices,
    payCash,
    payCard,
    dayRevenueGross: payCash + payCard
  }
}

export { PAGE_SIZE as FORGALOM_PAGE_SIZE }
