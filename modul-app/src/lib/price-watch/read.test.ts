import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { convertToMasterPrice } from './convert'
import { detectPresetKey, getPresetRules } from './rules'
import { readInvoiceLine } from './read'
import type { RawInvoiceLine } from './types'

function line(p: Partial<RawInvoiceLine> & { description: string }): RawInvoiceLine {
  return {
    lineIndex: 1,
    quantity: 1,
    unitOfMeasure: 'PIECE',
    unitOfMeasureOwn: null,
    unitPriceNet: 10000,
    lineNetHuf: 10000,
    productCodes: [],
    ...p
  }
}

describe('price-watch presets', () => {
  it('detects Forest / Fa-Feri / ER-FA by name', () => {
    assert.equal(detectPresetKey('FOREST HUNGARY KFT.'), 'forest')
    assert.equal(detectPresetKey('Fa-Feri Kft.'), 'fafer')
    assert.equal(detectPresetKey('ER-FA 2000 Faipari Kft.'), 'erfa')
    assert.equal(detectPresetKey('Valami Bt.'), 'generic')
  })
})

describe('Forest reader', () => {
  const rules = getPresetRules('forest')

  it('bútorlap PIECE → sheet + product code key', () => {
    const r = readInvoiceLine(
      line({
        description: 'BÚTORLAP EGGER UNI U705 ST9 ANGORA SZÜRKE 2800x2070x18mm',
        unitOfMeasure: 'PIECE',
        unitPriceNet: 24197,
        lineNetHuf: 24197,
        productCodes: ['20010705180']
      }),
      rules
    )
    assert.equal(r.skip, null)
    if (r.skip) return
    assert.equal(r.kind, 'sheet')
    assert.equal(r.unit, 'sheet')
    assert.equal(r.key, '20010705180')
    assert.ok(r.decor)
  })

  it('PerfectSense tábla → sheet', () => {
    const r = readInvoiceLine(
      line({
        description:
          'PERFECTSENSE SZUPERMATT UNI U702 PM_ST9 MATT KASMÍR SZÜRKE 2800x2070x19mm',
        unitOfMeasure: 'PIECE',
        unitPriceNet: 45000,
        lineNetHuf: 45000,
        productCodes: ['20110702190']
      }),
      rules
    )
    assert.equal(r.skip, null)
    if (r.skip) return
    assert.equal(r.kind, 'sheet')
    assert.equal(r.key, '20110702190')
  })

  it('munkalap → skip (sheetOnly v1)', () => {
    const r = readInvoiceLine(
      line({
        description: 'MUNKALAP EGGER W1000 ST76 PREMIUM WHITE 4100x600x38mm',
        quantity: 4.1,
        unitOfMeasure: 'OWN',
        unitOfMeasureOwn: 'LINEAR_METER',
        unitPriceNet: 7200,
        lineNetHuf: 29520,
        productCodes: ['10012553390']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })

  it('[T] töredék → fragment', () => {
    const r = readInvoiceLine(
      line({
        description: '[T] MUNKALAP EGGER H1277 ST9 LIGHT LAKELAND ACACIA',
        productCodes: ['VK10012554170']
      }),
      rules
    )
    assert.equal(r.skip, 'fragment')
  })

  it('munkalap vasalás → not_board', () => {
    const r = readInvoiceLine(
      line({
        description: 'MUNKALAP VASALÁS 50316 FORDÍTÓ 38-as ELOXÁLT',
        productCodes: ['10013301710']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })

  it('fali panel profil → skip', () => {
    const r = readInvoiceLine(
      line({
        description:
          'FALI PANEL ALLEGRO TENGERKÉK (UNI TM0152) KEZDŐ PROFIL 2750x35x18MM',
        unitOfMeasure: 'PIECE',
        unitPriceNet: 1000,
        lineNetHuf: 1000,
        productCodes: ['10000673035']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })

  it('laminát tábla 0,8 mm → skip', () => {
    const r = readInvoiceLine(
      line({
        description:
          'LAMINÁT TÁBLA H3331 ST10 NATURAL NEBRASKA OAK 2800x1310x0,8mm',
        unitOfMeasure: 'PIECE',
        unitPriceNet: 5000,
        lineNetHuf: 5000,
        productCodes: ['10011330430']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })
})

describe('Fa-Feri reader', () => {
  const rules = getPresetRules('fafer')

  it('tábla: dekor+méret kulcs, VTSZ figyelmen kívül', () => {
    const r = readInvoiceLine(
      line({
        description: '121 FS01 hideg fehér laminált 2800x2070x18mm(AKCIÓS)',
        quantity: 52,
        unitOfMeasure: 'PIECE',
        unitOfMeasureOwn: 'db',
        unitPriceNet: 13000,
        lineNetHuf: 676000,
        productCodes: ['44101130']
      }),
      rules
    )
    assert.equal(r.skip, null)
    if (r.skip) return
    assert.equal(r.kind, 'sheet')
    assert.equal(r.unit, 'sheet')
    assert.match(r.key, /121FS01\|2800x2070x18/i)
  })

  it('munkalap 4100 → skip (v1: csak táblás)', () => {
    const r = readInvoiceLine(
      line({
        description: 'K2885CN MUNKALAP 4100X600X38MM',
        unitOfMeasure: 'PIECE',
        unitOfMeasureOwn: 'db',
        unitPriceNet: 27255,
        lineNetHuf: 27255,
        productCodes: ['ÚJ!', '44101150']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })

  it('lerakási díj → service', () => {
    const r = readInvoiceLine(
      line({ description: 'LERAKÁSI DÍJ', productCodes: [] }),
      rules
    )
    assert.equal(r.skip, 'service')
  })

  it('rendeltetési lap → not_board', () => {
    const r = readInvoiceLine(
      line({
        description: 'RENDELTETÉSI LAP 2,5MM-30MM-IG FAFORGÁCS-HDF-MDF',
        productCodes: ['44101130']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })
})

describe('ER-FA reader', () => {
  const rules = getPresetRules('erfa')

  it('bútorlap tbl → sheet + kód kulcs (pont levágva)', () => {
    const r = readInvoiceLine(
      line({
        description: 'H1277 st9 2800*2070*18mm bútorlap Lakeland világos akác',
        unitOfMeasure: 'OWN',
        unitOfMeasureOwn: 'tbl',
        unitPriceNet: 21386.82,
        lineNetHuf: 21386.82,
        productCodes: ['FEGÖ6040-A0015']
      }),
      rules
    )
    assert.equal(r.skip, null)
    if (r.skip) return
    assert.equal(r.kind, 'sheet')
    assert.equal(r.unit, 'sheet')
    assert.equal(r.key, 'FEGÖ6040-A0015')
  })

  it('munkalap FM → skip (sheetOnly v1)', () => {
    const r = readInvoiceLine(
      line({
        description: 'F017 ps80 4100*600*28mm munkalap Szibériai márvány NEOTOP',
        quantity: 8.2,
        unitOfMeasure: 'OWN',
        unitOfMeasureOwn: 'FM',
        unitPriceNet: 5623.9562,
        lineNetHuf: 46116.44,
        productCodes: ['KASN2220-12816']
      }),
      rules
    )
    assert.equal(r.skip, 'not_board')
  })

  it('U961 TBL OWN kód → sheet', () => {
    const r = readInvoiceLine(
      line({
        description: 'U961 st7 2800*2070*18mm bútorlap',
        unitOfMeasure: 'OWN',
        unitOfMeasureOwn: 'tbl',
        unitPriceNet: 15917,
        lineNetHuf: 15917,
        productCodes: ['FEGÖ6040-A5706']
      }),
      rules
    )
    assert.equal(r.skip, null)
    if (r.skip) return
    assert.equal(r.kind, 'sheet')
    assert.equal(r.key, 'FEGÖ6040-A5706')
  })

  it('táblás db = szabott darab → cut_piece', () => {
    const r = readInvoiceLine(
      line({
        description: 'A832 ps17 mahagóni 2800*2070*18 bútorlap fa erezett',
        unitOfMeasure: 'PIECE',
        unitOfMeasureOwn: 'db',
        unitPriceNet: 682.8262,
        lineNetHuf: 5462.61,
        productCodes: ['KASN2040-00009.']
      }),
      rules
    )
    assert.equal(r.skip, 'cut_piece')
  })

  it('terítőjárat → service', () => {
    const r = readInvoiceLine(
      line({
        description: 'Terítőjárat fuvardíja',
        unitOfMeasure: 'OWN',
        unitOfMeasureOwn: 'db',
        productCodes: ['SZAC5280-17054']
      }),
      rules
    )
    assert.equal(r.skip, 'service')
  })
})

describe('convert', () => {
  it('tábla → Ft/m²', () => {
    const c = convertToMasterPrice({
      kind: 'sheet',
      unit: 'sheet',
      unitPriceHuf: 24197,
      material: { lengthMm: 2800, widthMm: 2070 }
    })
    assert.equal(c.ok, true)
    if (!c.ok) return
    assert.equal(c.priceUnit, 'ft_m2')
    assert.ok(Math.abs(c.pricePerUnit - 24197 / (2.8 * 2.07)) < 0.1)
  })

  it('szál db → Ft/m', () => {
    const c = convertToMasterPrice({
      kind: 'linear',
      unit: 'strand',
      unitPriceHuf: 27255,
      material: { lengthMm: 4100, widthMm: 600 }
    })
    assert.equal(c.ok, true)
    if (!c.ok) return
    assert.equal(c.priceUnit, 'ft_m')
    assert.ok(Math.abs(c.pricePerUnit - 27255 / 4.1) < 0.1)
  })

  it('fm → Ft/m közvetlenül', () => {
    const c = convertToMasterPrice({
      kind: 'linear',
      unit: 'fm',
      unitPriceHuf: 7200,
      material: { lengthMm: 4100, widthMm: 600 }
    })
    assert.equal(c.ok, true)
    if (!c.ok) return
    assert.equal(c.pricePerUnit, 7200)
  })
})
