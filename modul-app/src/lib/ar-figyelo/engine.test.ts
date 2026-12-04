import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  alignLinearFmVsStrand,
  coerceOwnUomHint,
  deltaPct,
  evaluateInvoiceLine,
  humanizeSkipReason,
  invoiceLookupCodes,
  isNoiseLine,
  lineGroupKey,
  linearProposedPrice,
  matchAccessoryBySku,
  sheetUnitPriceToFtM2
} from './engine'
import { resolveExternalMapCode } from './map-code'
import type { InvoiceLineInput, MaterialRef } from './types'

const sheet: MaterialRef = {
  kind: 'sheet',
  id: 's1',
  name: 'W1000',
  purchasePriceNet: 4820,
  lengthMm: 2800,
  widthMm: 2070,
  stockUnit: null,
  active: true
}

/** Forest / ER-FA munkalap — törzs Ft/m */
const munkalap: MaterialRef = {
  kind: 'linear',
  id: 'l1',
  name: 'Munkalap 4100×600',
  purchasePriceNet: 9800,
  lengthMm: 4100,
  widthMm: 600,
  stockUnit: 'fm',
  active: true
}

function line(partial: Partial<InvoiceLineInput>): InvoiceLineInput {
  return {
    lineIndex: 1,
    description: 'Laptábla',
    quantity: 1,
    unitOfMeasure: 'PIECE',
    unitPriceNet: 27_900,
    lineNetHuf: 27_900,
    productCodes: ['SKU-1'],
    ...partial
  }
}

