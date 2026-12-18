import { describe, expect, it } from 'vitest'

import { MOTOR_VERZIO } from './engine/savos-adapter'
import type { OptiPanelDraft } from './panel-draft'
import type { OptiEdgeMaterialOption } from './queries'
import type { SzabasSavedPlan } from './szabas-plan'
import { validateCuttingPlan } from './cutting-plan-validate'

const edge = (
  id: string,
  code: string,
  thickness = 1
): OptiEdgeMaterialOption => ({
  id,
  type: 'ABS',
  decor: 'x',
  width_mm: 22,
  thickness_mm: thickness,
  favourite_priority: null,
  manufacturer_name: '',
  machine_code: code,
  price_net: 0,
  allowance_mm: 0,
  vat_rate_percent: 27
})

const panel = (over: Partial<OptiPanelDraft> & { id: string }): OptiPanelDraft =>
  ({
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
    panthelyfurasOldal: null,
    ...over
  }) as OptiPanelDraft

function makePlan(opts: {
  forgathato: boolean
  darab: { id: string; szel: number; mag: number }
  allo?: boolean
}): SzabasSavedPlan {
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
            allo: opts.allo,
            savok: [
              { szeletek: [{ darabok: [opts.darab] }] }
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
          forgathato: opts.forgathato,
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
              id: opts.darab.id,
              x_mm: 0,
              y_mm: 0,
              w_mm: opts.darab.szel,
              h_mm: opts.darab.mag,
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

const edges = [edge('e-abs', 'ABS1', 1)]
const csikok = { minElzart: 130, minNyers: 60, hasitas: 10 }

describe('validateCuttingPlan', () => {
  it('OK: egy darab, forgatható, helyes méret', () => {
    const plan = makePlan({
      forgathato: true,
      darab: { id: 'p1-1', szel: 600, mag: 400 }
    })
    const r = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [panel({ id: 'p1' })],
      edgeMaterials: edges,
      csikok,
      grainByMaterialId: { 'mat-1': false }
    })
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.tartalomHash).toMatch(/^\d+:[0-9a-f]+$/)
      expect(r.panelsFingerprint).toMatch(/^\d+:[0-9a-f]+$/)
    }
  })

  it('szálirányos + elforgatott → grain_rotated', () => {
    // gyartasi: hossz=600 grain, szel=400; fekvőn helyes: 600×400
    const plan = makePlan({
      forgathato: false,
      darab: { id: 'p1-1', szel: 400, mag: 600 }
    })
    const r = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [panel({ id: 'p1' })],
      edgeMaterials: edges,
      csikok,
      grainByMaterialId: { 'mat-1': true }
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('grain_rotated')
  })

  it('darabszám eltérés', () => {
    const plan = makePlan({
      forgathato: true,
      darab: { id: 'p1-1', szel: 600, mag: 400 }
    })
    const r = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [panel({ id: 'p1', quantity: 2 })],
      edgeMaterials: edges,
      csikok,
      grainByMaterialId: { 'mat-1': false }
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('piece_mismatch')
  })

  it('összevont sor: 2×2400×85 (0-1) → 1×2400×180 id~2 érvényes', () => {
    // el1 0-1: rövid oldal élzárt → B él
    const p = panel({
      id: 'a',
      grainMm: 2400,
      crossMm: 85,
      quantity: 2,
      edgeAId: null,
      edgeBId: 'e-abs'
    })
    const plan = makePlan({
      forgathato: true,
      darab: { id: 'a~2-1', szel: 2400, mag: 180 }
    })
    const r = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [p],
      edgeMaterials: edges,
      csikok,
      grainByMaterialId: { 'mat-1': false }
    })
    expect(r.ok).toBe(true)
  })

  it('kihagy listával: 2×2400×85 érvényes; 180-as méret hibás', () => {
    const p = panel({
      id: 'a',
      grainMm: 2400,
      crossMm: 85,
      quantity: 2,
      edgeAId: null,
      edgeBId: 'e-abs'
    })
    const bad = makePlan({
      forgathato: true,
      darab: { id: 'a-1', szel: 2400, mag: 180 }
    })
    // qty 2 → kell a-1 és a-2; egy darab + rossz méret
    const rBad = validateCuttingPlan({
      plan: bad,
      csoportok: {},
      panels: [p],
      edgeMaterials: edges,
      csikok: { ...csikok, kihagy: ['a'] },
      grainByMaterialId: { 'mat-1': false }
    })
    expect(rBad.ok).toBe(false)

    const goodPlan: typeof bad = {
      ...bad,
      materials: [
        {
          ...bad.materials[0]!,
          terv: [
            {
              savok: [
                {
                  szeletek: [
                    {
                      darabok: [
                        { id: 'a-1', szel: 2400, mag: 85 },
                        { id: 'a-2', szel: 2400, mag: 85 }
                      ]
                    }
                  ]
                }
              ]
            }
          ],
          result: {
            ...bad.materials[0]!.result,
            placements: [
              {
                id: 'a-1',
                x_mm: 0,
                y_mm: 0,
                w_mm: 2400,
                h_mm: 85,
                rot_deg: 0,
                board_id: 1
              },
              {
                id: 'a-2',
                x_mm: 0,
                y_mm: 100,
                w_mm: 2400,
                h_mm: 85,
                rot_deg: 0,
                board_id: 1
              }
            ],
            metrics: {
              ...bad.materials[0]!.result.metrics,
              placed_count: 2
            }
          }
        }
      ]
    }
    const rGood = validateCuttingPlan({
      plan: goodPlan,
      csoportok: {},
      panels: [p],
      edgeMaterials: edges,
      csikok: { ...csikok, kihagy: ['a'] },
      grainByMaterialId: { 'mat-1': false },
      confirmWarnings: true
    })
    expect(rGood.ok).toBe(true)
  })

  it('jó darabszám, rossz méret → piece_mismatch', () => {
    const p = panel({
      id: 'a',
      grainMm: 2400,
      crossMm: 85,
      quantity: 2,
      edgeAId: null,
      edgeBId: 'e-abs'
    })
    // összevonás nélkül kihagy: 2 db 2400×85 kell, de 90 mag
    const plan: ReturnType<typeof makePlan> = {
      ...makePlan({
        forgathato: true,
        darab: { id: 'a-1', szel: 2400, mag: 90 }
      }),
      materials: [
        {
          ...makePlan({
            forgathato: true,
            darab: { id: 'a-1', szel: 2400, mag: 90 }
          }).materials[0]!,
          terv: [
            {
              savok: [
                {
                  szeletek: [
                    {
                      darabok: [
                        { id: 'a-1', szel: 2400, mag: 90 },
                        { id: 'a-2', szel: 2400, mag: 90 }
                      ]
                    }
                  ]
                }
              ]
            }
          ],
          result: {
            ...makePlan({
              forgathato: true,
              darab: { id: 'a-1', szel: 2400, mag: 90 }
            }).materials[0]!.result,
            placements: [
              {
                id: 'a-1',
                x_mm: 0,
                y_mm: 0,
                w_mm: 2400,
                h_mm: 90,
                rot_deg: 0,
                board_id: 1
              },
              {
                id: 'a-2',
                x_mm: 0,
                y_mm: 100,
                w_mm: 2400,
                h_mm: 90,
                rot_deg: 0,
                board_id: 1
              }
            ],
            metrics: {
              ...makePlan({
                forgathato: true,
                darab: { id: 'a-1', szel: 2400, mag: 90 }
              }).materials[0]!.result.metrics,
              placed_count: 2
            }
          }
        }
      ]
    }
    const r = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [p],
      edgeMaterials: edges,
      csikok: { ...csikok, kihagy: ['a'] },
      grainByMaterialId: { 'mat-1': false }
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('piece_mismatch')
  })

  it('figyelmeztetés confirm nélkül → warnings_need_confirm', () => {
    // Álló tábla, sáv magasság 2100 > maxSavMag 2070 → figyelmeztetes.
    const plan = makePlan({
      forgathato: true,
      darab: { id: 'p1-1', szel: 400, mag: 2100 },
      allo: true
    })
    const r = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [panel({ id: 'p1', grainMm: 2100, crossMm: 400 })],
      edgeMaterials: edges,
      csikok,
      grainByMaterialId: { 'mat-1': false },
      confirmWarnings: false
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('warnings_need_confirm')

    const ok = validateCuttingPlan({
      plan,
      csoportok: {},
      panels: [panel({ id: 'p1', grainMm: 2100, crossMm: 400 })],
      edgeMaterials: edges,
      csikok,
      grainByMaterialId: { 'mat-1': false },
      confirmWarnings: true
    })
    expect(ok.ok).toBe(true)
  })
})
