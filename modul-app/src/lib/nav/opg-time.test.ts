import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  budapestDayEndInclusiveIso,
  budapestDayRangeIso,
  budapestHour,
  budapestYmd
} from './opg-time'

describe('budapestYmd / budapestHour', () => {
  it('summer local DTS keeps local hour', () => {
    assert.equal(budapestYmd('2026-07-01T17:30:00+02:00'), '2026-07-01')
    assert.equal(budapestHour('2026-07-01T17:30:00+02:00'), 17)
  })

  it('summer UTC string maps to BP hour 17', () => {
    // 17:30 CEST = 15:30 UTC
    assert.equal(budapestYmd('2026-07-01T15:30:00.000Z'), '2026-07-01')
    assert.equal(budapestHour('2026-07-01T15:30:00.000Z'), 17)
  })

  it('winter local / UTC', () => {
    assert.equal(budapestHour('2026-01-15T17:30:00+01:00'), 17)
    assert.equal(budapestHour('2026-01-15T16:30:00.000Z'), 17)
    assert.equal(budapestYmd('2026-01-15T16:30:00.000Z'), '2026-01-15')
  })

  it('UTC evening crosses BP calendar day', () => {
    // 22:30 UTC July 1 = 00:30 CEST July 2
    assert.equal(budapestYmd('2026-07-01T22:30:00.000Z'), '2026-07-02')
    assert.equal(budapestHour('2026-07-01T22:30:00.000Z'), 0)
  })

  it('invalid → null', () => {
    assert.equal(budapestYmd(''), null)
    assert.equal(budapestHour('not-a-date'), null)
  })
})

describe('budapestDayRangeIso', () => {
  it('summer day range covers local midnight', () => {
    const { fromIso, toIsoExclusive } = budapestDayRangeIso(
      '2026-07-01',
      '2026-07-01'
    )
    assert.equal(budapestYmd(fromIso), '2026-07-01')
    assert.equal(budapestHour(fromIso), 0)
    assert.equal(budapestYmd(toIsoExclusive), '2026-07-02')
    assert.equal(budapestHour(toIsoExclusive), 0)
    const end = budapestDayEndInclusiveIso('2026-07-01')
    assert.ok(new Date(end).getTime() < new Date(toIsoExclusive).getTime())
    assert.equal(budapestYmd(end), '2026-07-01')
  })
})
