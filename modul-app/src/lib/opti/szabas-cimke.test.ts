import { describe, expect, it } from 'vitest'
import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { OptiEdgeMaterialOption } from '@/lib/opti/queries'
import {
  anyagCimkeNev,
  CimkeEdgeError,
  cimkeTooManyEdgesMessage,
  panelEdgeCimke,
  resolveOrderPanel,
  sanitizeCimkeMegjegyzes
} from '@/lib/opti/szabas-cimke'
import {
  buildGyartasiSorok,
  listCimkeEdgeErrors
} from '@/lib/opti/gyartasi-sorok'
import { CSIK_ALAP } from '@/lib/opti/engine/csikok'
import { gabbianiFajlok, sigmaFajlok, type DarabAdat } from '@/lib/opti/engine/savos-kimenet'
import type { Beallitas, Tabla } from '@/lib/opti/engine/szabasterkep'
import { olvasXPrg } from '@/lib/opti/engine/xprg'
import { olvasSigma } from '@/lib/opti/engine/sigma012'

function edge(
  id: string,
  machine_code: string,
  thickness_mm: number
): OptiEdgeMaterialOption {
  return {
    id,
    type: 'ABS',
    decor: 'Színazonos',
    width_mm: 22,
    thickness_mm,
    favourite_priority: null,
    manufacturer_name: '',
    machine_code,
    price_net: 0,
    allowance_mm: 0,
    vat_rate_percent: 27
  }
}

