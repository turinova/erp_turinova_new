import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  hufUnitPrice,
  invoiceDiscountFactor,
  isDiscountLine,
  isNoiseLine
} from './engine'
import {
  detectArProfile,
  profileKindFromDescription,
  resolveArProfile
} from './profiles'
import type { InvoiceLineInput } from './types'

function line(p: Partial<InvoiceLineInput>): InvoiceLineInput {
  return {
    lineIndex: 1,
    description: 'Egger H1145 ST10 18mm',
    quantity: 1,
    unitOfMeasure: 'db',
    unitPriceNet: 1000,
    lineNetHuf: 1000,
    productCodes: [],
    ...p
  }
}

describe('ar-figyelo v2 rules', () => {
  it('noise: fuvar, kiszállítás, raklap (ékezettel is)', () => {
    assert.equal(isNoiseLine(line({ description: 'Fuvardíj' })), 'noise_keyword')
    assert.equal(isNoiseLine(line({ description: 'Kiszállítás Budapest' })), 'noise_keyword')
    assert.equal(isNoiseLine(line({ description: 'EUR raklap' })), 'noise_keyword')
    assert.equal(isNoiseLine(line({})), null)
  })

  it('discount factor: negatív engedmény sor arányosan', () => {
    const lines = [
      line({ lineIndex: 1, lineNetHuf: 10000 }),
      line({
        lineIndex: 2,
        description: 'Engedmény',
        unitPriceNet: -1000,
        lineNetHuf: -1000
      })
    ]
    assert.equal(isDiscountLine(lines[1]!), true)
    assert.equal(invoiceDiscountFactor(lines), 0.9)
    assert.equal(invoiceDiscountFactor([lines[0]!]), null)
  })

  it('discount factor: gyanús (>50%) engedmény → null', () => {
    const lines = [
      line({ lineNetHuf: 1000 }),
      line({ lineIndex: 2, description: 'Kedvezmény', lineNetHuf: -800, unitPriceNet: -800 })
    ]
    assert.equal(invoiceDiscountFactor(lines), null)
  })

  it('hufUnitPrice: sor nettó HUF / mennyiség (deviza)', () => {
    assert.equal(hufUnitPrice(line({ quantity: 4, unitPriceNet: 10, lineNetHuf: 16000 })), 4000)
    assert.equal(hufUnitPrice(line({ lineNetHuf: null, unitPriceNet: 250 })), 250)
  })

  it('profiles: név alapján felismer, explicit felülír', () => {
    assert.equal(detectArProfile('Forest Hungary Kft.').key, 'forest')
    assert.equal(detectArProfile('Valami Bt.').key, 'generic')
    assert.equal(resolveArProfile({ name: 'Forest Kft', ar_profile: 'generic' }).key, 'generic')
  })

  it('munkalap mindig szálas', () => {
    const p = detectArProfile('Forest Kft')
    assert.equal(profileKindFromDescription(p, 'Munkalap 4100x600x38 K001'), 'linear')
    assert.equal(profileKindFromDescription(p, 'Egger lap 18mm'), null)
  })
})
