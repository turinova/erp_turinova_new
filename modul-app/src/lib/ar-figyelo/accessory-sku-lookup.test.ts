import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { chunkStrings } from './accessory-sku-lookup'

describe('accessory-sku-lookup', () => {
  it('chunkStrings', () => {
    assert.deepEqual(chunkStrings(['a', 'b', 'c', 'd'], 2), [
      ['a', 'b'],
      ['c', 'd']
    ])
    assert.deepEqual(chunkStrings(['a'], 200), [['a']])
    assert.deepEqual(chunkStrings([], 200), [])
  })
})