function panel(
  partial: Partial<OptiPanelDraft> & Pick<OptiPanelDraft, 'grainMm' | 'crossMm'>
): OptiPanelDraft {
  return {
    id: 'p1',
    sheetMaterialId: 's1',
    sheetMaterialName: 'Teszt',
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

const ABS2 = edge('abs2', 'ABS2', 2)
const FOIL4 = edge('foil4', '4', 0.4)
const FALC = edge('falc', 'FALC', 0)
const ABS2_DUP = edge('abs2b', 'ABS2', 2)

const byId = new Map(
  [ABS2, FOIL4, FALC, ABS2_DUP].map((e) => [e.id, e] as const)
)

describe('panelEdgeCimke — VÉGLEGES szabály', () => {
  it('590×520, mind a 4 él ABS2', () => {
    const p = panel({
      grainMm: 590,
      crossMm: 520,
      edgeAId: ABS2.id,
      edgeBId: ABS2.id,
      edgeCId: ABS2.id,
      edgeDId: ABS2.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r).toMatchObject({
      el1: '2-2',
      el1Nev: 'ABS2',
      el2: '0-0',
      el2Nev: ''
    })
  })

  it('A,B,D = 4, C = FALC → FALC második', () => {
    const p = panel({
      grainMm: 100,
      crossMm: 50,
      edgeAId: FOIL4.id,
      edgeBId: FOIL4.id,
      edgeDId: FOIL4.id,
      edgeCId: FALC.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r).toMatchObject({
      el1: '1-2',
      el1Nev: '4',
      el2: '1-0',
      el2Nev: 'FALC'
    })
  })

  it('csak C = FALC → első hely', () => {
    const p = panel({
      grainMm: 100,
      crossMm: 50,
      edgeCId: FALC.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r).toMatchObject({
      el1: '1-0',
      el1Nev: 'FALC',
      el2: '0-0',
      el2Nev: ''
    })
  })

  it('A = ABS2, C = 4 → vékonyabb (4) előre', () => {
    const p = panel({
      grainMm: 100,
      crossMm: 50,
      edgeAId: ABS2.id,
      edgeCId: FOIL4.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r).toMatchObject({
      el1: '1-0',
      el1Nev: '4',
      el2: '1-0',
      el2Nev: 'ABS2'
    })
  })

  it('két edge_materials sor azonos machine_code-dal → összevonva', () => {
    const p = panel({
      grainMm: 200,
      crossMm: 100,
      edgeAId: ABS2.id,
      edgeCId: ABS2_DUP.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r).toMatchObject({
      el1: '2-0',
      el1Nev: 'ABS2',
      el2: '0-0',
      el2Nev: ''
    })
  })

  it('hiányzó machine_code → hiba', () => {
    const empty = edge('empty', '', 1)
    const map = new Map([[empty.id, empty]])
    const p = panel({ grainMm: 10, crossMm: 10, edgeAId: empty.id })
    expect(() => panelEdgeCimke(p, map)).toThrow(CimkeEdgeError)
  })

  it('>2 élanyag FALC nélkül → hiba-üzenet', () => {
    const third = edge('abs1', 'ABS1', 1)
    const map = new Map([...byId, [third.id, third]])
    const p = panel({
      grainMm: 10,
      crossMm: 10,
      edgeAId: ABS2.id,
      edgeBId: FOIL4.id,
      edgeCId: third.id
    })
    expect(() => panelEdgeCimke(p, map)).toThrow(CimkeEdgeError)
    expect(() => panelEdgeCimke(p, map)).toThrow(
      cimkeTooManyEdgesMessage(3)
    )
  })

  it('750×510 ABS2 + FALC + 4 → FALC a megjegyzésbe, el1/el2 a két él', () => {
    const p = panel({
      grainMm: 750,
      crossMm: 510,
      edgeAId: ABS2.id,
      edgeBId: FOIL4.id,
      edgeCId: FALC.id,
      edgeDId: FOIL4.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r.el1Nev).toBe('4')
    expect(r.el2Nev).toBe('ABS2')
    expect(r.el1).toBe('0-2')
    expect(r.el2).toBe('1-0')
    expect(r.megjegyzes).toMatch(/^FALC 1-0/)
    expect(r.megjegyzes).not.toMatch(/,\s*falc$/i)
  })

  it('FALC overflow + marking „falc” → csak FALC h-sz (+ egyéb)', () => {
    const p = panel({
      grainMm: 750,
      crossMm: 510,
      marking: 'falc',
      edgeAId: ABS2.id,
      edgeBId: FOIL4.id,
      edgeCId: FALC.id,
      edgeDId: FOIL4.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r.megjegyzes).toBe('FALC 1-0')
  })

  it('FALC overflow + marking „falc, ajtó” → FALC 1-0, ajtó', () => {
    const p = panel({
      grainMm: 750,
      crossMm: 510,
      marking: 'falc, ajtó',
      edgeAId: ABS2.id,
      edgeBId: FOIL4.id,
      edgeCId: FALC.id,
      edgeDId: FOIL4.id
    })
    const r = panelEdgeCimke(p, byId)
    expect(r.megjegyzes).toBe('FALC 1-0, ajtó')
  })

  it('sanitizeCimkeMegjegyzes: FALC 1-0, falc → FALC 1-0', () => {
    expect(sanitizeCimkeMegjegyzes('FALC 1-0, falc')).toBe('FALC 1-0')
    expect(sanitizeCimkeMegjegyzes('FALC 1-0, FALC')).toBe('FALC 1-0')
    expect(sanitizeCimkeMegjegyzes('falc, szétv 2db 35')).toBe(
      'falc, szétv 2db 35'
    )
  })

  it('ABS2 + 4 + 2 FALC nélkül → 3 élanyag hiba', () => {
    const abs2mm = edge('abs2mm', '2', 2)
    const map = new Map([...byId, [abs2mm.id, abs2mm]])
    const p = panel({
      grainMm: 750,
      crossMm: 510,
      edgeAId: ABS2.id,
      edgeBId: FOIL4.id,
      edgeCId: abs2mm.id
    })
    expect(() => panelEdgeCimke(p, map)).toThrow(
      cimkeTooManyEdgesMessage(3)
    )
  })

  it('machine_code >12 → warning', () => {
    const long = edge('long', 'VERYLONGCODE99', 1)
    const map = new Map([[long.id, long]])
    const p = panel({ grainMm: 10, crossMm: 10, edgeAId: long.id })
    const r = panelEdgeCimke(p, map)
    expect(r.warnings.some((w) => w.includes('12'))).toBe(true)
  })
})

describe('resolveOrderPanel + méret', () => {
  it('2535×572 a rendelésből, placement id -sorszámmal', () => {
    const p = panel({ id: 'ord-1', grainMm: 2535, crossMm: 572 })
    const hit = resolveOrderPanel('ord-1-3', [p])
    expect(hit.grainMm).toBe(2535)
    expect(hit.crossMm).toBe(572)
  })

  it('hiányzó rendeléssor → hiba', () => {
    expect(() => resolveOrderPanel('nincs-1', [])).toThrow(CimkeEdgeError)
  })
})

describe('anyagCimkeNev', () => {
  it('kód + név', () => {
    expect(anyagCimkeNev('200-FS02-18', 'Fekete')).toBe('200-FS02-18 Fekete')
  })

  it('ha a név már a kóddal kezdődik, nem dupláz', () => {
    expect(anyagCimkeNev('200-FS02-18', '200-FS02-18 Fekete')).toBe(
      '200-FS02-18 Fekete'
    )
  })

  it('kötőjel/szóköz eltérésnél sem dupláz — U702', () => {
    expect(anyagCimkeNev('U702-ST9-18', 'U702 ST9 18 Kasmír szürke')).toBe(
      'U702-ST9-18 Kasmír szürke'
    )
  })

  it('legfeljebb 40 karakter', () => {
    const out = anyagCimkeNev(
      'U702-ST9-18',
      'U702 ST9 18 Kasmír szürke Extra Hosszú Név Ami Túlcsordul'
    )
    expect(out.length).toBeLessThanOrEqual(40)
    expect(out.startsWith('U702-ST9-18')).toBe(true)
  })
})

describe('FALC machine_code', () => {
  it('kisbetűs falc → FALC a címkén, sorrend case-insensitive', () => {
    const falcLower = edge('falcL', 'falc', 0)
    const map = new Map([[FOIL4.id, FOIL4], [falcLower.id, falcLower]])
    const p = panel({
      grainMm: 100,
      crossMm: 50,
      edgeAId: FOIL4.id,
      edgeBId: FOIL4.id,
      edgeDId: FOIL4.id,
      edgeCId: falcLower.id
    })
    const r = panelEdgeCimke(p, map)
    expect(r).toMatchObject({
      el1: '1-2',
      el1Nev: '4',
      el2: '1-0',
      el2Nev: 'FALC'
    })
  })
})

describe('buildGyartasiSorok — soft fail címkehiba', () => {
  it('ABS2 + 4 + 2 FALC nélkül → oldal nem omol, hiba listázható', () => {
    const abs2mm = edge('abs2mm', '2', 2)
    const edges = [ABS2, FOIL4, abs2mm]
    const bad = panel({
      id: 'bad',
      sheetMaterialId: 'mat-bad',
      grainMm: 750,
      crossMm: 510,
      edgeAId: ABS2.id,
      edgeBId: FOIL4.id,
      edgeCId: abs2mm.id
    })
    const good = panel({
      id: 'good',
      sheetMaterialId: 'mat-good',
      grainMm: 600,
      crossMm: 400,
      edgeAId: ABS2.id,
      edgeBId: ABS2.id
    })
    expect(() =>
      buildGyartasiSorok([bad, good], edges, CSIK_ALAP)
    ).not.toThrow()
    const errs = listCimkeEdgeErrors([bad, good], edges)
    expect(errs).toHaveLength(1)
    expect(errs[0]).toMatchObject({
      panelId: 'bad',
      sheetMaterialId: 'mat-bad',
      message: cimkeTooManyEdgesMessage(3)
    })
    const sorok = buildGyartasiSorok([bad, good], edges, CSIK_ALAP)
    expect(sorok.some((s) => s.forrasPanelId === 'good')).toBe(true)
    expect(sorok.some((s) => s.forrasPanelId === 'bad')).toBe(true)
  })
})

describe('mindkét gép fájlja azonos címkeadat', () => {
  it('Campo / cimke mezők egyeznek', () => {
    const be: Beallitas = {
      hossz: 2800,
      szel: 2070,
      furesz: 5,
      szelezes: 20,
      hatsoSzelezes: 5,
      forgathato: true,
      vVagas: true
    }
    const tabla: Tabla = {
      savok: [
        {
          szeletek: [
            {
              darabok: [{ id: 'p1-1', szel: 520, mag: 590 }]
            }
          ]
        }
      ]
    }
    const adat: Record<string, DarabAdat> = {
      'p1-1': {
        hossz: 590,
        szel: 520,
        el1: '2-2',
        el1Nev: 'ABS2',
        el2: '0-0',
        el2Nev: '',
        megjegyzes: undefined,
        szaliranyos: true
      }
    }
    const munka = {
      nev: 'teszt_cimke',
      datum: '16/12/2026',
      vevo: 'Dorogi János',
      anyagKod: '200-FS02-18',
      anyagNev: '200-FS02-18 Fekete',
      vastagsag: 18
    }
    const gab = gabbianiFajlok([tabla], be, adat, munka)
    const sig = sigmaFajlok(
      [tabla],
      { ...be, furesz: 4.4, hatsoSzelezes: 4.4 },
      adat,
      munka
    )
    const xprg = gab.find((f) => f.nev.endsWith('.xPrg'))!
    const prg = sig.find((f) => f.nev.includes('prg/') && f.nev.endsWith('.012'))!
    const xv = olvasXPrg(xprg.tartalom as string)
    const sv = olvasSigma(
      new TextDecoder('windows-1250').decode(prg.tartalom as Uint8Array)
    )
    const xc = xv.cimkek[0]!
    const sc = sv.cimkek[0]!
    expect(xc.attr.Campo14).toBe(sc.vevo)
    expect(xc.attr.Campo15).toBe(sc.megjegyzes)
    expect(xc.attr.Campo16).toBe(sc.anyagNev)
    expect(Number(xc.attr.Campo17)).toBe(sc.hossz)
    expect(Number(xc.attr.Campo18)).toBe(sc.szel)
    expect(xc.attr.Campo19).toBe(sc.el1)
    expect(xc.attr.Campo20).toBe(sc.el2)
    expect(xc.attr.Campo21).toBe(sc.el1Nev)
    expect(xc.attr.Campo22).toBe(sc.el2Nev)
    expect(xc.attr.Campo23).toBe(sc.vevo)
    expect(xc.attr.Campo17).toBe('590.00')
    expect(xc.attr.Campo18).toBe('520.00')
    expect(xc.attr.Campo19).toBe('2-2')
    expect(xc.attr.Campo21).toBe('ABS2')
  })
})
