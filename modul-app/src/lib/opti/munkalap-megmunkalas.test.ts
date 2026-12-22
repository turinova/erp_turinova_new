import { describe, expect, it } from 'vitest'
import type { Munkalap } from '@/lib/opti/engine/munkalap'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import {
  enrichMunkalapMegmunkalas,
  panthelyPdfMegjegyzes,
  szogRajzFeketeFeher
} from '@/lib/opti/munkalap-megmunkalas'

function panel(partial: Partial<OptiPanelDraft>): OptiPanelDraft {
  return {
    id: 'p1',
    sheetMaterialId: 's1',
    sheetMaterialName: 'Teszt lap',
    grainMm: 720,
    crossMm: 400,
    quantity: 2,
    marking: '',
    edgeAId: null,
    edgeBId: null,
    edgeCId: null,
    edgeDId: null,
    edgeFerdeId: null,
    edgeALabel: 'ABS 22',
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

const lap = {
  anyagok: [
    {
      nev: 'Teszt lap',
      anyagId: 's1',
      adat: {
        'p1-1': { hossz: 720, szel: 400, megjegyzes: 'szétv 2db 85' },
        'p1~2-1': { hossz: 130, szel: 130 }
      }
    }
  ]
} as unknown as Munkalap

describe('munkalap megmunkálás', () => {
  it('a pánthely szövege ugyanaz, mint a PDF Egyéb oszlopa', () => {
    expect(
      panthelyPdfMegjegyzes({
        panthelyfurasQuantity: 3,
        panthelyfurasOldal: 'hosszu',
        grainMm: 720,
        crossMm: 400
      })
    ).toBe('Pánthelyfúrás 3 db – hosszú oldal (720 mm)')
    expect(
      panthelyPdfMegjegyzes({
        panthelyfurasQuantity: 3,
        panthelyfurasOldal: null,
        grainMm: 720,
        crossMm: 400
      })
    ).toBe('Pánthelyfúrás (3)')
  })

  it('a meglévő megjegyzés megmarad, a csíkdarab is megkapja a pánthelyet', () => {
    const next = enrichMunkalapMegmunkalas(lap, [
      panel({ panthelyfurasQuantity: 3, panthelyfurasOldal: 'hosszu' })
    ])
    expect(next.anyagok[0]?.adat['p1-1']?.megjegyzes).toBe(
      'szétv 2db 85, Pánthelyfúrás 3 db – hosszú oldal (720 mm)'
    )
    expect(next.anyagok[0]?.adat['p1~2-1']?.megjegyzes).toBe(
      'Pánthelyfúrás 3 db – hosszú oldal (720 mm)'
    )
    expect(next.szogKartyak).toBeUndefined()
  })

  it('szögpanelből kártya és megjegyzés készül, vágás nélkül nem', () => {
    const next = enrichMunkalapMegmunkalas(
      lap,
      [
        panel({
          szogvagas: true,
          szogCorners: [{ corner: 'TR', alongGrainMm: 80, alongCrossMm: 60 }]
        })
      ],
      [
        {
          id: 's1',
          name: 'Teszt lap',
          machine_code: 'H1145',
          length_mm: 2800,
          width_mm: 2070,
          thickness_mm: 18,
          on_stock: true,
          image_url: null,
          grain_direction: true,
          rotatable: true,
          kerf_mm: 4.4,
          trim_top_mm: 20,
          trim_right_mm: 20,
          trim_bottom_mm: 10,
          trim_left_mm: 20,
          manufacturer_name: '',
          price_net: 0,
          usage_limit: 0,
          waste_multi: 1,
          vat_rate_percent: 27
        }
      ]
    )
    expect(next.anyagok[0]?.adat['p1-1']?.megjegyzes).toMatch(/szétv 2db 85, /)
    expect(next.anyagok[0]?.adat['p1-1']?.szogKartya).toBe(true)
    expect(next.szogKartyak).toHaveLength(1)
    expect(next.szogKartyak?.[0]?.kod).toBe('H1145')
    expect(next.szogKartyak?.[0]?.db).toBe(2)
    expect(next.szogKartyak?.[0]?.svg).toContain('<svg')
    expect(next.szogKartyak?.[0]?.svg).not.toContain('#94a3b8')
    expect(
      enrichMunkalapMegmunkalas(lap, [panel({ szogvagas: true, szogCorners: [] })])
        .szogKartyak
    ).toBeUndefined()
  })

  it('a szögrajz fekete-fehér', () => {
    expect(szogRajzFeketeFeher('<rect fill="#f1f5f9" stroke="#94a3b8"/>')).toBe(
      '<rect fill="#ffffff" stroke="#000000"/>'
    )
  })
})
