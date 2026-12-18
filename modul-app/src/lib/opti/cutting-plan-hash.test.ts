import { describe, expect, it } from 'vitest'

import {
  contentHash,
  panelsFingerprint,
  stableStringify,
  tartalomHashFromPlan
} from './cutting-plan-hash'
import type { SzabasSavedPlan } from './szabas-plan'
import { MOTOR_VERZIO } from './engine/savos-adapter'
import type { OptiPanelDraft } from './panel-draft'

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

describe('cutting-plan-hash', () => {
  it('stableStringify kulcsrendezés', () => {
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }))
  })

  it('panelsFingerprint: él / megjegyzés / szál változik → más hash', () => {
    const grain = { 'mat-1': false }
    const a = panelsFingerprint({
      panels: [panel({ id: 'p1', marking: 'A' })],
      grainByMaterialId: grain
    })
    const b = panelsFingerprint({
      panels: [panel({ id: 'p1', marking: 'B' })],
      grainByMaterialId: grain
    })
    const c = panelsFingerprint({
      panels: [panel({ id: 'p1', edgeAId: 'e2', marking: 'A' })],
      grainByMaterialId: grain
    })
    const d = panelsFingerprint({
      panels: [panel({ id: 'p1', marking: 'A' })],
      grainByMaterialId: { 'mat-1': true }
    })
    expect(a).not.toBe(b)
    expect(a).not.toBe(c)
    expect(a).not.toBe(d)
    expect(a).toBe(
      panelsFingerprint({
        panels: [panel({ id: 'p1', marking: 'A' })],
        grainByMaterialId: grain
      })
    )
  })

  it('tartalomHash: gepfajl meta nem számít', () => {
    const basePlan = {
      quoteId: 'q1',
      machineId: 'm1',
      machineKind: 'sigma' as const,
      machineName: 'Sigma',
      profile: {
        kind: 'sigma' as const,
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
        allas: 'vegyes' as const,
        vVagas: true as const,
        exportFormat: 'sigma' as const,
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
              savok: [
                {
                  szeletek: [{ darabok: [{ id: 'p1-1', szel: 600, mag: 400 }] }]
                }
              ]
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
    } as SzabasSavedPlan

    const cimke = {
      'mat-1': [
        {
          id: 'p1-1',
          hossz: 600,
          szel: 400,
          el1: '1-0',
          el1Nev: 'ABS1',
          el2: '0-0',
          el2Nev: '',
          megjegyzes: ''
        }
      ]
    }
    const h1 = tartalomHashFromPlan({
      plan: basePlan,
      csoportok: {},
      cimkeByMaterialId: cimke
    })
    const withMeta: SzabasSavedPlan = {
      ...basePlan,
      materials: [
        {
          ...basePlan.materials[0]!,
          gepfajl: {
            alapNev: 'x_0105_1_351',
            valtozat: 9,
            ujjlenyomat: 'other'
          }
        }
      ]
    }
    const h2 = tartalomHashFromPlan({
      plan: withMeta,
      csoportok: {},
      cimkeByMaterialId: cimke
    })
    expect(h1).toBe(h2)
    expect(contentHash('a')).not.toBe(contentHash('b'))
  })
})
