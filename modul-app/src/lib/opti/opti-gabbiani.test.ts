import { describe, expect, it } from 'vitest'
import {
  OPTI_GABBIANI_HIANYZIK_PARTNER,
  optiGabbianiProfile,
  pickDefaultGabbiani
} from './opti-gabbiani'

describe('pickDefaultGabbiani', () => {
  it('az aktív Gabbiani gépek közül a kisebb priority nyer', () => {
    const picked = pickDefaultGabbiani([
      { id: 's', name: 'Sigma', cut_controller: 'sigma', priority: 1, active: true },
      { id: 'g2', name: 'Gabbiani 2', cut_controller: 'gabbiani', priority: 4, active: true },
      { id: 'g1', name: 'Gabbiani', cut_controller: 'gabbiani', priority: 1, active: true },
      { id: 'off', name: 'Régi', cut_controller: 'gabbiani', priority: 0, active: false }
    ])
    expect(picked?.id).toBe('g1')
  })

  it('Sigma és kézi gép nem alapgép', () => {
    expect(
      pickDefaultGabbiani([
        { id: 's', name: 'Sigma', cut_controller: 'sigma', priority: 1, active: true },
        { id: 'm', name: 'Gyuri', cut_controller: null, priority: 1, active: true }
      ])
    ).toBeNull()
  })

  it('partnernek nem a céges gép-hozzáadás a teendő', () => {
    expect(OPTI_GABBIANI_HIANYZIK_PARTNER).toContain('kapcsolt cég')
    expect(OPTI_GABBIANI_HIANYZIK_PARTNER).not.toContain('Add hozzá')
  })

  it('a profil a Gabbiani fűrészét adja', () => {
    const profile = optiGabbianiProfile([
      { id: 'g1', name: 'Gabbiani', cut_controller: 'gabbiani', priority: 1, active: true }
    ])
    expect(profile?.kind).toBe('gabbiani')
    expect(profile?.kerfMm).toBe(5)
  })
})
