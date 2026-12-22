import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import {
  szabasKiadasPrimaryVar,
  szabasKiadasValaszErvenyes,
  szabasUjraKiadasNeeded,
  szabasUjrakiadasKihagyMappa
} from '@/lib/quotes/szabas-terkep-primary'

const egyezo = {
  quoteStatus: 'in_production',
  hasSavedPlan: true,
  dirty: false,
  kiadasInfo: 'ready' as const,
  planHash: '5491:900092d7',
  latestKiadas: { kiadas: 2, tartalomHash: '5491:900092d7' }
}

describe('szabasUjraKiadasNeeded', () => {
  it('in_production, egyező hash, üres lista mellett sem újrakiadás', () => {
    expect(szabasUjraKiadasNeeded(egyezo)).toBe(false)
  })

  it('loading: nem újrakiadás', () => {
    expect(
      szabasUjraKiadasNeeded({ ...egyezo, kiadasInfo: 'loading', latestKiadas: null })
    ).toBe(false)
  })

  it('error: nem újrakiadás', () => {
    expect(
      szabasUjraKiadasNeeded({ ...egyezo, kiadasInfo: 'error', latestKiadas: null })
    ).toBe(false)
  })

  it('ready és eltérő hash → újrakiadás', () => {
    expect(
      szabasUjraKiadasNeeded({
        ...egyezo,
        latestKiadas: { kiadas: 2, tartalomHash: 'mas' }
      })
    ).toBe(true)
  })

  it('ready és nincs kiadás → újrakiadás', () => {
    expect(szabasUjraKiadasNeeded({ ...egyezo, latestKiadas: null })).toBe(true)
  })
})

describe('szabasKiadasPrimaryVar', () => {
  it('in_production loading → Munkalap vár', () => {
    expect(
      szabasKiadasPrimaryVar({
        quoteStatus: 'in_production',
        persistEnabled: true,
        kiadasInfo: 'loading'
      })
    ).toBe(true)
  })

  it('ordered loading nem vált Munkalapra', () => {
    expect(
      szabasKiadasPrimaryVar({
        quoteStatus: 'ordered',
        persistEnabled: true,
        kiadasInfo: 'loading'
      })
    ).toBe(false)
  })
})

describe('szabasKiadasValaszErvenyes', () => {
  it('régi gen vagy másik gép válasza kimarad', () => {
    expect(
      szabasKiadasValaszErvenyes({
        cancelled: false,
        requestGen: 1,
        currentGen: 2,
        requestMachineId: 'gep-a',
        currentMachineId: 'gep-a'
      })
    ).toBe(false)
    expect(
      szabasKiadasValaszErvenyes({
        cancelled: false,
        requestGen: 2,
        currentGen: 2,
        requestMachineId: 'gep-a',
        currentMachineId: 'gep-b'
      })
    ).toBe(false)
    expect(
      szabasKiadasValaszErvenyes({
        cancelled: false,
        requestGen: 2,
        currentGen: 2,
        requestMachineId: 'gep-b',
        currentMachineId: 'gep-b'
      })
    ).toBe(true)
  })
})

describe('szabasUjrakiadasKihagyMappa', () => {
  it('azonos kiadás a mentett rendelésgépen kihagyja a mappát', () => {
    expect(
      szabasUjrakiadasKihagyMappa({
        uj: false,
        rendelesGepId: 'gabbiani',
        kivalasztottGepId: 'gabbiani'
      })
    ).toBe(true)
  })

  it('gépváltáskor azonos hash mellett is küld', () => {
    expect(
      szabasUjrakiadasKihagyMappa({
        uj: false,
        rendelesGepId: 'sigma',
        kivalasztottGepId: 'gabbiani'
      })
    ).toBe(false)
  })
})

describe('loadLatestKiadasHash lekérdezés', () => {
  it('a plan_id legnagyobb kiadását olvassa, nem a terv kiadas mezőjét', () => {
    const src = readFileSync(
      new URL('./cutting-plan-queries.ts', import.meta.url),
      'utf8'
    )
    const start = src.indexOf('export async function loadLatestKiadasHash')
    const body = src.slice(start, start + 900)
    expect(start).toBeGreaterThan(-1)
    expect(body).toContain("order('kiadas', { ascending: false })")
    expect(body).toContain('.limit(1)')
    expect(body).not.toContain(".eq('kiadas'")
  })
})
