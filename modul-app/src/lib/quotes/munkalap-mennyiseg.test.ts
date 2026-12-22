import { describe, expect, it } from 'vitest'

import {
  ajanlatDisplayM2,
  ajanlatSzolgaltatasok,
  applyElolegToMunkalap,
  applyMennyisegToMunkalap,
  applySzolgaltatasToMunkalap,
  m2Felirat,
  m2OsszegFelirat
} from '@/lib/quotes/munkalap-mennyiseg'
import type { Munkalap } from '@/lib/opti/engine/munkalap'

describe('munkalap mennyiség', () => {
  it('ugyanaz a képlet, mint az ajánlat összesítő', () => {
    expect(ajanlatDisplayM2(4.1668, 1.25)).toBeCloseTo(3.33344, 5)
    expect(m2Felirat(ajanlatDisplayM2(4.1668, 1.25))).toBe('3,33')
    expect(m2Felirat(ajanlatDisplayM2(3.2459, 1.35))).toBe('2,40')
    expect(m2OsszegFelirat([3.33344, 2.40437, 0, 0])).toBe('5,73')
  })

  it('régi munkalapra pótolja a hiányzó mennyiséget', () => {
    const lap = {
      anyagok: [{ nev: 'Lap', anyagId: 'mat-1' }]
    } as Munkalap
    const next = applyMennyisegToMunkalap(lap, [
      {
        sheetMaterialId: 'mat-1',
        boardsCharged: 1,
        chargedSqm: 4.1668,
        wasteMulti: 1.25
      }
    ])
    expect(next.anyagok[0]?.boardsCharged).toBe(1)
    expect(next.anyagok[0]?.chargedSqm).toBe(4.1668)
  })

  it('a szolgáltatás sorok az ajánlat összesítő szabályát követik', () => {
    expect(
      ajanlatSzolgaltatasok([
        {
          cutting_length_m: 100.1,
          cutting_net: 10,
          cutting_gross: 12,
          edge_length_m: 20.02,
          edge_net: 4,
          edge_gross: 5,
          services: [
            { service_type: 'panthelyfuras', quantity: 3, unit: 'db' },
            { service_type: 'duplungolas', quantity: 0.5, unit: 'm²' }
          ]
        },
        {
          cutting_length_m: 117.06,
          cutting_net: 10,
          cutting_gross: 12,
          edge_length_m: 99,
          edge_net: 0,
          edge_gross: 0,
          services: [
            { service_type: 'duplungolas', quantity: 0.75, unit: 'm²' },
            { service_type: 'szogvagas', quantity: 2.2, unit: 'db' }
          ]
        }
      ])
    ).toEqual([
      { tipus: 'szabas', mennyiseg: 217.16, egyseg: 'm' },
      { tipus: 'duplungolas', mennyiseg: 1.25, egyseg: 'm²' },
      { tipus: 'szogvagas', mennyiseg: 2.2, egyseg: 'db' },
      { tipus: 'panthelyfuras', mennyiseg: 3, egyseg: 'db' }
    ])
    expect(
      ajanlatSzolgaltatasok([
        {
          cutting_length_m: 10,
          cutting_net: 0,
          cutting_gross: 0,
          edge_length_m: 4,
          edge_net: 0,
          edge_gross: 0
        }
      ])
    ).toEqual([])
  })

  it('régi munkalapra pótolja a hiányzó szolgáltatáslistát', () => {
    const lap = { anyagok: [] } as unknown as Munkalap
    const lista = [{ tipus: 'szabas' as const, mennyiseg: 217.16, egyseg: 'm' as const }]
    expect(applySzolgaltatasToMunkalap(lap, lista).szolgaltatasok).toEqual(lista)
    expect(
      applySzolgaltatasToMunkalap({ ...lap, szolgaltatasok: [] }, lista).szolgaltatasok
    ).toEqual([])
    expect(applySzolgaltatasToMunkalap(lap, null).szolgaltatasok).toBeUndefined()
  })

  it('az előleg élő összege a munkalapra kerül, hiányában 0', () => {
    const lap = { anyagok: [] } as unknown as Munkalap
    expect(applyElolegToMunkalap(lap, 20000.4).elolegOsszesen).toBe(20000)
    expect(applyElolegToMunkalap(lap, null).elolegOsszesen).toBe(0)
    expect(applyElolegToMunkalap(lap, undefined).elolegOsszesen).toBe(0)
  })
})
