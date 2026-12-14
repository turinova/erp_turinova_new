import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  slipFromHitRate,
  slipWithHysteresis
} from './production-machine-slip'

test('slipFromHitRate: n < 8 → 0', () => {
  assert.equal(slipFromHitRate(7, 0), 0)
  assert.equal(slipFromHitRate(0, 0), 0)
})

test('slipFromHitRate: thresholds', () => {
  // 8/10 = 80% → 0
  assert.equal(slipFromHitRate(10, 8), 0)
  // 7/10 = 70% → 1
  assert.equal(slipFromHitRate(10, 7), 1)
  // 5/10 = 50% → 2
  assert.equal(slipFromHitRate(10, 5), 2)
  // 6/10 = 60% boundary: rate < 0.6 is 2, so 0.6 → 1
  assert.equal(slipFromHitRate(10, 6), 1)
  // 7.5% of? 75% boundary: 15/20 = 0.75 → 0 (not < 0.75)
  assert.equal(slipFromHitRate(20, 15), 0)
})

test('slipWithHysteresis: arms immediately', () => {
  assert.equal(slipWithHysteresis([{ sampleN: 10, hits: 7 }]), 1)
  assert.equal(slipWithHysteresis([{ sampleN: 10, hits: 5 }]), 2)
})

test('slipWithHysteresis: stays armed between 75% and 80%', () => {
  assert.equal(
    slipWithHysteresis([
      { sampleN: 10, hits: 7 },
      { sampleN: 20, hits: 15 },
      { sampleN: 20, hits: 15 }
    ]),
    1
  )
})

test('slipWithHysteresis: disarms at ≥ 80%', () => {
  assert.equal(
    slipWithHysteresis([
      { sampleN: 10, hits: 7 },
      { sampleN: 10, hits: 8 }
    ]),
    0
  )
})

test('slipWithHysteresis: 2 → 1 only at ≥ 80%', () => {
  assert.equal(
    slipWithHysteresis([
      { sampleN: 10, hits: 5 },
      { sampleN: 10, hits: 7 }
    ]),
    2
  )
})

test('slipWithHysteresis: small sample resets to 0', () => {
  assert.equal(
    slipWithHysteresis([
      { sampleN: 10, hits: 5 },
      { sampleN: 5, hits: 1 }
    ]),
    0
  )
})
