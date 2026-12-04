import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  dekorBase,
  dekorFromLinearName,
  dekorFromMaterialCode,
  dekorKey,
  dekorMatchKind,
  extractBrandHints,
  extractDekorCandidates,
  isSupplierSkuNoise
} from './dekor-key'

describe('dekor-key', () => {
  it('dekorKey strips non-alnum', () => {
    assert.equal(dekorKey('H3702 ST10'), 'H3702ST10')
    assert.equal(dekorKey('121-FS01'), '121FS01')
  })

  it('dekorBase strips ST/FS', () => {
    assert.equal(dekorBase('H3702ST10'), 'H3702')
    assert.equal(dekorBase('121FS01'), '121')
  })

  it('skips ER-FA supplier SKU', () => {
    assert.equal(isSupplierSkuNoise('KASN2040-00006'), true)
    assert.equal(isSupplierSkuNoise('FEGÖ6040-A5706'), true)
    assert.equal(isSupplierSkuNoise('H3702'), false)
  })

  it('Fa-Feri 121 FS01', () => {
    const keys = extractDekorCandidates({
      description: '121 FS01 hideg fehér laminált 2800x2070x18mm(AKCIÓS)',
      productCodes: []
    })
    assert.ok(keys.includes('121FS01'), String(keys))
  })

  it('Fa-Feri 116 SM + 350FS15', () => {
    const a = extractDekorCandidates({
      description: '116 SM Korpusz fehér laminált 2800x2070x16mm',
      productCodes: []
    })
    assert.ok(a.includes('116SM'), String(a))
    const b = extractDekorCandidates({
      description: '350FS15 2800x2070x18mm Kasmír',
      productCodes: []
    })
    assert.ok(b.includes('350FS15'), String(b))
  })

  it('Forest EGGER prefix', () => {
    const keys = extractDekorCandidates({
      description:
        'MUNKALAP EGGER H3702 ST10 TOBACCO PACIFIC WALNUT 4100x600x38mm',
      productCodes: []
    })
    assert.ok(
      keys.includes('H3702ST10') || keys.includes('H3702'),
      String(keys)
    )
  })

  it('ER-FA ignores KASN product code', () => {
    const keys = extractDekorCandidates({
      description: 'U961 st7 2800*2070*18mm bútorlap grafitszürke',
      productCodes: ['FEGÖ6040-A5706']
    })
    assert.ok(keys.includes('U961ST7') || keys.includes('U961'), String(keys))
    assert.ok(!keys.some((k) => k.includes('FEGO') || k.includes('6040')))
  })

  it('extractBrandHints', () => {
    assert.deepEqual(
      extractBrandHints('MUNKALAP EGGER H3702'),
      ['egger']
    )
  })

  it('material code + thickness', () => {
    assert.equal(dekorFromMaterialCode('H3702ST10-18', 18), 'H3702ST10')
  })

  it('linear name before width', () => {
    assert.equal(dekorFromLinearName('H1277-22-1-feher', 22), 'H1277')
  })

  it('dekorMatchKind exact', () => {
    const kind = dekorMatchKind(['H3702ST10', 'H3702'], {
      kind: 'sheet',
      name: 'H3702 ST10 18',
      machineCode: 'H3702ST10',
      thicknessMm: 18
    })
    assert.equal(kind, 'exact')
  })
})
