import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { MOTOR_VERZIO } from '@/lib/opti/engine/savos-adapter'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import type { SzabasSavedPlan } from '@/lib/opti/szabas-plan'
import type { CuttingPlanRow } from '@/lib/quotes/cutting-plan-types'
import {
  buildAlapPlanForSave,
  saveCuttingPlanCore,
  type SaveCuttingPlanDeps
} from '@/lib/quotes/cutting-plan-save'
import { WORKSHOP_SETTINGS_DEFAULT } from '@/lib/workshop-settings/types'

const edgeAbs: OptiEdgeMaterialOption = {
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

function panel(
  over: Partial<OptiPanelDraft> & { id: string; sheetMaterialId?: string }
): OptiPanelDraft {
  return {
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
  } as OptiPanelDraft
}

function emptyResult(materialId: string, name: string, pieceId: string) {
  return {
    material_id: materialId,
    material_name: name,
    placements: [
      {
        id: pieceId,
        x_mm: 0,
        y_mm: 0,
        w_mm: 600,
        h_mm: 400,
        rot_deg: 0,
        board_id: 1
      }
    ],
    unplaced: [] as { id: string; w_mm: number; h_mm: number }[],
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

function makePlan(opts: {
  pieceId?: string
  szel?: number
  mag?: number
  unplaced?: boolean
  materialId?: string
}): SzabasSavedPlan {
  const pieceId = opts.pieceId ?? 'p1-1'
  const materialId = opts.materialId ?? 'mat-1'
  const result = emptyResult(materialId, '351', pieceId)
  if (opts.unplaced) {
    result.unplaced = [{ id: 'x-1', w_mm: 100, h_mm: 100 }]
    result.metrics.unplaced_count = 1
    result.placements = []
    result.metrics.placed_count = 0
  }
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
        material_id: materialId,
        material_name: '351',
        terv: opts.unplaced
          ? [{ savok: [] }]
          : [
              {
                savok: [
                  {
                    szeletek: [
                      {
                        darabok: [
                          {
                            id: pieceId,
                            szel: opts.szel ?? 600,
                            mag: opts.mag ?? 400
                          }
                        ]
                      }
                    ]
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
        result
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

const testMunkalap = {
  vevo: 'Teszt',
  rendeles: 'Q-1',
  vonalkod: 'R-1',
  gep: 'Sigma',
  gyartas: '2027. 01. 05.',
  gyartasIso: '2027-01-05'
}

function baseDeps(
  over: Partial<SaveCuttingPlanDeps> & {
    existing?: CuttingPlanRow | null
    quoteStatus?: string
  } = {}
): SaveCuttingPlanDeps {
  const lastUpdate: { patch?: Record<string, unknown> } = {}
  const deps: SaveCuttingPlanDeps = {
    tenantId: 't1',
    userId: 'u1',
    quoteStatus: over.quoteStatus ?? 'ordered',
    machine: {
      id: 'm1',
      name: 'Sigma',
      cut_controller: 'sigma',
      cut_settings: null
    },
    sheetMaterials: [sheet],
    edgeMaterials: [edgeAbs],
    workshop: { ...WORKSHOP_SETTINGS_DEFAULT },
    panels: [panel({ id: 'p1' })],
    anyagMennyiseg: [
      {
        sheetMaterialId: 'mat-1',
        boardsCharged: 1,
        chargedSqm: 0,
        wasteMulti: 1
      },
      {
        sheetMaterialId: 'mat-2',
        boardsCharged: 1,
        chargedSqm: 0,
        wasteMulti: 1
      }
    ],
    existing: over.existing === undefined ? null : over.existing,
    insert: async () => ({
      ok: true,
      id: 'plan-1',
      verzio: 1,
      kiadas: 0,
      updated_at: '2026-01-01T00:00:00Z'
    }),
    update: async ({ patch }) => {
      lastUpdate.patch = patch
      return {
        ok: true,
        id: 'plan-1',
        verzio: Number(patch.verzio) || 2,
        kiadas: 0,
        updated_at: '2026-01-01T00:00:00Z'
      }
    },
    ...over
  }
  ;(deps as SaveCuttingPlanDeps & { _lastUpdate: typeof lastUpdate })._lastUpdate =
    lastUpdate
  return deps
}

describe('buildAlapPlanForSave', () => {
  it('kézi mentés nem cseréli az alap_plan-t', () => {
    const incoming = makePlan({ pieceId: 'p1-1' })
    const existing = makePlan({ pieceId: 'old-1', szel: 100, mag: 100 })
    existing.materials[0]!.material_name = 'ALAP'
    const out = buildAlapPlanForSave('manual', incoming, existing)
    expect(out.materials[0]!.material_name).toBe('ALAP')
    expect(out.materials[0]!.terv[0]!.savok[0]!.szeletek[0]!.darabok[0]!.id).toBe(
      'old-1'
    )
  })

  it('optimize partial: csak a cserélt anyag frissül az alapban', () => {
    const existing = makePlan({ materialId: 'mat-1', pieceId: 'a-1' })
    existing.materials.push({
      ...existing.materials[0]!,
      material_id: 'mat-2',
      material_name: 'KEEP'
    })
    const incoming = makePlan({ materialId: 'mat-1', pieceId: 'a-1-new' })
    incoming.materials[0]!.material_name = 'NEW'
    const out = buildAlapPlanForSave('optimize', incoming, existing, ['mat-1'])
    expect(out.materials.find((m) => m.material_id === 'mat-1')!.material_name).toBe(
      'NEW'
    )
    expect(out.materials.find((m) => m.material_id === 'mat-2')!.material_name).toBe(
      'KEEP'
    )
  })
})

describe('saveCuttingPlanCore', () => {
  it('rossz expectedVerzio → conflict, nem ment', async () => {
    const existingPlan = makePlan({})
    const existing: CuttingPlanRow = {
      id: 'plan-1',
      tenant_id: 't1',
      quote_id: 'q1',
      machine_id: 'm1',
      verzio: 3,
      kiadas: 0,
      motor_verzio: MOTOR_VERZIO,
      panels_fingerprint: 'x',
      tartalom_hash: 'y',
      plan: existingPlan,
      csoportok: {},
      alap_plan: existingPlan,
      source: 'optimize',
      saved_by: null,
      created_at: '',
      updated_at: '',
      gepre_kuldve_at: null,
      gepre_kuldve_kiadas: null,
      gepre_kuldve_machine_name: null,
      gepre_kuldve_machine_id: null,
      gepre_kuldve_files: null,
      gepre_torles_pending_files: null,
      gepre_torles_pending_machine_name: null,
      gepre_torles_pending_at: null
    }
    let updated = false
    const r = await saveCuttingPlanCore(
      baseDeps({
        existing,
        update: async () => {
          updated = true
          return { ok: true, id: 'plan-1', verzio: 4, kiadas: 0, updated_at: '' }
        }
      }),
      {
        quoteId: 'q1',
        machineId: 'm1',
        plan: makePlan({}),
        csoportok: {},
        source: 'manual',
        expectedVerzio: 1,
        munkalap: testMunkalap
      }
    )
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('conflict')
    expect(updated).toBe(false)
  })

  it('kézi mentés update: alap_plan a régi marad', async () => {
    const alap = makePlan({ pieceId: 'alap-1' })
    alap.materials[0]!.material_name = 'ALAP-ORIG'
    const existing: CuttingPlanRow = {
      id: 'plan-1',
      tenant_id: 't1',
      quote_id: 'q1',
      machine_id: 'm1',
      verzio: 1,
      kiadas: 0,
      motor_verzio: MOTOR_VERZIO,
      panels_fingerprint: 'x',
      tartalom_hash: 'y',
      plan: makePlan({}),
      csoportok: {},
      alap_plan: alap,
      source: 'optimize',
      saved_by: null,
      created_at: '',
      updated_at: '',
      gepre_kuldve_at: null,
      gepre_kuldve_kiadas: null,
      gepre_kuldve_machine_name: null,
      gepre_kuldve_machine_id: null,
      gepre_kuldve_files: null,
      gepre_torles_pending_files: null,
      gepre_torles_pending_machine_name: null,
      gepre_torles_pending_at: null
    }
    let savedAlap: SzabasSavedPlan | null = null
    const r = await saveCuttingPlanCore(
      baseDeps({
        existing,
        update: async ({ patch }) => {
          savedAlap = patch.alap_plan as SzabasSavedPlan
          return {
            ok: true,
            id: 'plan-1',
            verzio: 2,
            kiadas: 0,
            updated_at: ''
          }
        }
      }),
      {
        quoteId: 'q1',
        machineId: 'm1',
        plan: makePlan({ pieceId: 'p1-1' }),
        csoportok: {},
        source: 'manual',
        expectedVerzio: 1,
        munkalap: testMunkalap
      }
    )
    expect(r.ok).toBe(true)
    expect(savedAlap!.materials[0]!.material_name).toBe('ALAP-ORIG')
  })

  it('ready állapotban nem ment', async () => {
    const r = await saveCuttingPlanCore(baseDeps({ quoteStatus: 'ready' }), {
      quoteId: 'q1',
      machineId: 'm1',
      plan: makePlan({}),
      csoportok: {},
      source: 'optimize',
      expectedVerzio: null,
      munkalap: testMunkalap
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('status')
  })

  it('várakozó / kimaradt darabnál nem ment', async () => {
    const r = await saveCuttingPlanCore(baseDeps({}), {
      quoteId: 'q1',
      machineId: 'm1',
      plan: makePlan({ unplaced: true }),
      csoportok: {},
      source: 'optimize',
      expectedVerzio: null,
      munkalap: testMunkalap
    })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.code).toBe('validation')
  })

  it('azonos tartalom_hash → unchanged, nincs új verzio', async () => {
    let storedHash = ''
    const plan = makePlan({})
    const first = await saveCuttingPlanCore(
      baseDeps({
        insert: async (row) => {
          storedHash = String(row.tartalom_hash)
          return {
            ok: true,
            id: 'plan-1',
            verzio: 1,
            kiadas: 0,
            updated_at: 't1'
          }
        }
      }),
      {
        quoteId: 'q1',
        machineId: 'm1',
        plan,
        csoportok: {},
        source: 'optimize',
        expectedVerzio: null,
        munkalap: testMunkalap
      }
    )
    expect(first.ok).toBe(true)
    expect(storedHash).toBeTruthy()

    let updateCalled = false
    const existing: CuttingPlanRow = {
      id: 'plan-1',
      tenant_id: 't1',
      quote_id: 'q1',
      machine_id: 'm1',
      verzio: 1,
      kiadas: 0,
      motor_verzio: MOTOR_VERZIO,
      panels_fingerprint: first.ok ? first.panelsFingerprint : '',
      tartalom_hash: storedHash,
      plan,
      csoportok: {},
      alap_plan: plan,
      source: 'optimize',
      saved_by: null,
      created_at: '',
      updated_at: 't1',
      gepre_kuldve_at: null,
      gepre_kuldve_kiadas: null,
      gepre_kuldve_machine_name: null,
      gepre_kuldve_machine_id: null,
      gepre_kuldve_files: null,
      gepre_torles_pending_files: null,
      gepre_torles_pending_machine_name: null,
      gepre_torles_pending_at: null
    }
    const second = await saveCuttingPlanCore(
      baseDeps({
        existing,
        update: async () => {
          updateCalled = true
          return {
            ok: true,
            id: 'plan-1',
            verzio: 2,
            kiadas: 0,
            updated_at: 't2'
          }
        }
      }),
      {
        quoteId: 'q1',
        machineId: 'm1',
        plan,
        csoportok: {},
        source: 'manual',
        expectedVerzio: 1,
        munkalap: testMunkalap
      }
    )
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.unchanged).toBe(true)
      expect(second.verzio).toBe(1)
    }
    expect(updateCalled).toBe(false)
  })

  it('update patch nem tartalmaz kiadas mezőt', async () => {
    const existingPlan = makePlan({})
    const existing: CuttingPlanRow = {
      id: 'plan-1',
      tenant_id: 't1',
      quote_id: 'q1',
      machine_id: 'm1',
      verzio: 1,
      kiadas: 0,
      motor_verzio: MOTOR_VERZIO,
      panels_fingerprint: 'x',
      tartalom_hash: 'y',
      plan: existingPlan,
      csoportok: {},
      alap_plan: existingPlan,
      source: 'optimize',
      saved_by: null,
      created_at: '',
      updated_at: '',
      gepre_kuldve_at: null,
      gepre_kuldve_kiadas: null,
      gepre_kuldve_machine_name: null,
      gepre_kuldve_machine_id: null,
      gepre_kuldve_files: null,
      gepre_torles_pending_files: null,
      gepre_torles_pending_machine_name: null,
      gepre_torles_pending_at: null
    }
    let patchKeys: string[] = []
    await saveCuttingPlanCore(
      baseDeps({
        existing,
        update: async ({ patch }) => {
          patchKeys = Object.keys(patch)
          return {
            ok: true,
            id: 'plan-1',
            verzio: 2,
            kiadas: 0,
            updated_at: ''
          }
        }
      }),
      {
        quoteId: 'q1',
        machineId: 'm1',
        plan: makePlan({}),
        csoportok: {},
        source: 'manual',
        expectedVerzio: 1,
        munkalap: testMunkalap
      }
    )
    expect(patchKeys).not.toContain('kiadas')
  })
})

describe('kiadas írás csak RPC-n keresztül', () => {
  it('app kód nem írja a kiadas mezőt / kiadasok táblát (csak RPC)', () => {
    const root = join(process.cwd(), 'src')
    for (const rel of [
      'lib/quotes/cutting-plan-actions.ts',
      'lib/quotes/cutting-plan-save.ts',
      'lib/quotes/cutting-plan-queries.ts',
      'lib/quotes/cutting-plan-kiadas.ts',
      'components/quotes/szabas-terkep-client.tsx'
    ]) {
      let src: string
      try {
        src = readFileSync(join(root, rel), 'utf8')
      } catch {
        continue
      }
      const code = src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
      // Írás tiltva: közvetlen insert/update a kiadasok táblába vagy kiadas mezőre
      expect(code).not.toMatch(
        /\.from\(\s*['"]quote_cutting_plan_kiadasok['"]\s*\)\s*\.(?:insert|update|upsert)/
      )
      expect(code).not.toMatch(
        /\.(?:update|insert)\s*\(\s*\{[^}]*\bkiadas\s*:/
      )
    }
    // RPC hívás csak az actions-ben
    const actions = readFileSync(
      join(root, 'lib/quotes/cutting-plan-actions.ts'),
      'utf8'
    )
    expect(actions).toMatch(/\.rpc\(\s*['"]kiad_szabasterv['"]/)
    const saveSrcOnly = readFileSync(
      join(root, 'lib/quotes/cutting-plan-save.ts'),
      'utf8'
    )
    expect(saveSrcOnly).not.toMatch(/\.rpc\(\s*['"]kiad_szabasterv['"]/)
    const saveSrc = readFileSync(
      join(root, 'lib/quotes/cutting-plan-save.ts'),
      'utf8'
    )
    expect(saveSrc).toMatch(/kiadas SZÁNDÉKOSAN nincs/g)
    // insert és update patch sem tartalmazhat kiadas-t
    expect(saveSrc).not.toMatch(
      /deps\.(?:insert|update)\s*\(\s*\{[^}]*\bkiadas\s*:/
    )
    const insertCall = saveSrc.match(
      /deps\.insert\(\{([\s\S]*?)\}\)/
    )?.[1]
    expect(insertCall).toBeTruthy()
    expect(insertCall!).not.toMatch(/\bkiadas\s*:/)
    const patchBlock = saveSrc.match(/patch:\s*\{([\s\S]*?)\n\s*\}/)?.[1]
    expect(patchBlock).toBeTruthy()
    expect(patchBlock!).not.toMatch(/\bkiadas\s*:/)

    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261078_quote_cutting_plans.sql'),
      'utf8'
    )
    expect(sql).toContain('function public.kiad_szabasterv')
    expect(sql).toContain('insert into public.quote_cutting_plan_kiadasok')

    const pipelineSql = readFileSync(
      join(
        process.cwd(),
        'supabase/migrations/20261083_gyartasba_adas_turinova.sql'
      ),
      'utf8'
    )
    expect(pipelineSql).toContain('function public.gyartasba_adas_turinova')
    expect(pipelineSql).toContain('quote_cutting_plan_kiadasok')
    expect(pipelineSql).toMatch(/status\s*=\s*'in_production'/)
    expect(pipelineSql).toContain('p_machine_id <> t.machine_id')
    expect(pipelineSql).toContain('rendeles_vonalkod')
    expect(pipelineSql).toMatch(/\^R-B/)

    const guardsSql = readFileSync(
      join(
        process.cwd(),
        'supabase/migrations/20261084_gyartasba_adas_turinova_guards.sql'
      ),
      'utf8'
    )
    expect(guardsSql).toContain('drop function if exists public.gyartasba_adas_turinova')
    expect(guardsSql).toContain('p_machine_id <> t.machine_id')
    expect(guardsSql).toContain('rendeles_vonalkod')
  })
})
