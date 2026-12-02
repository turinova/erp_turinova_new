import type { SupabaseClient } from '@supabase/supabase-js'

import { budapestTodayYmd, budapestYesterdayYmd } from '@/lib/home/date'

/** Egy nap NAV eladás: OPG nyugta + kimenő számla. */
export type BelepokSalesDay = {
  ymd: string
  receiptCount: number
  receiptGross: number
  invoiceCount: number
  /** nyugta + számla (konverzió számláló) */
  transactionCount: number
}

export type BelepokConversionBundle = {
  available: boolean
  /** Hónap napok (ma nélkül — OPG T+1). */
  byDay: Map<string, BelepokSalesDay>
}

export function conversionPct(
  purchases: number,
  entries: number
): number | null {
  if (entries <= 0) return null
  return Math.round((purchases / entries) * 1000) / 10
}

export function revenuePerVisit(
  gross: number,
  entries: number
): number | null {
  if (entries <= 0) return null
  return Math.round(gross / entries)
}

function mapSalesRow(row: {
  day: string
  receipt_count: number | string | null
  receipt_gross: number | string | null
  invoice_count?: number | string | null
}): BelepokSalesDay {
  const receiptCount = Number(row.receipt_count) || 0
  const invoiceCount = Number(row.invoice_count) || 0
  return {
    ymd: String(row.day ?? '').slice(0, 10),
    receiptCount,
    receiptGross: Number(row.receipt_gross) || 0,
    invoiceCount,
    transactionCount: receiptCount + invoiceCount
  }
}

async function loadDayAgg(
  supabase: SupabaseClient,
  tenantId: string,
  fromYmd: string,
  toYmd: string
): Promise<{ days: BelepokSalesDay[]; available: boolean }> {
  const { data, error } = await supabase.rpc('home_bolt_day_agg', {
    p_tenant_id: tenantId,
    p_from: fromYmd,
    p_to: toYmd
  })

  if (error) {
    const missing = /home_bolt_day_agg|schema cache|does not exist|function/i.test(
      error.message || ''
    )
    if (!missing) console.error('belepok loadDayAgg', error.message)
    return { days: [], available: !missing }
  }

  const days = ((data ?? []) as Array<{
    day: string
    receipt_count: number | string | null
    receipt_gross: number | string | null
    invoice_count: number | string | null
  }>).map(mapSalesRow)

  return { days, available: true }
}

/**
 * Havi belépő↔NAV konverzió napokra.
 * Tranzakció = OPG nyugta + kimenő számla. Ma kimarad (OPG T+1).
 */
export async function getBelepokConversionBundle(
  supabase: SupabaseClient,
  tenantId: string,
  monthFromYmd: string,
  monthToYmd: string
): Promise<BelepokConversionBundle> {
  const today = budapestTodayYmd()
  const yesterday = budapestYesterdayYmd()
  const closedTo = yesterday < monthToYmd ? yesterday : monthToYmd

  if (closedTo < monthFromYmd) {
    return { available: false, byDay: new Map() }
  }

  const dayRes = await loadDayAgg(
    supabase,
    tenantId,
    monthFromYmd,
    closedTo
  )

  if (!dayRes.available) {
    return { available: false, byDay: new Map() }
  }

  const byDay = new Map<string, BelepokSalesDay>()
  for (const d of dayRes.days) {
    if (d.ymd && d.ymd < today) byDay.set(d.ymd, d)
  }
  byDay.delete(today)

  return { available: true, byDay }
}
