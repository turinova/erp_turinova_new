import { describe, expect, it } from 'vitest'

import {
  PANELS_STALE_MSG,
  describeSaveBlock,
  panelsStaleBlocksSave
} from '@/lib/quotes/cutting-plan-ui'

describe('panelsStaleBlocksSave', () => {
  it('manual + stale → blokkol', () => {
    expect(panelsStaleBlocksSave('manual', true)).toBe(true)
  })
  it('optimize + stale → nem blokkol (újraopti zsákutca javítás)', () => {
    expect(panelsStaleBlocksSave('optimize', true)).toBe(false)
  })
  it('nem stale → soha nem blokkol', () => {
    expect(panelsStaleBlocksSave('manual', false)).toBe(false)
    expect(panelsStaleBlocksSave('optimize', false)).toBe(false)
  })
})

describe('describeSaveBlock stale flag', () => {
  it('panelsStale true → PANELS_STALE_MSG', () => {
    expect(
      describeSaveBlock({
        quoteStatus: 'ordered',
        plan: null,
        panelsStale: true
      })
    ).toBe(PANELS_STALE_MSG)
  })
  it('optimize bypass: stale false-ként átadva → nem PANELS_STALE (más ok lehet)', () => {
    const msg = describeSaveBlock({
      quoteStatus: 'ordered',
      plan: null,
      panelsStale: panelsStaleBlocksSave('optimize', true)
    })
    expect(msg).not.toBe(PANELS_STALE_MSG)
  })
})
