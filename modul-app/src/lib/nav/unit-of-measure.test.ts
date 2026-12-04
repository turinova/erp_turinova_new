import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { resolveNavUnitOfMeasure } from './unit-of-measure'

describe('resolveNavUnitOfMeasure', () => {
  it('OWN → unitOfMeasureOwn', () => {
    assert.equal(resolveNavUnitOfMeasure('OWN', 'fm'), 'fm')
    assert.equal(resolveNavUnitOfMeasure('own', 'tábla'), 'tábla')
  })

  it('OWN without own → OWN fallback', () => {
    assert.equal(resolveNavUnitOfMeasure('OWN', null), 'OWN')
    assert.equal(resolveNavUnitOfMeasure('OWN', ''), 'OWN')
  })

  it('standard enum kept', () => {
    assert.equal(resolveNavUnitOfMeasure('PIECE', 'db'), 'PIECE')
    assert.equal(resolveNavUnitOfMeasure('METER', null), 'METER')
    assert.equal(resolveNavUnitOfMeasure('SQUARE_METER', 'nm'), 'SQUARE_METER')
  })

  it('empty std → own', () => {
    assert.equal(resolveNavUnitOfMeasure(null, 'db'), 'db')
    assert.equal(resolveNavUnitOfMeasure('', 'm2'), 'm2')
  })

  it('both empty → null', () => {
    assert.equal(resolveNavUnitOfMeasure(null, null), null)
  })
})
