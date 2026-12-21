import { describe, expect, it, vi } from 'vitest'

import { elavultTervKiadaskor } from '@/lib/quotes/cutting-plan-elavult'
import { runGyartasbaDbPipeline } from '@/lib/quotes/gyartasba-adas-pipeline-core'

describe('elavultTervKiadaskor', () => {
  it('azonos fingerprint: a kiadás mehet', () => {
    expect(elavultTervKiadaskor('fp-1', 'fp-1', 'Gabbiani')).toBeNull()
  })

  it('másik gép régi fingerprintű terve: nincs kiadás, hibaüzenet', () => {
    expect(elavultTervKiadaskor('regi-fp', 'mostani-fp', 'Sigma')).toBe(
      'A(z) Sigma terve elavult — nyisd meg és optimalizáld újra.'
    )
  })

  it('hiányzó mentett fingerprint: elavult', () => {
    expect(elavultTervKiadaskor('', 'mostani-fp', 'Gabbiani')).toBe(
      'A(z) Gabbiani terve elavult — nyisd meg és optimalizáld újra.'
    )
  })
})

describe('gyártásba adás elavult tervvel', () => {
  it('prepare elavult tervnél megáll, nincs új kiadás', async () => {
    const kiadasAndAssignAtomic = vi.fn()
    const uzenet = elavultTervKiadaskor('regi-fp', 'mostani-fp', 'Sigma')
    const r = await runGyartasbaDbPipeline({
      saveIfNeeded: async () => ({ ok: true }),
      prepareKiadas: async () => ({ ok: false, message: uzenet! }),
      kiadasAndAssignAtomic
    })
    expect(r).toEqual({
      ok: false,
      step: 'prepare',
      message: 'A(z) Sigma terve elavult — nyisd meg és optimalizáld újra.'
    })
    expect(kiadasAndAssignAtomic).not.toHaveBeenCalled()
  })
})
