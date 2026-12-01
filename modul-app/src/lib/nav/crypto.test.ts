import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  navPasswordHash,
  navRequestSignature,
  normalizeNavTaxNumber
} from '@/lib/nav/crypto'

describe('nav crypto', () => {
  it('password hash is uppercase SHA-512 hex', () => {
    const h = navPasswordHash('secret')
    assert.equal(h.length, 128)
    assert.equal(h, h.toUpperCase())
  })

  it('signature uses UTC stamp without separators', () => {
    const ts = new Date('2026-12-01T15:30:45.123Z')
    const sig = navRequestSignature('OXabc', ts, 'key')
    assert.equal(sig.length, 128)
    assert.equal(sig, sig.toUpperCase())
  })

  it('tax number keeps first 8 digits', () => {
    assert.equal(normalizeNavTaxNumber('11421386-2-06'), '11421386')
    assert.equal(normalizeNavTaxNumber('HU11421386'), '11421386')
  })
})
