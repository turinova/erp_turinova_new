import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  computeKioskDiscountGrossAbs,
  estimateKioskFinalGross,
  isKioskDiscountFeeComment,
  KIOSK_DISCOUNT_COMMENT,
  kioskDiscountFromRow,
  type KioskDiscountSettings
} from './kiosk-discount'

const off: KioskDiscountSettings = {
  enabled: false,
  mode: 'percent',
  percent: null,
  fixedGross: null
}

test('percent 5% on 100000', () => {
  assert.equal(
    computeKioskDiscountGrossAbs({
      settings: {
        enabled: true,
        mode: 'percent',
        percent: 5,
        fixedGross: null
      },
      baseGross: 100_000
    }),
    5_000
  )
})

test('fixed 1000 capped by base', () => {
  assert.equal(
    computeKioskDiscountGrossAbs({
      settings: {
        enabled: true,
        mode: 'fixed_gross',
        percent: null,
        fixedGross: 1000
      },
      baseGross: 800
    }),
    800
  )
})

test('disabled or zero base → 0', () => {
  assert.equal(
    computeKioskDiscountGrossAbs({
      settings: {
        enabled: true,
        mode: 'percent',
        percent: 5,
        fixedGross: null
      },
      baseGross: 0
    }),
    0
  )
  assert.equal(
    computeKioskDiscountGrossAbs({
      settings: off,
      baseGross: 50_000
    }),
    0
  )
})

test('other credits reduce room for kiosk discount', () => {
  assert.equal(
    computeKioskDiscountGrossAbs({
      settings: {
        enabled: true,
        mode: 'fixed_gross',
        percent: null,
        fixedGross: 10_000
      },
      baseGross: 20_000,
      otherFeesGross: -15_000
    }),
    5_000
  )
})

test('estimateKioskFinalGross', () => {
  assert.equal(
    estimateKioskFinalGross({
      lapszabaszatGross: 100_000,
      accessoriesGross: 0,
      otherFeesGross: 2_000,
      settings: {
        enabled: true,
        mode: 'percent',
        percent: 5,
        fixedGross: null
      }
    }),
    97_000
  )
})

test('marker + parse row', () => {
  assert.equal(isKioskDiscountFeeComment(KIOSK_DISCOUNT_COMMENT), true)
  assert.equal(isKioskDiscountFeeComment('manual'), false)
  const parsed = kioskDiscountFromRow({
    kiosk_discount_enabled: true,
    kiosk_discount_mode: 'percent',
    kiosk_discount_percent: 5,
    kiosk_discount_fixed_gross: null
  })
  assert.deepEqual(parsed, {
    enabled: true,
    mode: 'percent',
    percent: 5,
    fixedGross: null
  })
})
