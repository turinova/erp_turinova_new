/**
 * Run: npx tsx --test src/lib/home/bolt-yesterday.test.ts
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildBoltVerdict, lastOpenShopDay } from './bolt-yesterday'

describe('lastOpenShopDay', () => {
  it('vasárnap → előző szombat', () => {
    // 2026-12-06 vasárnap, 2026-12-05 szombat
    assert.equal(lastOpenShopDay('2026-12-06'), '2026-12-05')
  })

  it('szombat / hétköznap változatlan', () => {
    assert.equal(lastOpenShopDay('2026-12-05'), '2026-12-05')
    assert.equal(lastOpenShopDay('2026-12-08'), '2026-12-08')
  })
})

describe('buildBoltVerdict', () => {
  it('empty → null', () => {
    assert.equal(
      buildBoltVerdict({
        hasShop: false,
        hasInvoice: false,
        countPct: null,
        basketPct: null,
        invoicePct: null
      }),
      null
    )
  })

  it('strong day factual', () => {
    assert.equal(
      buildBoltVerdict({
        hasShop: true,
        hasInvoice: true,
        countPct: 10,
        basketPct: 5,
        invoicePct: 20
      }),
      'Több vásárló és több számla, mint múlt héten.'
    )
  })

  it('weak day factual no pep talk', () => {
    assert.equal(
      buildBoltVerdict({
        hasShop: true,
        hasInvoice: false,
        countPct: -15,
        basketPct: -8,
        invoicePct: null
      }),
      'Kevesebb vásárló, mint múlt héten.'
    )
  })

  it('more visitors smaller basket', () => {
    assert.equal(
      buildBoltVerdict({
        hasShop: true,
        hasInvoice: false,
        countPct: 12,
        basketPct: -10,
        invoicePct: null
      }),
      'Több vásárló, kisebb kosár (múlt héthez).'
    )
  })

  it('flat → null', () => {
    assert.equal(
      buildBoltVerdict({
        hasShop: true,
        hasInvoice: true,
        countPct: 1,
        basketPct: -1,
        invoicePct: 0
      }),
      null
    )
  })
})
