import type { SupabaseClient } from '@supabase/supabase-js'

import { medianBasket } from '@/lib/nav/forgalom-range'
import {
  budapestDayEndInclusiveIso,
  budapestDayRangeIso,
  budapestYmd
} from '@/lib/nav/opg-time'
import { fetchAllPages } from '@/lib/supabase/fetch-all'
import type { ForgalomDayRow, ForgalomSummary } from '@/lib/nav/types'

const PAGE_SIZE = 25

type DigestRow = {
  invoice_operation: string | null
  invoice_net_amount_huf: number | string | null
  invoice_vat_amount_huf: number | string | null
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
    payCash: 0,
    payCard: 0,
    receiptStorno: 0,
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

/** Éves forgalom: ~5–25k sor; PostgREST max_rows=1000 → fetchAllPages. */
function rowCap(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00Z`).getTime()
  const b = new Date(`${to}T12:00:00Z`).getTime()
  const days = Math.max(1, Math.round((b - a) / 86_400_000) + 1)
  return Math.min(50_000, Math.max(5_000, days * 120))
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
  const page = Math.max(1, opts.page ?? 1)
  const dateCol =
    opts.dateAxis === 'delivery' ? 'invoice_delivery_date' : 'invoice_issue_date'

  const { fromIso } = budapestDayRangeIso(opts.from, opts.to)
  const toTs = budapestDayEndInclusiveIso(opts.to)
  const max = rowCap(opts.from, opts.to)

  const [receiptsRes, digestsRes] = await Promise.all([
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
  ])

  if (receiptsRes.error) {
    console.error('getForgalomSummary receipts', receiptsRes.error)
  }
  if (digestsRes.error) {
    console.error('getForgalomSummary digests', digestsRes.error)
  }

  const byDay = new Map<string, ForgalomDayRow>()
  for (const day of eachDay(opts.from, opts.to)) {
    byDay.set(day, emptyDay(day))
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
  }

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
    }
  }

  const descending = [...byDay.values()].sort((a, b) =>
    b.day.localeCompare(a.day)
  )
  const ascending = [...byDay.values()].sort((a, b) =>
    a.day.localeCompare(b.day)
  )
  const totalDays = descending.length
  const start = (page - 1) * PAGE_SIZE
  const days = descending.slice(start, start + PAGE_SIZE)

  let receiptGross = 0
  let receiptCount = 0
  let payCash = 0
  let payCard = 0
  let invoiceNet = 0
  let invoiceCount = 0
  let invoiceStornoNet = 0
  for (const d of descending) {
    receiptGross += d.receiptGross
    receiptCount += d.receiptCount
    payCash += d.payCash
    payCard += d.payCard
    invoiceNet += d.invoiceNet
    invoiceCount += d.invoiceCount
    invoiceStornoNet += d.invoiceStornoNet
  }

  return {
    from: opts.from,
    to: opts.to,
    dateAxis: opts.dateAxis,
    receiptGross,
    receiptCount,
    medianBasket: medianBasket(periodAmounts),
    payCash,
    payCard,
    invoiceNet,
    invoiceCount,
    invoiceStornoNet,
    allDays: ascending,
    days,
    totalDays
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

export { PAGE_SIZE as FORGALOM_PAGE_SIZE }
