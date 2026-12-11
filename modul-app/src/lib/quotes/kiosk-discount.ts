import type { SupabaseClient } from '@supabase/supabase-js'

import { netFromGross } from '@/lib/fee-types/parse'
import { recalculateQuoteFeeTotals } from '@/lib/quotes/fee-totals'

/** Stabil marker a rendszer által kezelt credit sorhoz. */
export const KIOSK_DISCOUNT_COMMENT = 'system:kiosk_discount'
export const KIOSK_DISCOUNT_NAME = 'Kiosk kedvezmény'

export const KIOSK_DISCOUNT_PERCENT_MIN = 0.01
export const KIOSK_DISCOUNT_PERCENT_MAX = 50

export type KioskDiscountMode = 'percent' | 'fixed_gross'

export type KioskDiscountSettings = {
  enabled: boolean
  mode: KioskDiscountMode
  percent: number | null
  fixedGross: number | null
}

export const DEFAULT_KIOSK_DISCOUNT: KioskDiscountSettings = {
  enabled: false,
  mode: 'percent',
  percent: null,
  fixedGross: null
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function isKioskDiscountFeeComment(
  comment: string | null | undefined
): boolean {
  return (comment ?? '').trim() === KIOSK_DISCOUNT_COMMENT
}

export function parseKioskDiscountMode(
  raw: string | null | undefined
): KioskDiscountMode {
  return raw === 'fixed_gross' ? 'fixed_gross' : 'percent'
}

export function kioskDiscountFromRow(row: {
  kiosk_discount_enabled?: boolean | null
  kiosk_discount_mode?: string | null
  kiosk_discount_percent?: number | string | null
  kiosk_discount_fixed_gross?: number | string | null
} | null): KioskDiscountSettings {
  if (!row) return { ...DEFAULT_KIOSK_DISCOUNT }
  const enabled = Boolean(row.kiosk_discount_enabled)
  const mode = parseKioskDiscountMode(row.kiosk_discount_mode)
  const percentRaw = Number(row.kiosk_discount_percent)
  const fixedRaw = Number(row.kiosk_discount_fixed_gross)
  return {
    enabled,
    mode,
    percent:
      enabled &&
      mode === 'percent' &&
      Number.isFinite(percentRaw) &&
      percentRaw >= KIOSK_DISCOUNT_PERCENT_MIN
        ? percentRaw
        : null,
    fixedGross:
      enabled &&
      mode === 'fixed_gross' &&
      Number.isInteger(fixedRaw) &&
      fixedRaw >= 1
        ? fixedRaw
        : null
  }
}

/**
 * Kedvezmény bruttó abszolút értéke (pozitív), a bázisra capelve.
 * 0 = nincs sor.
 */
export function computeKioskDiscountGrossAbs(input: {
  settings: KioskDiscountSettings
  /** Lapszabászat + termékek (egyéb fee nélkül). */
  baseGross: number
  /** Egyéb fee/credit előjeles összege (system sor nélkül). */
  otherFeesGross?: number
}): number {
  const base = Math.max(0, Math.round(Number(input.baseGross) || 0))
  const other = Number(input.otherFeesGross) || 0
  const room = Math.max(0, Math.round(base + other))
  if (!input.settings.enabled || room <= 0) return 0

  let raw = 0
  if (input.settings.mode === 'percent') {
    const pct = Number(input.settings.percent)
    if (
      !Number.isFinite(pct) ||
      pct < KIOSK_DISCOUNT_PERCENT_MIN ||
      pct > KIOSK_DISCOUNT_PERCENT_MAX
    ) {
      return 0
    }
    raw = Math.round((base * pct) / 100)
  } else {
    const fixed = Number(input.settings.fixedGross)
    if (!Number.isInteger(fixed) || fixed < 1) return 0
    raw = fixed
  }

  return Math.min(raw, room, base)
}

/** Becsült végösszeg kiosk ár / drift checkhez (persist előtt). */
export function estimateKioskFinalGross(input: {
  lapszabaszatGross: number
  accessoriesGross?: number
  otherFeesGross?: number
  settings: KioskDiscountSettings
}): number {
  const laps = Math.round(Number(input.lapszabaszatGross) || 0)
  const acc = Math.round(Number(input.accessoriesGross) || 0)
  const other = Number(input.otherFeesGross) || 0
  const base = laps + acc
  const disc = computeKioskDiscountGrossAbs({
    settings: input.settings,
    baseGross: base,
    otherFeesGross: other
  })
  return Math.max(0, Math.round(base + other - disc))
}

export type ApplyKioskDiscountResult =
  | { ok: true; discountGrossAbs: number; finalTotalGross: number }
  | { ok: false; message: string }

/**
 * Kiosk quote-on tartja a system credit sort a tenant beállítás szerint.
 * Submit: service-role; staff Opti mentés: tenant client.
 */
export async function applyKioskDiscount(input: {
  supabase: SupabaseClient
  tenantId: string
  quoteId: string
  lapszabaszatGross?: number
  settings?: KioskDiscountSettings | null
}): Promise<ApplyKioskDiscountResult> {
  const { supabase, tenantId, quoteId } = input

  const { data: quote, error: quoteError } = await supabase
    .from('quotes')
    .select(
      'id, source, total_gross, accessories_total_gross, deleted_at'
    )
    .eq('id', quoteId)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (quoteError || !quote || quote.deleted_at) {
    return { ok: false, message: 'Az ajánlat nem található.' }
  }
  if (quote.source !== 'kiosk') {
    const recalc = await recalculateQuoteFeeTotals(supabase, tenantId, quoteId)
    if (!recalc.ok) return { ok: false, message: recalc.message }
    return {
      ok: true,
      discountGrossAbs: 0,
      finalTotalGross: recalc.finalTotalGross
    }
  }

  let settings = input.settings ?? null
  if (!settings) {
    const { data: row } = await supabase
      .from('tenant_kiosk_settings')
      .select(
        'kiosk_discount_enabled, kiosk_discount_mode, kiosk_discount_percent, kiosk_discount_fixed_gross'
      )
      .eq('tenant_id', tenantId)
      .maybeSingle()
    settings = kioskDiscountFromRow(row)
  }

  const laps =
    input.lapszabaszatGross != null
      ? Math.round(Number(input.lapszabaszatGross) || 0)
      : Math.round(Number(quote.total_gross) || 0)
  const accessories = Math.round(Number(quote.accessories_total_gross) || 0)
  const baseGross = laps + accessories

  const { data: feeRows, error: feesError } = await supabase
    .from('quote_fees')
    .select('id, comment, gross_price')
    .eq('quote_id', quoteId)
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)

  if (feesError) {
    console.error('applyKioskDiscount fees', feesError.message)
    return { ok: false, message: 'Nem sikerült betölteni a díjakat.' }
  }

  const systemRows = (feeRows ?? []).filter((f) =>
    isKioskDiscountFeeComment(f.comment)
  )
  const otherFeesGross = (feeRows ?? [])
    .filter((f) => !isKioskDiscountFeeComment(f.comment))
    .reduce((s, f) => s + (Number(f.gross_price) || 0), 0)

  const discountAbs = computeKioskDiscountGrossAbs({
    settings,
    baseGross,
    otherFeesGross
  })

  const now = new Date().toISOString()
  const taxPercent = 27

  async function softDeleteIds(ids: string[]) {
    if (ids.length === 0) return
    const { error } = await supabase
      .from('quote_fees')
      .update({ deleted_at: now, updated_at: now })
      .eq('tenant_id', tenantId)
      .eq('quote_id', quoteId)
      .in('id', ids)
      .is('deleted_at', null)
    if (error) {
      console.error('applyKioskDiscount delete', error.message)
      throw new Error(error.message)
    }
  }

  try {
    if (discountAbs <= 0) {
      await softDeleteIds(systemRows.map((r) => r.id as string))
    } else {
      const sign = -1
      const unitPriceGrossAbs = discountAbs
      const unitNetAbs = netFromGross(unitPriceGrossAbs, taxPercent)
      const unitPriceNet = round2(unitNetAbs * sign)
      const lineGross = round2(unitPriceGrossAbs * sign)
      const vatAmount = round2(lineGross - unitPriceNet)

      const keepId = systemRows[0]?.id as string | undefined
      const extras = systemRows.slice(1).map((r) => r.id as string)
      await softDeleteIds(extras)

      if (keepId) {
        const { error } = await supabase
          .from('quote_fees')
          .update({
            kind: 'credit',
            fee_name: KIOSK_DISCOUNT_NAME,
            fee_type_id: null,
            quantity: 1,
            unit_shortform: 'db',
            unit_price_net: unitPriceNet,
            tax_rate_percent: taxPercent,
            vat_amount: vatAmount,
            gross_price: lineGross,
            comment: KIOSK_DISCOUNT_COMMENT,
            updated_at: now
          })
          .eq('id', keepId)
          .eq('tenant_id', tenantId)
          .eq('quote_id', quoteId)
        if (error) throw new Error(error.message)
      } else {
        const { error } = await supabase.from('quote_fees').insert({
          tenant_id: tenantId,
          quote_id: quoteId,
          fee_type_id: null,
          kind: 'credit',
          fee_name: KIOSK_DISCOUNT_NAME,
          quantity: 1,
          unit_id: null,
          unit_shortform: 'db',
          unit_price_net: unitPriceNet,
          tax_rate_percent: taxPercent,
          vat_amount: vatAmount,
          gross_price: lineGross,
          comment: KIOSK_DISCOUNT_COMMENT
        })
        if (error) throw new Error(error.message)
      }
    }
  } catch (err) {
    console.error('applyKioskDiscount upsert', err)
    return { ok: false, message: 'Nem sikerült frissíteni a Kiosk kedvezményt.' }
  }

  const recalc = await recalculateQuoteFeeTotals(supabase, tenantId, quoteId)
  if (!recalc.ok) return { ok: false, message: recalc.message }

  return {
    ok: true,
    discountGrossAbs: discountAbs,
    finalTotalGross: recalc.finalTotalGross
  }
}

/** Persist után: kiosk quote-okon sync + totals. */
export async function syncKioskDiscountAfterOptiPersist(input: {
  supabase: SupabaseClient
  tenantId: string
  quoteId: string
  source: string | null | undefined
  lapszabaszatGross: number
}): Promise<{ ok: true } | { ok: false; message: string }> {
  if (input.source !== 'kiosk') {
    return { ok: true }
  }
  const applied = await applyKioskDiscount({
    supabase: input.supabase,
    tenantId: input.tenantId,
    quoteId: input.quoteId,
    lapszabaszatGross: input.lapszabaszatGross
  })
  if (!applied.ok) return applied
  return { ok: true }
}