describe('ar-figyelo engine', () => {
  it('sheet Ft/lap → Ft/m²', () => {
    const area = (2.8 * 2.07)
    const expected = Math.round(27900 / area)
    assert.equal(sheetUnitPriceToFtM2(27900, 2800, 2070), expected)
  })

  it('pending when delta above eps', () => {
    const r = evaluateInvoiceLine({
      line: line({ unitPriceNet: 35_000, lineNetHuf: 35_000 }),
      mapped: sheet
    })
    assert.equal(r.status, 'pending')
    if (r.status === 'pending') {
      assert.ok(r.proposedPriceNet > 0)
      assert.equal(r.priceUnit, 'ft_m2')
    }
  })

  it('skips freight', () => {
    const r = evaluateInvoiceLine({
      line: line({ description: 'Fuvar költség', unitPriceNet: 5000 }),
      mapped: sheet
    })
    assert.equal(r.status, 'skipped_noise')
    if (r.status === 'skipped_noise') {
      assert.equal(r.skipReason, 'noise_keyword')
    }
  })

  it('skips deferred élzáró / vízzáró', () => {
    const r = evaluateInvoiceLine({
      line: line({
        description: 'ABS élzáró 22mm',
        unitPriceNet: 120,
        productCodes: []
      }),
      mapped: null
    })
    assert.equal(r.status, 'skipped_noise')
    if (r.status === 'skipped_noise') {
      assert.equal(r.skipReason, 'deferred_category')
    }
  })

  it('skips user ignore pattern', () => {
    const r = evaluateInvoiceLine({
      line: line({ description: 'Speciális panel X', productCodes: ['PX-9'] }),
      mapped: null,
      ignorePatterns: ['code:px-9']
    })
    assert.equal(r.status, 'skipped_noise')
    if (r.status === 'skipped_noise') {
      assert.equal(r.skipReason, 'user_ignored')
    }
  })

  it('lineGroupKey prefers product code', () => {
    assert.equal(
      lineGroupKey({ description: 'Foo', productCodes: ['ABC'] }),
      'code:abc'
    )
  })

  it('resolveExternalMapCode prefers product code', () => {
    assert.equal(
      resolveExternalMapCode({
        productCodes: ['SKU-9'],
        description: 'Lap'
      }),
      'sku-9'
    )
    assert.equal(
      resolveExternalMapCode({
        productCodes: [],
        description: 'Speciális panel',
        groupKey: 'desc:specialis panel'
      }),
      'desc:specialis panel'
    )
  })

  it('needs_match without map', () => {
    const r = evaluateInvoiceLine({ line: line({}), mapped: null })
    assert.equal(r.status, 'needs_match')
  })

  it('accessory mapped → Ft/db pending', () => {
    const r = evaluateInvoiceLine({
      line: line({
        unitPriceNet: 1250,
        quantity: 4,
        lineNetHuf: 5000,
        productCodes: ['FOREST-99']
      }),
      mapped: {
        kind: 'accessory',
        id: 'a1',
        name: 'Fogantyú',
        purchasePriceNet: 1100,
        lengthMm: null,
        widthMm: null,
        stockUnit: 'db',
        active: true
      }
    })
    assert.equal(r.status, 'pending')
    if (r.status === 'pending') {
      assert.equal(r.proposedPriceNet, 1250)
      assert.equal(r.priceUnit, 'ft_db')
    }
  })

  it('deferred keyword + product code → not noise', () => {
    const noise = isNoiseLine(
      line({
        description: 'HRANIPEX élzáró ABS',
        productCodes: ['SKU-EDGE-1'],
        unitPriceNet: 400
      })
    )
    assert.equal(noise, null)
  })

  it('deferred keyword without code → deferred_category', () => {
    const noise = isNoiseLine(
      line({
        description: 'HRANIPEX élzáró ABS',
        productCodes: [],
        unitPriceNet: 400
      })
    )
    assert.equal(noise, 'deferred_category')
  })

  it('invoiceLookupCodes: VTSZ first + Forest SKU later', () => {
    const codes = invoiceLookupCodes({
      productCodes: ['94039010', '10006634080'],
      description: 'SLIM DUPLAFALÚ FIÓKOLDAL'
    })
    assert.deepEqual(codes, ['94039010', '10006634080'])
  })

  it('invoiceLookupCodes: SKU only in description', () => {
    const codes = invoiceLookupCodes({
      productCodes: [],
      description: '10006634080 SLIM DUPLAFALÚ FIÓKOLDAL DF-A+ 500mm'
    })
    assert.ok(codes.includes('10006634080'))
  })

  it('matchAccessoryBySku skips VTSZ, hits Forest SKU', () => {
    const idx = new Map([['10006634080', 'acc-1']])
    const hit = matchAccessoryBySku(idx, {
      productCodes: ['94039010', '10006634080'],
      description: 'SLIM DUPLAFALÚ'
    })
    assert.ok(hit)
    assert.equal(hit!.accessoryId, 'acc-1')
    assert.equal(hit!.matchedCode, '10006634080')
  })

  it('matchAccessoryBySku from description when codes are VTSZ only', () => {
    const idx = new Map([['10006634080', 'acc-1']])
    const hit = matchAccessoryBySku(idx, {
      productCodes: ['94039010'],
      description: '10006634080 SLIM DUPLAFALÚ FIÓKOLDAL'
    })
    assert.ok(hit)
    assert.equal(hit!.matchedCode, '10006634080')
  })

  it('lineGroupKey prefers Forest-like number over VTSZ', () => {
    assert.equal(
      lineGroupKey({
        description: 'Fiókoldal',
        productCodes: ['94039010', '10006634080']
      }),
      'code:10006634080'
    )
  })

  it('deltaPct', () => {
    assert.equal(deltaPct(100, 106), 6)
    assert.equal(deltaPct(null, 100), null)
  })

  it('humanizeSkipReason', () => {
    assert.match(humanizeSkipReason('sheet_dims_missing'), /méret/i)
    assert.match(humanizeSkipReason('no_map'), /párosítás/i)
    assert.match(humanizeSkipReason('linear_width_missing'), /szélesség/i)
  })

  it('linear fm UOM → Ft/m', () => {
    const r = linearProposedPrice(
      {
        unitPriceNet: 10_500,
        unitOfMeasure: 'fm',
        quantity: 4.1,
        lineNetHuf: 43_050
      },
      munkalap
    )
    assert.ok(!('error' in r))
    if (!('error' in r)) {
      assert.equal(r.unit, 'ft_m')
      assert.equal(r.price, 10_500)
    }
  })

  it('linear tábla/db → Ft/m via length', () => {
    // 45_000 Ft / 4.1 m ≈ 10_976 Ft/m
    const r = linearProposedPrice(
      {
        unitPriceNet: 45_000,
        unitOfMeasure: 'tábla',
        quantity: 1,
        lineNetHuf: 45_000
      },
      munkalap
    )
    assert.ok(!('error' in r))
    if (!('error' in r)) {
      assert.equal(r.unit, 'ft_m')
      assert.equal(r.price, Math.round(45_000 / 4.1))
    }
  })

  it('linear m² → Ft/m via width', () => {
    const areaM2 = (4.1 * 0.6) // 2.46
    const lineNet = 45_000
    const r = linearProposedPrice(
      {
        unitPriceNet: Math.round(lineNet / areaM2),
        unitOfMeasure: 'm2',
        quantity: areaM2,
        lineNetHuf: lineNet
      },
      munkalap
    )
    assert.ok(!('error' in r))
    if (!('error' in r)) {
      assert.equal(r.unit, 'ft_m')
      // fm = m² / W = 2.46 / 0.6 = 4.1; Ft/m = 45000/4.1
      assert.equal(r.price, Math.round(lineNet / 4.1))
    }
  })

  it('linear m² without width → error', () => {
    const r = linearProposedPrice(
      {
        unitPriceNet: 18_000,
        unitOfMeasure: 'm2',
        quantity: 2.5,
        lineNetHuf: 45_000
      },
      { ...munkalap, widthMm: null }
    )
    assert.ok('error' in r)
    if ('error' in r) assert.equal(r.error, 'linear_width_missing')
  })

  it('evaluateInvoiceLine linear pending as ft_m not ft_m2', () => {
    const r = evaluateInvoiceLine({
      line: line({
        description: 'Munkalap 4100×600',
        unitOfMeasure: 'PIECE',
        unitPriceNet: 45_000,
        lineNetHuf: 45_000,
        quantity: 1
      }),
      mapped: munkalap
    })
    assert.equal(r.status, 'pending')
    if (r.status === 'pending') {
      assert.equal(r.priceUnit, 'ft_m')
      assert.equal(r.proposedPriceNet, Math.round(45_000 / 4.1))
    }
  })

  it('coerceOwnUomHint: tört qty → fm, egész → db', () => {
    assert.equal(coerceOwnUomHint('own', 8.2), 'fm')
    assert.equal(coerceOwnUomHint('own', 2), 'db')
    assert.equal(coerceOwnUomHint('fm', 8.2), null)
  })

  it('Forest OWN + 8.2 qty → Ft/m (syncelt OWN sor)', () => {
    const asztal: MaterialRef = {
      kind: 'linear',
      id: 'l2',
      name: 'Asztallap 4100×920',
      purchasePriceNet: 15_000,
      lengthMm: 4100,
      widthMm: 920,
      stockUnit: 'fm',
      active: true
    }
    const r = linearProposedPrice(
      {
        unitPriceNet: 16_918,
        unitOfMeasure: 'OWN',
        quantity: 8.2,
        lineNetHuf: 117_918.46
      },
      asztal
    )
    assert.ok(!('error' in r))
    if (!('error' in r)) {
      assert.equal(r.unit, 'ft_m')
      assert.equal(r.price, Math.round(117_918.46 / 8.2))
    }
  })

  it('SQUARE_METER → m² path not meter', () => {
    const r = linearProposedPrice(
      {
        unitPriceNet: 18_293,
        unitOfMeasure: 'SQUARE_METER',
        quantity: 2.46,
        lineNetHuf: 45_000
      },
      munkalap
    )
    assert.ok(!('error' in r))
    if (!('error' in r)) {
      assert.equal(r.unit, 'ft_m')
      assert.equal(r.price, Math.round(45_000 / 4.1))
    }
  })

  it('humanizeSkipReason includes raw OWN', () => {
    assert.match(
      humanizeSkipReason('linear_uom_mismatch:OWN'),
      /OWN/
    )
  })

  it('alignLinearFmVsStrand: törzs szálár → Ft/m', () => {
    const r = alignLinearFmVsStrand({
      oldPriceNet: Math.round(16_918 * 4.1),
      proposedPriceNet: 16_918,
      lengthMm: 4100,
      priceUnit: 'ft_m'
    })
    assert.equal(r.alignNote, 'aligned_old_strand_to_fm')
    assert.equal(r.oldPriceNet, 16_918)
    assert.equal(r.proposedPriceNet, 16_918)
    assert.equal(r.stillSuspect, false)
  })

  it('alignLinearFmVsStrand: javaslat szálár → Ft/m', () => {
    const r = alignLinearFmVsStrand({
      oldPriceNet: 16_918,
      proposedPriceNet: Math.round(16_918 * 4.1),
      lengthMm: 4100,
      priceUnit: 'ft_m'
    })
    assert.equal(r.alignNote, 'aligned_proposed_strand_to_fm')
    assert.equal(r.proposedPriceNet, 16_918)
  })

  it('alignLinearFmVsStrand ft_db: törzs Ft/m → ×L', () => {
    const r = alignLinearFmVsStrand({
      oldPriceNet: 7_550,
      proposedPriceNet: 29_520,
      lengthMm: 4100,
      priceUnit: 'ft_db'
    })
    assert.equal(r.alignNote, 'aligned_old_fm_to_db')
    assert.equal(r.oldPriceNet, Math.round(7_550 * 4.1))
    assert.equal(r.proposedPriceNet, 29_520)
  })

  it('evaluateInvoiceLine: stock=db anyag is Ft/m-re megy', () => {
    const ftM = 7_550
    const r = evaluateInvoiceLine({
      line: line({
        description: 'Munkalap 4100×600',
        unitOfMeasure: 'OWN',
        quantity: 8.2,
        unitPriceNet: ftM,
        lineNetHuf: ftM * 8.2
      }),
      mapped: {
        kind: 'linear',
        id: 'l-db',
        name: 'Munkalap',
        purchasePriceNet: ftM,
        lengthMm: 4100,
        widthMm: 600,
        stockUnit: 'db', // készlet db, de beszerzés Ft/m
        active: true
      }
    })
    assert.equal(r.status, 'skipped_noise')
    if (r.status === 'skipped_noise') {
      assert.equal(r.priceUnit, 'ft_m')
      assert.equal(r.proposedPriceNet, ftM)
      assert.equal(r.oldPriceNet, ftM)
    }
  })

  it('evaluateInvoiceLine linear: szál törzsár igazítva', () => {
    const ftM = 16_918
    const strandOld = Math.round(ftM * 4.1)
    const r = evaluateInvoiceLine({
      line: line({
        description: 'ASZTALLAP 4100x920',
        unitOfMeasure: 'OWN',
        quantity: 8.2,
        unitPriceNet: ftM,
        lineNetHuf: ftM * 8.2
      }),
      mapped: {
        kind: 'linear',
        id: 'l3',
        name: 'Asztallap',
        purchasePriceNet: strandOld,
        lengthMm: 4100,
        widthMm: 920,
        stockUnit: 'fm',
        active: true
      }
    })
    // igazítás után ~0% → skipped_noise + align note
    assert.equal(r.status, 'skipped_noise')
    if (r.status === 'skipped_noise') {
      assert.equal(r.skipReason, 'aligned_old_strand_to_fm')
      assert.equal(r.proposedPriceNet, ftM)
      assert.equal(r.oldPriceNet, ftM)
    }
  })
})
