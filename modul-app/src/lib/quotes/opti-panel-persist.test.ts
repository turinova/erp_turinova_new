import { describe, expect, it } from 'vitest'

import { panelsFingerprint } from '@/lib/opti/cutting-plan-hash'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import {
  applyPersistedPanelIds,
  panelsToRpcRows
} from '@/lib/quotes/snapshot'

const panel = (over: Partial<OptiPanelDraft> & { id: string }): OptiPanelDraft =>
  ({
    sheetMaterialId: 'mat-1',
    sheetMaterialName: '351',
    grainMm: 600,
    crossMm: 400,
    quantity: 1,
    marking: '',
    edgeAId: 'e1',
    edgeBId: null,
    edgeCId: null,
    edgeDId: null,
    edgeFerdeId: null,
    edgeALabel: 'ABS',
    edgeBLabel: '',
    edgeCLabel: '',
    edgeDLabel: '',
    edgeFerdeLabel: '',
    duplungolas: false,
    szogvagas: false,
    szogCorners: [],
    szogKind: null,
    szogTrapShortMm: null,
    szogTrapAxis: null,
    panthelyfurasQuantity: 0,
    panthelyfurasOldal: null,
    ...over
  }) as OptiPanelDraft

describe('opti panel persist ids', () => {
  it('RPC sor viszi a draft azonosítót', () => {
    const rows = panelsToRpcRows('quote-1', [
      panel({ id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' })
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0]?.id).toBe('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
    expect(rows[0]?.quote_id).toBe('quote-1')
    expect(rows[0]?.sort_index).toBe(0)
  })

  it('mentés után a draft id a DB UUID lesz, sorrendben', () => {
    const next = applyPersistedPanelIds(
      [panel({ id: 'client-1' }), panel({ id: 'client-2', grainMm: 700 })],
      ['db-1', 'db-2']
    )
    expect(next.map((p) => p.id)).toEqual(['db-1', 'db-2'])
    expect(next[1]?.grainMm).toBe(700)
  })

  it('azonosítócsere nélkül a fingerprint ugyanaz marad', () => {
    const grain = { 'mat-1': false }
    const before = panelsFingerprint({
      panels: [panel({ id: 'p1' })],
      grainByMaterialId: grain
    })
    const afterSameId = panelsFingerprint({
      panels: [panel({ id: 'p1', marking: '' })],
      grainByMaterialId: grain
    })
    const afterNewId = panelsFingerprint({
      panels: [panel({ id: 'p2' })],
      grainByMaterialId: grain
    })
    expect(afterSameId).toBe(before)
    expect(afterNewId).not.toBe(before)
  })
})
