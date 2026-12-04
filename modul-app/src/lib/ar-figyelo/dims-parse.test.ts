import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { formatParsedDims, parseDimsFromDescription } from './dims-parse'

describe('parseDimsFromDescription', () => {
  it('tábla mm × mm + vastagság', () => {
    const d = parseDimsFromDescription(
      'Egger W1000 Fehér 18mm 2800x2070 bútorlap'
    )
    assert.equal(d.thicknessMm, 18)
    assert.equal(d.lengthMm, 2800)
    assert.equal(d.widthMm, 2070)
    assert.equal(d.kindHint, 'sheet')
  })

  it('ER-FA 2800*2070*18 csillag', () => {
    const d = parseDimsFromDescription(
      'A817 ps11 csoki tölgy 2800*2070*18 bútorlap gyöngy prégelt'
    )
    assert.equal(d.thicknessMm, 18)
    assert.equal(d.lengthMm, 2800)
    assert.equal(d.widthMm, 2070)
    assert.equal(d.kindHint, 'sheet')
  })

  it('Fa-Feri 2800x2070x18mm', () => {
    const d = parseDimsFromDescription(
      '121 FS01 hideg fehér laminált 2800x2070x18mm(AKCIÓS)'
    )
    assert.equal(d.thicknessMm, 18)
    assert.equal(d.lengthMm, 2800)
    assert.equal(d.widthMm, 2070)
  })

  it('Forest munkalap → linear', () => {
    const d = parseDimsFromDescription(
      'MUNKALAP EGGER H3702 ST10 TOBACCO PACIFIC WALNUT 4100x600x38mm'
    )
    assert.equal(d.thicknessMm, 38)
    assert.equal(d.lengthMm, 4100)
    assert.equal(d.widthMm, 600)
    assert.equal(d.kindHint, 'linear')
  })

  it('tábla méteres méret', () => {
    const d = parseDimsFromDescription('HDF 3 mm 2,8x2,07 m')
    assert.equal(d.thicknessMm, 3)
    assert.equal(d.lengthMm, 2800)
    assert.equal(d.widthMm, 2070)
  })

  it('linear profil 22x1', () => {
    const d = parseDimsFromDescription('ABS élzáró 22x1 mm fehér')
    assert.equal(d.widthMm, 22)
    assert.equal(d.thicknessMm, 1)
  })

  it('d18 vastagság', () => {
    const d = parseDimsFromDescription('Forgácslap d18 természetes')
    assert.equal(d.thicknessMm, 18)
  })

  it('formatParsedDims', () => {
    assert.equal(
      formatParsedDims({
        thicknessMm: 18,
        lengthMm: 2800,
        widthMm: 2070,
        tokens: [],
        kindHint: 'sheet'
      }),
      '18 mm · 2800×2070'
    )
  })
})
