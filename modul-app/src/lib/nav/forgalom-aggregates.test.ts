import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildBoltDrivers, buildHourHeatmap } from './forgalom-aggregates'
import {
  avgBasket,
  cashPct,
  formatDeltaPp,
  medianBasket
} from './forgalom-range'

describe('avgBasket / medianBasket / cashPct / formatDeltaPp', () => {
  it('avgBasket divides gross by count', () => {
    assert.equal(avgBasket(100_000, 4), 25_000)
    assert.equal(avgBasket(10, 0), null)
  })

  it('medianBasket odd and even', () => {
    assert.equal(medianBasket([10, 30, 20]), 20)
    assert.equal(medianBasket([10, 40, 20, 30]), 25)
    assert.equal(medianBasket([]), null)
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
      { receiptGross: 1_200_000, receiptCount: 80, medianBasket: 15_000 },
      { receiptGross: 1_000_000, receiptCount: 70, medianBasket: 14_000 }
    )
    assert.equal(d.verdict, 'both_up')
    assert.match(d.verdictLabel, /Több vásárlás/)
  })

  it('detects basket_up when count drops', () => {
    const d = buildBoltDrivers(
      { receiptGross: 1_100_000, receiptCount: 50, medianBasket: 22_000 },
      { receiptGross: 1_000_000, receiptCount: 70, medianBasket: 14_000 }
    )
    assert.equal(d.verdict, 'basket_up')
  })

  it('no_compare without prior', () => {
    const d = buildBoltDrivers(
      { receiptGross: 100_000, receiptCount: 10, medianBasket: 10_000 },
      null
    )
    assert.equal(d.verdict, 'no_compare')
  })
})

describe('buildHourHeatmap BP hours', () => {
  it('maps summer UTC afternoon into local 17 bucket', () => {
    const rows = buildHourHeatmap([
      {
        // 17:30 CEST
        dts: '2026-07-01T15:30:00.000Z',
        sum_gross: 50_000,
        cnc: '0'
      }
    ])
    const wed = rows.find((r) => r.weekday === 2)
    assert.ok(wed)
    const cell17 = wed!.cells.find((c) => c.hour === 17)
    assert.ok(cell17)
    assert.ok((cell17!.value ?? 0) > 0)
    const cell15 = wed!.cells.find((c) => c.hour === 15)
    assert.equal(cell15?.value ?? 0, 0)
  })
})
