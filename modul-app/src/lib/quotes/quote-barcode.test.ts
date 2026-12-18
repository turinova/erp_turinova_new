import { describe, expect, it } from 'vitest'

import {
  canEditKorpuszBarcode,
  isKorpuszBarcode,
  isTurinovaBarcode,
  korpuszBarcodeWarning,
  quoteBarcodeKind,
  shouldClearBarcodeOnUnassign,
  validateKorpuszBarcode
} from '@/lib/quotes/quote-barcode'

describe('quote-barcode', () => {
  it('felismeri R-T / R-B', () => {
    expect(isTurinovaBarcode('R-T12')).toBe(true)
    expect(isKorpuszBarcode('R-B29492')).toBe(true)
    expect(quoteBarcodeKind('')).toBe('empty')
    expect(quoteBarcodeKind('XYZ')).toBe('other')
  })

  it('Korpusz: R-B + 5 számjegy; R-T kézzel tilos', () => {
    expect(validateKorpuszBarcode('R-B29492').ok).toBe(true)
    expect(validateKorpuszBarcode('r-b29492').ok).toBe(true)
    expect(validateKorpuszBarcode('R-B2949').ok).toBe(false)
    expect(validateKorpuszBarcode('R-T1').ok).toBe(false)
    expect(validateKorpuszBarcode('R-T00001').ok).toBe(false)
    const rt = validateKorpuszBarcode('R-T00002')
    expect(rt.ok).toBe(false)
    if (!rt.ok) expect(rt.message).toMatch(/kézzel/)
  })

  it('soft warning eltérésnél', () => {
    expect(korpuszBarcodeWarning('R-B29492')).toBeNull()
    expect(korpuszBarcodeWarning('R-B12')).toMatch(/5 számjegy/)
    expect(korpuszBarcodeWarning('29492')).toMatch(/R-B/)
  })

  it('clear: R-T soha, R-B csak kiadás nélkül', () => {
    expect(
      shouldClearBarcodeOnUnassign({ barcode: 'R-T1', maxKiadas: 0 })
    ).toBe(false)
    expect(
      shouldClearBarcodeOnUnassign({ barcode: 'R-T1', maxKiadas: 3 })
    ).toBe(false)
    expect(
      shouldClearBarcodeOnUnassign({ barcode: 'R-B29492', maxKiadas: 0 })
    ).toBe(true)
    expect(
      shouldClearBarcodeOnUnassign({ barcode: 'R-B29492', maxKiadas: 1 })
    ).toBe(false)
  })

  it('R-B szerkesztés kapuja', () => {
    expect(canEditKorpuszBarcode(0)).toBe(true)
    expect(canEditKorpuszBarcode(1)).toBe(false)
  })
})
