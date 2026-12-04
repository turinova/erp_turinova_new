import type { InvoiceUnit, MaterialKind, PriceUnit } from '@/lib/price-watch/types'

export type MaterialDims = {
  lengthMm: number
  widthMm: number
  /** Szálasnál a hossz m-ben = lengthMm/1000. */
}

export type ConvertOk = {
  ok: true
  pricePerUnit: number
  priceUnit: PriceUnit
}

export type ConvertErr = {
  ok: false
  reason: 'missing_dims' | 'bad_area' | 'kind_unit_mismatch'
}

/**
 * Számla egységár → törzs egység (táblás: Ft/m², szálas: Ft/m).
 * A méreteket a párosított törzsből adjuk (nem a számlából).
 */
export function convertToMasterPrice(input: {
  kind: MaterialKind
  unit: InvoiceUnit
  unitPriceHuf: number
  material: MaterialDims
}): ConvertOk | ConvertErr {
  const price = input.unitPriceHuf
  if (!(price > 0)) {
    return { ok: false, reason: 'bad_area' }
  }

  if (input.kind === 'sheet') {
    if (input.unit === 'm2') {
      return { ok: true, pricePerUnit: round2(price), priceUnit: 'ft_m2' }
    }
    if (input.unit !== 'sheet') {
      return { ok: false, reason: 'kind_unit_mismatch' }
    }
    const area =
      (input.material.lengthMm * input.material.widthMm) / 1_000_000
    if (!(area > 0.1)) return { ok: false, reason: 'bad_area' }
    return { ok: true, pricePerUnit: round2(price / area), priceUnit: 'ft_m2' }
  }

  // linear → Ft/m
  if (input.unit === 'fm') {
    return { ok: true, pricePerUnit: round2(price), priceUnit: 'ft_m' }
  }
  if (input.unit === 'strand') {
    const meters = input.material.lengthMm / 1000
    if (!(meters > 0.1)) return { ok: false, reason: 'missing_dims' }
    return { ok: true, pricePerUnit: round2(price / meters), priceUnit: 'ft_m' }
  }
  return { ok: false, reason: 'kind_unit_mismatch' }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function deltaPct(oldPrice: number | null, newPrice: number): number | null {
  if (oldPrice == null || !(oldPrice > 0)) return null
  return Math.round(((newPrice - oldPrice) / oldPrice) * 1000) / 10
}
