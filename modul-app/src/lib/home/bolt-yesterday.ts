import type { SupabaseClient } from '@supabase/supabase-js'

import { addDaysYmd, budapestYesterdayYmd } from '@/lib/home/date'
import { fetchAllPages } from '@/lib/supabase/fetch-all'
import {
  WEEKDAY_LABELS_HU,
  avgBasket,
  formatDeltaPct,
  weekdayIndexMon0
} from '@/lib/nav/forgalom-range'

export type HomeBoltDayPoint = {
  ymd: string
  label: string
  gross: number
  count: number
  basket: number | null
  invoiceCount: number
}

export type HomeBoltYesterdayKpis = {
  yesterdayYmd: string
  weekdayLabel: string
  count: number
  gross: number
  basket: number | null
  priorWeekYmd: string
  priorWeekdayShort: string
  priorCount: number
  priorBasket: number | null
  countDelta: number | null
  basketDeltaPct: number | null
  invoiceCount: number
  priorInvoiceCount: number
  invoiceDelta: number | null
  last7Days: HomeBoltDayPoint[]
  /** Tényösszefoglaló; null = a cellák elégék, nincs alsó mondat. */
  verdict: string | null
  hasAnyData: boolean
}

const WEEKDAY_SHORT = ['V', 'H', 'K', 'Sze', 'Cs', 'P', 'Szo'] as const
const STABLE_BAND = 2

function dayLabelShort(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const dow = new Date(Date.UTC(y!, m! - 1, d!, 12)).getUTCDay()
  return `${WEEKDAY_SHORT[dow]} ${String(d).padStart(2, '0')}`
}

/** Csak tény — soha utasítás / pep-talk. null = nincs mit hozzátenni a cellákhoz. */
export function buildBoltVerdict(input: {
  hasShop: boolean
  hasInvoice: boolean
  countPct: number | null
  basketPct: number | null
  invoicePct: number | null
}): string | null {
  const { hasShop, hasInvoice, countPct, basketPct, invoicePct } = input
  if (!hasShop && !hasInvoice) return null

  const c = countPct
  const b = basketPct
  const inv = invoicePct

  const cUp = c != null && c > STABLE_BAND
  const cDown = c != null && c < -STABLE_BAND
  const bUp = b != null && b > STABLE_BAND
  const bDown = b != null && b < -STABLE_BAND
  const invUp = inv != null && inv > STABLE_BAND
  const invDown = inv != null && inv < -STABLE_BAND

  if (hasShop) {
    if (cUp && bDown) {
      return 'Több vásárló, kisebb kosár (múlt héthez).'
    }
    if (cDown && bUp) {
      return 'Kevesebb vásárló, nagyobb kosár (múlt héthez).'
    }
    if (cUp && (bUp || b == null || (!bUp && !bDown))) {
      return invUp
        ? 'Több vásárló és több számla, mint múlt héten.'
        : 'Több vásárló, mint múlt héten.'
    }
    if (cDown) {
      return invDown
        ? 'Kevesebb vásárló és kevesebb számla, mint múlt héten.'
        : 'Kevesebb vásárló, mint múlt héten.'
    }
    if (bUp) return 'Nagyobb kosár, mint múlt héten.'
    if (bDown) return 'Kisebb kosár, mint múlt héten.'
  }

  if (hasInvoice) {
    if (invUp) return 'Több számla, mint múlt héten.'
    if (invDown) return 'Kevesebb számla, mint múlt héten.'
  }

  return null
}

type BoltDayAggRow = {
  day: string
  receipt_count: number | string | null
  receipt_gross: number | string | null
  invoice_count: number | string | null
}

async function loadBoltDayAggViaRpc(
  supabase: SupabaseClient,
  tenantId: string,
  rangeFrom: string,
  yesterday: string
): Promise<{ rows: BoltDayAggRow[]; missing: boolean; error: string | null }> {
  const { data, error } = await supabase.rpc('home_bolt_day_agg', {
    p_tenant_id: tenantId,
    p_from: rangeFrom,
    p_to: yesterday
  })
  if (!error) {
    return { rows: (data as BoltDayAggRow[]) ?? [], missing: false, error: null }
  }
  const missing = /home_bolt_day_agg|schema cache|does not exist|function/i.test(
    error.message || ''
  )
  return { rows: [], missing, error: error.message }
}

