import { describe, expect, it, vi } from 'vitest'

import { runGyartasbaDbPipeline } from '@/lib/quotes/gyartasba-adas-pipeline-core'

describe('runGyartasbaDbPipeline', () => {
  it('Mentés hiba → nincs kiadas/assign hívás, fail step=save', async () => {
    const kiadasAndAssignAtomic = vi.fn()
    const prepareKiadas = vi.fn()
    const r = await runGyartasbaDbPipeline({
      saveIfNeeded: async () => ({ ok: false, message: 'Mentés sikertelen.' }),
      prepareKiadas,
      kiadasAndAssignAtomic
    })
    expect(r).toEqual({
      ok: false,
      step: 'save',
      message: 'Mentés sikertelen.'
    })
    expect(prepareKiadas).not.toHaveBeenCalled()
    expect(kiadasAndAssignAtomic).not.toHaveBeenCalled()
  })

  it('prepare hiba → nincs atomi RPC, fail step=prepare', async () => {
    const kiadasAndAssignAtomic = vi.fn()
    const r = await runGyartasbaDbPipeline({
      saveIfNeeded: async () => ({ ok: true }),
      prepareKiadas: async () => ({
        ok: false,
        message: 'Vonalkód hiba.'
      }),
      kiadasAndAssignAtomic
    })
    expect(r).toEqual({
      ok: false,
      step: 'prepare',
      message: 'Vonalkód hiba.'
    })
    expect(kiadasAndAssignAtomic).not.toHaveBeenCalled()
  })

  it('atomi RPC hiba → fail step=kiadas_assign (nincs új snapshot a DB-ben)', async () => {
    const r = await runGyartasbaDbPipeline({
      saveIfNeeded: async () => ({ ok: true }),
      prepareKiadas: async () => ({
        ok: true,
        verzio: 2,
        barcode: 'R-T1',
        planId: 'plan-1'
      }),
      kiadasAndAssignAtomic: async () => ({
        ok: false,
        message: 'Nem sikerült gyártásba adni (státusz változott).'
      })
    })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.step).toBe('kiadas_assign')
      expect(r.message).toMatch(/gyártásba/)
    }
  })

  it('minden OK → kiadas + barcode az RPC-ből (prepare üres)', async () => {
    const r = await runGyartasbaDbPipeline({
      saveIfNeeded: async () => ({ ok: true }),
      prepareKiadas: async () => ({
        ok: true,
        verzio: 3,
        barcode: '',
        planId: 'plan-1'
      }),
      kiadasAndAssignAtomic: async ({ planId, verzio }) => {
        expect(planId).toBe('plan-1')
        expect(verzio).toBe(3)
        return { ok: true, kiadas: 1, uj: true, barcode: 'R-T00001' }
      }
    })
    expect(r).toEqual({
      ok: true,
      kiadas: 1,
      uj: true,
      verzio: 3,
      barcode: 'R-T00001'
    })
  })
})
