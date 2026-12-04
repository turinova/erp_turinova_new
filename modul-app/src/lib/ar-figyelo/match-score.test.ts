import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseDimsFromDescription } from './dims-parse'
import { rankMaterials, scoreMaterialMatch } from './match-score'

const sheet = {
  id: 's1',
  kind: 'sheet' as const,
  name: 'H3702 ST10 Fehér',
  machineCode: 'H3702ST10',
  lengthMm: 2800,
  widthMm: 2070,
  thicknessMm: 18,
  manufacturerName: 'Egger'
}

const sheetSwap = {
  ...sheet,
  id: 's2',
  lengthMm: 2070,
  widthMm: 2800
}

describe('match-score', () => {
  it('dekor + vastagság → magas certainty', () => {
    const desc = 'Egger H3702 ST10 18mm 2800x2070 bútorlap'
    const dims = parseDimsFromDescription(desc)
    const { confidence, reason } = scoreMaterialMatch({
      description: desc,
      productCodes: [],
      dims,
      material: sheet
    })
    assert.ok(confidence >= 0.85, String(confidence))
    assert.match(reason, /dekor|vastagság/i)
  })

  it('product code W1000', () => {
    const dims = parseDimsFromDescription('W1000 18mm 2800x2070')
    const { confidence } = scoreMaterialMatch({
      description: 'W1000 18mm 2800x2070',
      productCodes: ['W1000'],
      dims,
      material: {
        ...sheet,
        name: 'W1000 Fehér',
        machineCode: 'W1000'
      }
    })
    assert.ok(confidence >= 0.85, String(confidence))
  })

  it('L×W oldalcsere OK', () => {
    const dims = parseDimsFromDescription('H3702 18mm 2800×2070 tábla')
    const a = scoreMaterialMatch({
      description: 'H3702 18mm 2800×2070 tábla',
      productCodes: [],
      dims,
      material: sheet
    })
    const b = scoreMaterialMatch({
      description: 'H3702 18mm 2800×2070 tábla',
      productCodes: [],
      dims,
      material: sheetSwap
    })
    assert.ok(Math.abs(a.confidence - b.confidence) < 0.05)
    assert.ok(a.confidence >= 0.7)
  })

  it('accessory exact SKU → ≥0.95', () => {
    const dims = parseDimsFromDescription('Fogantyú króm')
    const { confidence, reason } = scoreMaterialMatch({
      description: 'Fogantyú króm',
      productCodes: ['FR-7788'],
      dims,
      material: {
        id: 'a1',
        kind: 'accessory',
        name: 'Fogantyú króm 128',
        sku: 'FR-7788',
        machineCode: 'FR-7788',
        lengthMm: null,
        widthMm: null,
        thicknessMm: null,
        manufacturerName: 'Forest'
      }
    })
    assert.ok(confidence >= 0.95, String(confidence))
    assert.match(reason, /SKU/i)
  })

  it('rank filters weak', () => {
    const dims = parseDimsFromDescription('teljesen más dolog')
    const ranked = rankMaterials(
      { description: 'teljesen más dolog', productCodes: [], dims },
      [
        {
          id: 'x',
          kind: 'linear',
          name: 'XYZ profil',
          machineCode: null,
          lengthMm: 2800,
          widthMm: 40,
          thicknessMm: 2,
          manufacturerName: null
        }
      ]
    )
    assert.equal(ranked.length, 0)
  })
})
