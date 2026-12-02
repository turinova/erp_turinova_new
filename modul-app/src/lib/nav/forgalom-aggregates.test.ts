import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildBoltDrivers } from './forgalom-aggregates'
import { avgBasket, cashPct, formatDeltaPp } from './forgalom-range'

describe('avgBasket / cashPct / formatDeltaPp', () => {
  it('avgBasket divides gross by count', () => {
    assert.equal(avgBasket(100_000, 4), 25_000)
    assert.equal(avgBasket(10, 0), null)
  })

  it('cashPct rounds KP share', () => {
    assert.equal(cashPct(50, 50), 50)
    assert.equal(cashPct(0, 0), null)
  })

  it('formatDeltaPp uses percentage points', () => {
    assert.deepEqual(formatDeltaPp(49, 52), {
      pp: -3,
      label: '-3 pp vs előző időszak'
    })
  })
})

describe('buildBoltDrivers', () => {
  it('detects both_up', () => {
    const d = buildBoltDrivers(
      { receiptGross: 1_200_000, receiptCount: 80 },
      { receiptGross: 1_000_000, receiptCount: 70 }
    )
    assert.equal(d.verdict, 'both_up')
    assert.match(d.verdictLabel, /Több vásárlás/)
  })

  it('detects basket_up when count drops', () => {
    const d = buildBoltDrivers(
      { receiptGross: 1_100_000, receiptCount: 50 },
      { receiptGross: 1_000_000, receiptCount: 70 }
    )
    assert.equal(d.verdict, 'basket_up')
  })

  it('no_compare without prior', () => {
    const d = buildBoltDrivers(
      { receiptGross: 100_000, receiptCount: 10 },
      null
    )
    assert.equal(d.verdict, 'no_compare')
  })
})
