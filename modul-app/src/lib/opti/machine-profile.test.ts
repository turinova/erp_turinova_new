import { describe, expect, it } from 'vitest'

import {
  CUT_MACHINE_PROFILES,
  FURESZ_VALTOZOTT_UZENET,
  canExportMachineFiles,
  migrateCutMachineProfile,
  planKerfMatchesProfile,
  profileFromEditable,
  resolveCutMachineProfile,
  validateCutSettingsEditable
} from '@/lib/opti/machine-profile'

describe('cut machine profile', () => {
  it('cut_controller alapján választ, név nem számít', () => {
    const g = resolveCutMachineProfile({
      id: 'any',
      name: 'Gyuri',
      cut_controller: 'gabbiani'
    })
    const s = resolveCutMachineProfile({
      id: 'any2',
      name: 'Kézi',
      cut_controller: 'sigma'
    })
    expect(g?.kerfMm).toBe(5)
    expect(s?.kerfMm).toBe(4.4)
    expect(g?.maxForgatas).toBe(99)
    expect(g?.maxForgatasTablaert).toBe(99)
    expect(g?.alloMm).toBe(2000)
    expect(g?.csikok).toEqual({ minElzart: 130, minNyers: 60, hasitas: 10 })
  })

  it('üres cut_controller → null (kézi), gépfájl tiltva', () => {
    expect(
      resolveCutMachineProfile({ id: 'x', name: 'Sigma', cut_controller: null })
    ).toBeNull()
    expect(
      resolveCutMachineProfile({ id: 'x', name: 'Gabbiani' })
    ).toBeNull()
    expect(
      canExportMachineFiles({ id: 'x', name: 'Gyuri', cut_controller: null })
    ).toBe(false)
    expect(
      canExportMachineFiles({
        id: 'x',
        name: 'Gabbiani',
        cut_controller: 'gabbiani'
      })
    ).toBe(true)
  })

  it('migrateCutMachineProfile: régi 3/6 → 99, alloMm 2000', () => {
    const old = {
      ...CUT_MACHINE_PROFILES.gabbiani,
      maxForgatas: 6,
      maxForgatasTablaert: 3,
      alloMm: 40,
      maxProgramSor: undefined as unknown as number
    }
    const m = migrateCutMachineProfile(old)
    expect(m.maxForgatas).toBe(99)
    expect(m.maxForgatasTablaert).toBe(99)
    expect(m.forgatasMm).toBe(40)
    expect(m.alloMm).toBe(2000)
  })

  it('cut_settings json felülírja az alapot; maxForgatas ignorálva; minElzart gépből nem', () => {
    const p = resolveCutMachineProfile(
      { id: 'x', name: 'S', cut_controller: 'sigma' },
      {
        kerfMm: 4.5,
        trimMm: 15,
        maxForgatas: 2,
        allas: 'fekvo',
        minElzart: 140,
        eltehetoRovidMm: 200,
        eltehetoHosszuMm: 500
      }
    )
    expect(p?.kerfMm).toBe(4.5)
    expect(p?.maxForgatas).toBe(99)
    expect(p?.maxForgatasTablaert).toBe(99)
    expect(p?.csikok.minElzart).toBe(130)
    expect(p?.csikok.hasitas).toBe(10)
    expect(p?.eltehetoRovidMm).toBe(200)
    expect(p?.eltehetoHosszuMm).toBe(500)
  })

  it('workshopCsikok felülírja a csikok mezőt', () => {
    const p = resolveCutMachineProfile(
      { id: 'x', name: 'S', cut_controller: 'gabbiani' },
      null,
      {
        minElzart: 140,
        minNyers: 70,
        hasitas: 12,
        elzartRahagyas: false,
        nyersRahagyas: true,
        osszevonas: true
      }
    )
    expect(p?.csikok).toEqual({
      minElzart: 140,
      minNyers: 70,
      hasitas: 12,
      elzartRahagyas: false,
      nyersRahagyas: true,
      osszevonas: true
    })
  })

  it('validateCutSettingsEditable tartomány', () => {
    const bad = validateCutSettingsEditable({
      kerfMm: 1,
      trimMm: 0,
      allas: 'vegyes',
      maxUjraVagas: 100,
      maxSavMag: 100,
      maxProgramSor: 5,
      eltehetoRovidMm: 50,
      eltehetoHosszuMm: 100
    })
    expect(Object.keys(bad).length).toBeGreaterThan(0)
    expect(bad.eltehetoRovidMm).toBeTruthy()
  })

  it('profileFromEditable: forgatás mindig a gép alap (99)', () => {
    const p = profileFromEditable('sigma', {
      kerfMm: 4.4,
      trimMm: 20,
      allas: 'vegyes',
      maxUjraVagas: 1500,
      maxSavMag: 2070,
      maxProgramSor: 100,
      eltehetoRovidMm: 250,
      eltehetoHosszuMm: 600
    })
    expect(p.maxForgatas).toBe(99)
    expect(p.maxForgatasTablaert).toBe(99)
    expect(p.alloMm).toBe(2000)
    expect(p.eltehetoRovidMm).toBe(250)
  })

  it('planKerfMatchesProfile', () => {
    expect(planKerfMatchesProfile(4.4, 4.4)).toBe(true)
    expect(planKerfMatchesProfile(5, 4.4)).toBe(false)
    expect(FURESZ_VALTOZOTT_UZENET).toMatch(/fűrészlap/i)
  })
})
