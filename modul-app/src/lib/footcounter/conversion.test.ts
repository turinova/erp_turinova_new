import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { conversionPct, revenuePerVisit } from './conversion'

describe('belepok conversion helpers', () => {
  it('conversionPct', () => {
    assert.equal(conversionPct(12, 100), 12)
    assert.equal(conversionPct(1, 3), 33.3)
    assert.equal(conversionPct(0, 10), 0)
    assert.equal(conversionPct(5, 0), null)
  })

  it('revenuePerVisit', () => {
    assert.equal(revenuePerVisit(100_000, 40), 2500)
    assert.equal(revenuePerVisit(10, 0), null)
  })

  it('transaction = receipt + invoice framing', () => {
    const receipt = 40
    const invoice = 12
    const entries = 200
    assert.equal(conversionPct(receipt + invoice, entries), 26)
  })
})
