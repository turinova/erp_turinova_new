import { describe, expect, it } from 'vitest'

import { MOTOR_VERZIO } from '@/lib/opti/engine/savos-adapter'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import {
  enrichPlanForSave,
  patchPlanGyartasDatum,
  planHasEmbeddedAdat
} from '@/lib/quotes/cutting-plan-embed'

const edge: OptiEdgeMaterialOption = {
  id: 'e-abs',
  type: 'ABS',
  decor: 'x',
  width_mm: 22,
  thickness_mm: 1,
  favourite_priority: null,
  manufacturer_name: '',
  machine_code: 'ABS1',
  price_net: 0,
  allowance_mm: 0,
  vat_rate_percent: 27
}

const panel = {
  id: 'p1',
  sheetMaterialId: 'mat-1',
  sheetMaterialName: '351',
  grainMm: 600,
  crossMm: 400,
  quantity: 1,
  marking: '',
  edgeAId: 'e-abs',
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
  panthelyfurasOldal: null
} as OptiPanelDraft

function makePlan(): SzabasSavedPlan {
  return {
    quoteId: 'q1',
    machineId: 'm1',
    machineKind: 'sigma',
    machineName: 'Sigma',
    profile: {
      kind: 'sigma',
      kerfMm: 4.4,
      trimMm: 20,
      jobbSzelezesMm: 10,
      kisSzelezesMm: 10,
      maxForgatas: 99,
      maxForgatasTablaert: 99,
      maxUjraVagas: 1500,
      maxSavMag: 2070,
      maxProgramSor: 100,
      forgatasMm: 40,
      alloMm: 2000,
      allas: 'vegyes',
      vVagas: true,
      exportFormat: 'sigma',
      eltehetoRovidMm: 250,
      eltehetoHosszuMm: 600,
      csikok: { minElzart: 130, minNyers: 60, hasitas: 10 }
    },
    materials: [
      {
        material_id: 'mat-1',
        material_name: '351',
        terv: [
          {
            savok: [{ szeletek: [{ darabok: [{ id: 'p1-1', szel: 600, mag: 400 }] }] }]
          }
        ],
        beallitas: {
          hossz: 2800,
          szel: 2070,
          furesz: 4.4,
          szelezes: 20,
          hatsoSzelezes: 10,
          felsoSzelezes: 20,
          forgathato: true,
          vVagas: true
        },
        szelezesCsokkentve: false,
        motorVerzio: MOTOR_VERZIO,
        hatarok: {
          maxForgatas: 99,
          maxUjraVagas: 1500,
          maxSavMag: 2070,
          maxProgramSor: 100
        },
        result: {
          material_id: 'mat-1',
          material_name: '351',
          placements: [
            {
              id: 'p1-1',
              x_mm: 0,
              y_mm: 0,
              w_mm: 600,
              h_mm: 400,
              rot_deg: 0,
              board_id: 1
            }
          ],
          unplaced: [],
          metrics: {
            used_area_mm2: 1,
            board_area_mm2: 1,
            waste_pct: 0,
            placed_count: 1,
            boards_used: 1,
            unplaced_count: 0,
            total_cut_length_mm: 0
          },
          board_cut_lengths: { 1: 0 },
          debug: {
            board_width: 2800,
            board_height: 2070,
            usable_width: 2760,
            usable_height: 2030,
            bins_count: 1,
            panels_count: 1
          }
        }
      }
    ],
    savedAt: '2026-01-01T00:00:00Z',
    motorVerzio: MOTOR_VERZIO
  }
}

const sheet = {
  id: 'mat-1',
  name: '351',
  machine_code: '351',
  length_mm: 2800,
  width_mm: 2070,
  thickness_mm: 18,
  on_stock: true,
  image_url: null,
  grain_direction: false,
  rotatable: true,
  kerf_mm: 4.4,
  trim_top_mm: 20,
  trim_right_mm: 10,
  trim_bottom_mm: 20,
  trim_left_mm: 20,
  manufacturer_name: '',
  price_net: 0,
  usage_limit: 80,
  waste_multi: 1,
  vat_rate_percent: 27
}

describe('cutting-plan-embed', () => {
  it('enrichPlanForSave beágyazza az adatot és a fejlécet', () => {
    const plan = makePlan()
    expect(planHasEmbeddedAdat(plan)).toBe(false)
    const enriched = enrichPlanForSave({
      plan,
      panels: [panel],
      sheetMaterials: [sheet],
      edgeMaterials: [edge],
      munkalap: {
        vevo: 'Teszt',
        rendeles: 'Q-1',
        vonalkod: 'R-1',
        gep: 'Sigma',
        gyartas: '2027. 01. 05.',
        gyartasIso: '2027-01-05'
      }
    })
    expect(planHasEmbeddedAdat(enriched)).toBe(true)
    expect(enriched.materials[0]!.adat!['p1-1']!.hossz).toBe(600)
    expect(enriched.munkalap?.vevo).toBe('Teszt')
    expect(enriched.materials[0]!.vastagsagMm).toBe(18)
  })

  it('üres vonalkód nem blokkolja a kiadást (adat + vevő elég)', () => {
    const plan = makePlan()
    const enriched = enrichPlanForSave({
      plan,
      panels: [panel],
      sheetMaterials: [sheet],
      edgeMaterials: [edge],
      munkalap: {
        vevo: 'Teszt',
        rendeles: 'Q-1',
        vonalkod: '',
        gep: 'Sigma',
        gyartas: '—',
        gyartasIso: null
      }
    })
    expect(planHasEmbeddedAdat(enriched)).toBe(true)
  })
})

describe('patchPlanGyartasDatum', () => {
  it('csak a gyártás napját írja, az adat megmarad', () => {
    const plan = makePlan()
    const enriched = enrichPlanForSave({
      plan,
      panels: [panel],
      sheetMaterials: [sheet],
      edgeMaterials: [edge],
      munkalap: {
        vevo: 'Teszt',
        rendeles: 'Q-1',
        vonalkod: '',
        gep: 'Sigma',
        gyartas: '—',
        gyartasIso: null
      }
    })
    const patched = patchPlanGyartasDatum(enriched, '2026-12-22')
    expect(patched?.munkalap?.gyartasIso).toBe('2026-12-22')
    expect(patched?.munkalap?.gyartas).toBe('2026. 12. 22.')
    expect(patched?.munkalap?.vevo).toBe('Teszt')
    expect(patched?.materials[0]?.adat).toEqual(enriched.materials[0]?.adat)
  })
})