async function loadBoltDayAggViaRows(
  supabase: SupabaseClient,
  tenantId: string,
  rangeFrom: string,
  yesterday: string
): Promise<{
  byDay: Map<string, { gross: number; count: number; invoiceCount: number }>
  bothMissing: boolean
  fatal: boolean
}> {
  const fromTs = `${rangeFrom}T00:00:00+01:00`
  const toTs = `${yesterday}T23:59:59.999+01:00`

  const [receiptsRes, digestsRes] = await Promise.all([
    fetchAllPages<{
      dts: string
      sum_gross: number | string | null
      cnc: string | null
    }>(
      (from, to) =>
        supabase
          .from('nav_opg_receipts')
          .select('dts, sum_gross, cnc')
          .eq('tenant_id', tenantId)
          .gte('dts', fromTs)
          .lte('dts', toTs)
          .order('dts', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      5000
    ),
    fetchAllPages<{
      invoice_issue_date: string | null
      invoice_operation: string | null
    }>(
      (from, to) =>
        supabase
          .from('nav_outbound_digests')
          .select('invoice_issue_date, invoice_operation')
          .eq('tenant_id', tenantId)
          .gte('invoice_issue_date', rangeFrom)
          .lte('invoice_issue_date', yesterday)
          .order('invoice_issue_date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      5000
    )
  ])

  const receiptsMissing = Boolean(
    receiptsRes.error &&
      /nav_opg_receipts|schema cache|does not exist/i.test(
        receiptsRes.error.message || ''
      )
  )
  const digestsMissing = Boolean(
    digestsRes.error &&
      /nav_outbound_digests|schema cache|does not exist/i.test(
        digestsRes.error.message || ''
      )
  )

  const byDay = new Map<
    string,
    { gross: number; count: number; invoiceCount: number }
  >()
  for (let i = 0; i < 7; i++) {
    const ymd = addDaysYmd(rangeFrom, i)
    byDay.set(ymd, { gross: 0, count: 0, invoiceCount: 0 })
  }

  if (receiptsMissing && digestsMissing) {
    return { byDay, bothMissing: true, fatal: false }
  }
  if (receiptsRes.error && !receiptsMissing) {
    console.error('getHomeBoltYesterdayKpis receipts', receiptsRes.error.message)
  }
  if (digestsRes.error && !digestsMissing) {
    console.error('getHomeBoltYesterdayKpis digests', digestsRes.error.message)
  }
  if (
    receiptsRes.error &&
    !receiptsMissing &&
    digestsRes.error &&
    !digestsMissing
  ) {
    return { byDay, bothMissing: false, fatal: true }
  }

  if (!receiptsRes.error) {
    for (const r of receiptsRes.data) {
      if (String(r.cnc ?? '0') !== '0') continue
      const day = String(r.dts ?? '').slice(0, 10)
      const slot = byDay.get(day)
      if (!slot) continue
      slot.count += 1
      slot.gross += Number(r.sum_gross) || 0
    }
  }

  if (!digestsRes.error) {
    for (const d of digestsRes.data) {
      const day = String(d.invoice_issue_date ?? '').slice(0, 10)
      const slot = byDay.get(day)
      if (!slot) continue
      const op = String(d.invoice_operation ?? 'CREATE').toUpperCase()
      if (op === 'STORNO') continue
      slot.invoiceCount += 1
    }
  }

  return { byDay, bothMissing: false, fatal: false }
}

/**
 * Home „Tegnapi bolt” — tegnapi OPG + kimenő számla db.
 * null = egyik tábla sem elérhető.
 * Prefer: `home_bolt_day_agg` RPC (migráció 20261037); fallback: raw rows.
 */
export async function getHomeBoltYesterdayKpis(
  supabase: SupabaseClient,
  tenantId: string
): Promise<HomeBoltYesterdayKpis | null> {
  const yesterday = budapestYesterdayYmd()
  const priorWeek = addDaysYmd(yesterday, -7)
  const rangeFrom = addDaysYmd(yesterday, -6)

  const byDay = new Map<
    string,
    { gross: number; count: number; invoiceCount: number }
  >()
  for (let i = 0; i < 7; i++) {
    const ymd = addDaysYmd(rangeFrom, i)
    byDay.set(ymd, { gross: 0, count: 0, invoiceCount: 0 })
  }

  const rpc = await loadBoltDayAggViaRpc(
    supabase,
    tenantId,
    rangeFrom,
    yesterday
  )
  if (!rpc.missing && !rpc.error) {
    for (const row of rpc.rows) {
      const day = String(row.day ?? '').slice(0, 10)
      const slot = byDay.get(day)
      if (!slot) continue
      slot.count = Number(row.receipt_count) || 0
      slot.gross = Number(row.receipt_gross) || 0
      slot.invoiceCount = Number(row.invoice_count) || 0
    }
  } else {
    if (rpc.error && !rpc.missing) {
      console.error('getHomeBoltYesterdayKpis rpc', rpc.error)
    }
    const fallback = await loadBoltDayAggViaRows(
      supabase,
      tenantId,
      rangeFrom,
      yesterday
    )
    if (fallback.bothMissing) return null
    if (fallback.fatal) return null
    for (const [ymd, slot] of fallback.byDay) {
      byDay.set(ymd, slot)
    }
  }

  const last7Days: HomeBoltDayPoint[] = []
  for (let i = 0; i < 7; i++) {
    const ymd = addDaysYmd(rangeFrom, i)
    const slot = byDay.get(ymd) ?? { gross: 0, count: 0, invoiceCount: 0 }
    last7Days.push({
      ymd,
      label: dayLabelShort(ymd),
      gross: slot.gross,
      count: slot.count,
      basket: avgBasket(slot.gross, slot.count),
      invoiceCount: slot.invoiceCount
    })
  }

  const ySlot = byDay.get(yesterday) ?? {
    gross: 0,
    count: 0,
    invoiceCount: 0
  }
  const pSlot = byDay.get(priorWeek) ?? {
    gross: 0,
    count: 0,
    invoiceCount: 0
  }
  const basket = avgBasket(ySlot.gross, ySlot.count)
  const priorBasket = avgBasket(pSlot.gross, pSlot.count)
  const countDeltaPct = formatDeltaPct(ySlot.count, pSlot.count)
  const basketDelta =
    basket != null && priorBasket != null
      ? formatDeltaPct(basket, priorBasket)
      : { pct: null as number | null }
  const invoiceDeltaPct = formatDeltaPct(
    ySlot.invoiceCount,
    pSlot.invoiceCount
  )

  const hasShop = ySlot.count > 0
  const hasInvoice = ySlot.invoiceCount > 0
  const hasAnyData =
    last7Days.some((d) => d.count > 0 || d.invoiceCount > 0) ||
    hasShop ||
    hasInvoice

  return {
    yesterdayYmd: yesterday,
    weekdayLabel: WEEKDAY_LABELS_HU[weekdayIndexMon0(yesterday)] ?? '',
    count: ySlot.count,
    gross: ySlot.gross,
    basket,
    priorWeekYmd: priorWeek,
    priorWeekdayShort: dayLabelShort(priorWeek).split(' ')[0] ?? '',
    priorCount: pSlot.count,
    priorBasket,
    countDelta:
      pSlot.count > 0 || ySlot.count > 0 ? ySlot.count - pSlot.count : null,
    basketDeltaPct: basketDelta.pct,
    invoiceCount: ySlot.invoiceCount,
    priorInvoiceCount: pSlot.invoiceCount,
    invoiceDelta:
      pSlot.invoiceCount > 0 || ySlot.invoiceCount > 0
        ? ySlot.invoiceCount - pSlot.invoiceCount
        : null,
    last7Days,
    verdict: buildBoltVerdict({
      hasShop,
      hasInvoice,
      countPct: countDeltaPct.pct,
      basketPct: basketDelta.pct,
      invoicePct: invoiceDeltaPct.pct
    }),
    hasAnyData
  }
}
