import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  computeOnlineDiscountGrossAbs,
  estimatePortalFinalGross,
  isPartnerOnlineDiscountFeeComment,
  PARTNER_ONLINE_DISCOUNT_COMMENT,
  partnerOnlineDiscountFromRow,
  type PartnerOnlineDiscountSettings
} from './partner-online-discount'

const off: PartnerOnlineDiscountSettings = {
  enabled: false,
  mode: 'percent',
  percent: null,
  fixedGross: null
}

test('percent 5% on 100000', () => {
  assert.equal(
    computeOnlineDiscountGrossAbs({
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
    computeOnlineDiscountGrossAbs({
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
    computeOnlineDiscountGrossAbs({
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
    computeOnlineDiscountGrossAbs({
      settings: off,
      baseGross: 50_000
    }),
    0
  )
})

test('other credits reduce room for online discount', () => {
  assert.equal(
    computeOnlineDiscountGrossAbs({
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

test('estimatePortalFinalGross', () => {
  assert.equal(
    estimatePortalFinalGross({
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
  assert.equal(
    isPartnerOnlineDiscountFeeComment(PARTNER_ONLINE_DISCOUNT_COMMENT),
    true
  )
  assert.equal(isPartnerOnlineDiscountFeeComment('manual'), false)
  const parsed = partnerOnlineDiscountFromRow({
    online_discount_enabled: true,
    online_discount_mode: 'percent',
    online_discount_percent: 5,
    online_discount_fixed_gross: null
  })
  assert.deepEqual(parsed, {
    enabled: true,
    mode: 'percent',
    percent: 5,
    fixedGross: null
  })
})
