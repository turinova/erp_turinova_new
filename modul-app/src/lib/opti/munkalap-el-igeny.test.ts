import { describe, expect, it } from 'vitest'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import {
  calculateEdgeMaterialPricing,
  elIgenyM
} from '@/lib/opti/quote-calculations'
import {
  keszDbMegjegyzesbol,
  panelEgyDarabElIgeny
} from '@/lib/opti/munkalap-el-igeny'

function edge(
  id: string,
  machine_code: string,
  allowance_mm: number,
  thickness_mm = 1
): OptiEdgeMaterialOption {
  return {
    id,
    type: 'ABS',
    decor: machine_code,
    width_mm: 22,
    thickness_mm,
    favourite_priority: null,
    manufacturer_name: '',
    machine_code,
    price_net: 0,
    allowance_mm,
    vat_rate_percent: 27
  }
}

function panel(partial: Partial<OptiPanelDraft>): OptiPanelDraft {
  return {
    id: 'p1',
    sheetMaterialId: 's1',
    sheetMaterialName: 'Teszt',
    grainMm: 600,
    crossMm: 400,
    quantity: 1,
    marking: '',
    edgeAId: null,
    edgeBId: null,
    edgeCId: null,
    edgeDId: null,
    edgeFerdeId: null,
    edgeALabel: '',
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
    ...partial
  }
}

describe('munkalap élanyag-igény', () => {
  it('ugyanaz a képlet, mint az árazás ráhagyása', () => {
    expect(elIgenyM(2000, 2, 50)).toBeCloseTo(2.1, 6)
    const edges = new Map([
      [
        'e1',
        {
          id: 'e1',
          name: 'ABS',
          price_per_m: 1,
          vat_rate: 0.27,
          overhang_mm: 50,
          currency: 'HUF'
        }
      ]
    ])
    const priced = calculateEdgeMaterialPricing(
      [{ edge_material_id: 'e1', length_mm: 1000, quantity: 2 }],
      edges
    )
    expect(priced[0]?.length_with_overhang_m).toBeCloseTo(elIgenyM(2000, 2, 50), 6)
  })

  it('két élanyag, saját ráhagyás, kész méret', () => {
    const edges = new Map([
      ['e4', edge('e4', '4', 20)],
      ['e2', edge('e2', 'ABS2', 40)]
    ])
    const igeny = panelEgyDarabElIgeny(
      panel({
        edgeBId: 'e4',
        edgeDId: 'e4',
        edgeAId: 'e2'
      }),
      edges
    )
    const byKod = Object.fromEntries(igeny.map((s) => [s.kod, s.m]))
    // 4: két szél 400 + 2×20; ABS2: egy hossz 600 + 40
    expect(byKod['4']).toBeCloseTo(elIgenyM(800, 2, 20), 6)
    expect(byKod.ABS2).toBeCloseTo(elIgenyM(600, 1, 40), 6)
  })

  it('szögpanel ferde éle is beleszámít', () => {
    const edges = new Map([
      ['abs1', edge('abs1', 'ABS1', 40)],
      ['abs2', edge('abs2', 'ABS2', 40, 2)],
      ['f4', edge('f4', '4', 20)]
    ])
    const igeny = panelEgyDarabElIgeny(
      panel({
        grainMm: 1000,
        crossMm: 500,
        szogvagas: true,
        szogKind: 'trapezoid',
        szogTrapShortMm: 700,
        szogTrapAxis: 'grain',
        szogCorners: [{ corner: 'TR', alongGrainMm: 300, alongCrossMm: 500 }],
        edgeAId: 'abs2',
        edgeCId: 'abs1',
        edgeDId: 'abs2',
        edgeFerdeId: 'f4'
      }),
      edges
    )
    expect(igeny.map((s) => s.kod)).toEqual(['ABS2', 'ABS1', '4'])
  })

  it('szétv darabszám a megjegyzésből', () => {
    expect(keszDbMegjegyzesbol('szétv 2db 35')).toBe(2)
    expect(keszDbMegjegyzesbol('visszav 85')).toBe(1)
  })
})
