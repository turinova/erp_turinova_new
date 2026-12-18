import { describe, expect, it } from 'vitest'
import minta from './minta-terv.json'
import { savosOptimalizalas, type Alkatresz, type SavosTerv } from './savos'
import { forgatasokSzama, MOTOR_VERZIO, savosEredmeny } from './savos-adapter'
import { gabbianiFajlok, sigmaFajlok, szinekAnyaghoz, terkepSvg, type DarabAdat } from './savos-kimenet'
import { autoHely, ejt, elhelyez, keres, tablaBeallitas, tullogas, uresTablakLe, vaghato, varakozoba, type AnyagTerv, type Beallitas } from './szabasterkep'
import { olvasXPrg } from './xprg'
import { olvasSigma } from './sigma012'

const b: Beallitas = { hossz: 2800, szel: 2070, furesz: 5, szelezes: 20, hatsoSzelezes: 5, forgathato: true, vVagas: true }
const fut = (p: Alkatresz[], o: Partial<Beallitas> = {}, idoMs = 300) => {
  const x = { ...b, ...o }
  return { x, t: savosOptimalizalas(p, { tablaHossz: x.hossz, tablaSzel: x.szel, furesz: x.furesz, szelezesAlul: x.szelezes, szelezesBal: x.szelezes, forgathato: x.forgathato, vVagas: x.vVagas, idoMs }) }
}
/** Minden, ami miatt a gép ne tudná levágni. */
function ellenoriz(p: Alkatresz[], t: SavosTerv, x: Beallitas) {
  expect(tullogas({ tablak: t.tablak, varakozo: [] }, { ...x, hatsoSzelezes: x.furesz })).toBeLessThan(0.01)
  expect(vaghato({ tablak: t.tablak, varakozo: [] }, x)).toBe(true)
  const mind = t.tablak.flatMap((q) => elhelyez(q, x).darabok)
  expect(new Set(mind.map((d) => d.id)).size).toBe(mind.length)
  expect(mind.length + t.kimaradt.length).toBe(p.reduce((a, q) => a + q.db, 0))
  for (const d of mind) {
    const e = p.find((q) => d.id.replace(/-\d+$/, '') === q.id)!
    const all = d.szel === e.hossz && d.mag === e.szel
    expect(all || (x.forgathato && d.szel === e.szel && d.mag === e.hossz)).toBe(true)
  }
  for (const q of t.tablak) {
    const d = elhelyez(q, x).darabok
    d.forEach((m, i) => d.slice(i + 1).forEach((n) => expect(m.x < n.x + n.szel + x.furesz - 0.1 && n.x < m.x + m.szel + x.furesz - 0.1 && m.y < n.y + n.mag + x.furesz - 0.1 && n.y < m.y + m.mag + x.furesz - 0.1).toBe(false)))
  }
}
const ali: Alkatresz[] = (minta as [string, number, number][][][][]).flat(3).map(([id, s, m]) => ({ id, hossz: Math.max(s, m), szel: Math.min(s, m), db: 1 }))

describe('sávos optimalizáló', () => {
  it('valós rendelés (48 darab, Sigma): nem rosszabb a Korpusznál', () => {
    const { x, t } = fut(ali, { furesz: 4.4, vVagas: false }, 1000)
    ellenoriz(ali, t, x)
    expect(t.tablak.length).toBeLessThanOrEqual(5)
    const r = t.tablak.map((q) => elhelyez(q, x))
    expect(Math.max(...r.flatMap((q) => q.maradek.filter((m) => m.szel === 2800).map((m) => m.mag)))).toBeGreaterThanOrEqual(1011)
    expect(Math.max(...r.map((q) => q.sorok))).toBeLessThanOrEqual(100)
  })
  it('szálirányos anyagot nem forgat', () => {
    const p = [{ id: 'a', hossz: 716, szel: 396, db: 20 }, { id: 'b', hossz: 300, szel: 900, db: 6 }]
    const { x, t } = fut(p, { forgathato: false })
    ellenoriz(p, t, x)
  })
  it('a túl nagy darab kimarad, és nem nyit üres táblát', () => {
    const { t } = fut([{ id: 'nagy', hossz: 3000, szel: 600, db: 1 }])
    expect(t.tablak).toHaveLength(0)
    expect(t.kimaradt).toEqual([{ id: 'nagy-1', hossz: 3000, szel: 600 }])
    expect(fut([]).t.tablak).toHaveLength(0)
  })
  it('véletlen rendelések mind vághatók', () => {
    let s = 11
    const R = (n: number) => (s = (s * 16807) % 2147483647) % n
    for (let i = 0; i < 24; i++) {
      const p = Array.from({ length: 3 + R(12) }, (_, k) => ({ id: `p${k}`, hossz: 100 + R(1900), szel: 60 + R(900), db: 1 + R(6) }))
      const { x, t } = fut(p, { forgathato: i % 3 > 0, vVagas: i % 2 > 0, furesz: i % 2 ? 5 : 4.4 }, 60)
      ellenoriz(p, t, x)
    }
  }, 30000)
})

describe('kimenet', () => {
  const { x, t } = fut(ali)
  const adat: Record<string, DarabAdat> = Object.fromEntries(ali.map((a) => [`${a.id}-1`, { hossz: a.hossz, szel: a.szel, nev: 'Oldal', el1: '1-0', el1Nev: 'ABS2' }]))
  it('Gabbiani-fájl: visszaolvasva ugyanaz a terv', () => {
    const f = gabbianiFajlok(t.tablak, x, adat, { nev: 'proba_1216_121', datum: '16/12/2026', vevo: 'Próba & Társa', anyagKod: '121-FS01-18', anyagNev: '121-FS01-18 Hideg Fehér', vastagsag: 18 })
    expect(f).toHaveLength(t.tablak.length + 1)
    let cimkek = 0
    t.tablak.forEach((q, i) => {
      const v = olvasXPrg(f[i].tartalom)
      cimkek += v.cimkek.length
      expect(v.savok.map((s) => s.szeletek.map((z) => z.szel))).toEqual(q.savok.map((s) => s.szeletek.map((z) => Math.max(...z.darabok.map((d) => d.szel)))))
      expect(v.cimkek).toHaveLength(elhelyez(q, x).darabok.length)
      expect(v.cimkek[0].attr.Campo14).toBe('Próba & Társa')
    })
    expect(cimkek).toBe(48)
  })
  it('Sigma-fájl: V vágással, windows-1250 kódolással, visszaolvasva ugyanaz', () => {
    const { x: sx, t: st } = fut(ali, { furesz: 4.4 })
    const f = sigmaFajlok(st.tablak, sx, adat, { nev: 'proba_1216_121', datum: '16/12/2026', vevo: 'Szabó Győző, Kft', anyagKod: '121-FS01-18', anyagNev: '121-FS01-18 Hideg Fehér', vastagsag: 18 })
    expect(f.map((q) => q.nev).at(-1)).toBe('lst/proba_1216_121.012')
    const v = f.slice(0, -1).map((q) => olvasSigma(new TextDecoder('windows-1250').decode(q.tartalom)))
    expect(v.flatMap((q) => q.cimkek)).toHaveLength(48)
    expect(v[0].cimkek[0].vevo).toBe('Szabó Győző Kft')
    expect(v[1].cimkek[0].azonosito.startsWith('002_')).toBe(true)
    v.forEach((q, i) => expect(q.savok.map((s) => s.szeletek.map((z) => z.sorok.map((u) => u.darabok.map((d) => [d.szel, d.mag]))))).toEqual(st.tablak[i].savok.map((s) => s.szeletek.map((z) => z.darabok.map((d) => [[d.szel, d.mag]])))))
  })
  it('vágástérkép SVG', () => {
    const svg = terkepSvg(t.tablak[0], x, adat, szinekAnyaghoz(adat))
    expect(svg).toContain('viewBox="0 0 2800 2070"')
    expect(svg).not.toMatch(/NaN|undefined/)
  })
  it('a régi API válaszát adja, felülről mért Y-nal', () => {
    const r = savosEredmeny({ id: 'm', name: 'Fehér', parts: ali.map((a) => ({ id: a.id, w_mm: a.szel, h_mm: a.hossz, qty: 1, allow_rot_90: true, grain_locked: false })), board: { w_mm: 2070, h_mm: 2800, trim_top_mm: 20, trim_left_mm: 20, trim_right_mm: 0, trim_bottom_mm: 0 }, params: { kerf_mm: 5 } }, { allas: 'fekvo' })
    expect(r.placements).toHaveLength(48)
    expect(r.metrics.boards_used).toBe(r.terv.length)
    expect(Math.max(...r.placements.map((p) => p.y_mm + p.h_mm))).toBe(2050)
    expect(Math.min(...r.placements.map((p) => p.y_mm))).toBeGreaterThanOrEqual(20)
    expect(Math.max(...r.placements.map((p) => p.x_mm + p.w_mm))).toBeLessThanOrEqual(2790)
  })
  it('2780-as darabnál az egész anyag 10 mm-es szélezést kap, a többinél marad 20', () => {
    const m = (h: number) => savosEredmeny({ id: 'm', name: 'x', parts: [{ id: 'a', w_mm: 210, h_mm: h, qty: 3, allow_rot_90: true, grain_locked: false }], board: { w_mm: 2070, h_mm: 2800, trim_top_mm: 0, trim_left_mm: 20, trim_right_mm: 0, trim_bottom_mm: 20 }, params: { kerf_mm: 5 } }, { idoMs: 100 })
    expect([m(2780).unplaced.length, m(2780).beallitas.szelezes, m(2780).szelezesCsokkentve]).toEqual([0, 10, true])
    expect([m(2700).unplaced.length, m(2700).beallitas.szelezes, m(2700).szelezesCsokkentve]).toEqual([0, 20, false])
    expect(m(2795).unplaced).toHaveLength(3)
  })
  it('azonos táblaszámnál kevesebbet forgat', () => {
    const p = [[2504, 600, 6], [1220, 400, 2], [1014, 400, 2], [744, 400, 2], [1800, 400, 2], [688, 595, 21], [1014, 395, 5], [744, 395, 3]].map(([hossz, szel, db], i) => ({ id: `p${i}`, hossz, szel, db }))
    const f = (forgatasMm: number) => savosOptimalizalas(p, { tablaHossz: 2800, tablaSzel: 2070, furesz: 5, szelezesAlul: 20, szelezesBal: 20, forgathato: true, vVagas: true, idoMs: 1000, forgatasMm, maxForgatas: 99, maxUjraVagas: 9999 }).tablak
    const ossz = (t: ReturnType<typeof f>) => t.reduce((a, q) => a + forgatasokSzama(q, 5), 0)
    const [regi, uj] = [f(0), f(40)]
    expect(uj.length).toBe(regi.length)
    expect(ossz(uj)).toBeLessThan(ossz(regi))
  }, 10000)
  it('táblánkénti korlát, ha valaki beállítja: 3 fölé csak táblaspórolásért, 6 fölé soha', () => {
    const R = (() => { let s = 11; return (n: number) => (s = (s * 16807) % 2147483647) % n })()
    const max = (t: { tablak: Parameters<typeof forgatasokSzama>[0][] }) => Math.max(...t.tablak.map((q) => forgatasokSzama(q, 5)))
    for (let i = 0; i < 12; i++) {
      const p = Array.from({ length: 8 + R(12) }, (_, k) => ({ id: `p${k}`, hossz: 150 + R(900), szel: 130 + R(500), db: 1 + R(4) }))
      const o = { tablaHossz: 2800, tablaSzel: 2070, furesz: 5, szelezesAlul: 20, szelezesBal: 20, szelezesFelul: 20, szelezesJobb: 10, forgathato: true, vVagas: true, idoMs: 200 }
      const szigoru = savosOptimalizalas(p, { ...o, maxForgatasTablaert: 3, idoMs: 400 })
      const laza = savosOptimalizalas(p, { ...o, maxForgatas: 3, maxForgatasTablaert: 6 })
      expect(max(szigoru)).toBeLessThanOrEqual(3)
      expect(max(laza)).toBeLessThanOrEqual(6)
      if (max(laza) > 3) expect(laza.tablak.length).toBeLessThanOrEqual(szigoru.tablak.length)
    }
  }, 30000)
  it('a szigorú határ és az újravágás hossza betartva', () => {
    for (const vVagas of [true, false]) {
      const { x, t } = fut(ali, { vVagas }, 500)
      ellenoriz(ali, t, x)
      expect(Math.max(...t.tablak.map((q) => forgatasokSzama(q, 5)))).toBeLessThanOrEqual(6)
      for (const s of t.tablak.flatMap((q) => q.savok)) {
        const mag = s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + x.furesz, -x.furesz))
        s.szeletek.forEach((z, i) => {
          if (z.darabok.length > 1 || mag[i] < Math.max(...mag) - 0.05) expect(Math.max(...z.darabok.map((d) => d.szel))).toBeLessThanOrEqual(1500)
        })
      }
    }
  })
  it('felül ugyanannyi marad, mint alul, jobbra legalább 10 mm', () => {
    const e = (h_mm: number, w_mm: number) => savosEredmeny({ id: 'm', name: 'x', parts: [{ id: 'a', w_mm, h_mm, qty: 1, allow_rot_90: false, grain_locked: true }], board: { w_mm: 2070, h_mm: 2800, trim_top_mm: 0, trim_left_mm: 20, trim_right_mm: 0, trim_bottom_mm: 20 }, params: { kerf_mm: 5 } }, { idoMs: 50, allas: 'fekvo' })
    const sz = (h: number, w: number) => { const { beallitas: b, unplaced } = e(h, w); return [b.szelezes, b.felsoSzelezes, b.hatsoSzelezes, unplaced.length] }
    expect(sz(2770, 2030)).toEqual([20, 20, 10, 0])
    expect(sz(2500, 2031)).toEqual([10, 10, 10, 0]) // 2030 fölött csak 10-es szélezéssel fér fel
    expect(sz(2780, 600)).toEqual([10, 10, 10, 0])
    expect(sz(2785, 600)).toEqual([10, 10, 5, 0])
    expect(sz(2500, 2051)[3]).toBe(1)
  })
})

describe('álló tábla', () => {
  const R = (() => { let s = 7; return (n: number) => (s = (s * 16807) % 2147483647) % n })()
  const rendeles = () => Array.from({ length: 4 + R(10) }, (_, k) => ({ id: `p${k}`, hossz: 150 + R(1800), szel: 130 + R(800), db: 1 + R(6) }))
  const be = (forgathato: boolean): Beallitas => ({ ...b, szelezes: 20, felsoSzelezes: 20, hatsoSzelezes: 10, forgathato })
  const terv = (p: Alkatresz[], x: Beallitas, allas: 'allo' | 'vegyes') =>
    savosOptimalizalas(p, { tablaHossz: 2800, tablaSzel: 2070, furesz: 5, szelezesAlul: 20, szelezesBal: 20, szelezesFelul: 20, szelezesJobb: 10, forgathato: x.forgathato, vVagas: true, idoMs: 80, allas })
  /** A szálirányos darab hossza mindig a tábla 2800-as oldalával fut. */
  const szalJo = (t: AnyagTerv, p: Alkatresz[]) =>
    t.tablak.every((q) => q.savok.every((s) => s.szeletek.every((z) => z.darabok.every((d) => {
      const e = p.find((r) => d.id.replace(/-\d+$/, '') === r.id)!
      return q.allo ? d.mag === e.hossz && d.szel === e.szel : d.szel === e.hossz && d.mag === e.szel
    }))))
  it('vágható, minden darab megvan, a szálirány jó', () => {
    let allok = 0
    for (let i = 0; i < 24; i++) {
      const p = rendeles()
      const x = be(i % 2 === 0)
      const t = terv(p, x, i % 3 ? 'vegyes' : 'allo')
      const a = { tablak: t.tablak, varakozo: [] }
      expect(tullogas(a, x)).toBe(0)
      expect(t.tablak.flatMap((q) => elhelyez(q, x).darabok).length + t.kimaradt.length).toBe(p.reduce((s, q) => s + q.db, 0))
      if (!x.forgathato) expect(szalJo(a, p)).toBe(true)
      for (const q of t.tablak) {
        const tb = tablaBeallitas(q, x)
        expect(Math.max(...q.savok.length ? elhelyez(q, x).darabok.map((d) => d.x + d.szel) : [0])).toBeLessThanOrEqual(tb.hossz - 10 + 0.01)
        if (q.allo) allok++
      }
    }
    expect(allok).toBeGreaterThan(5)
  }, 20000)
  it('álló tábla csak akkor lesz, ha megéri, és az egyforma állásúak egymás után jönnek', () => {
    for (let i = 0; i < 12; i++) {
      const p = rendeles()
      const x = be(i % 2 === 0)
      const vegyes = terv(p, x, 'vegyes').tablak
      for (const s of vegyes.filter((t) => t.allo).flatMap((t) => t.savok)) expect(Math.max(...s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + 5, -5)))).toBeLessThanOrEqual(2070)
      expect(vegyes.slice(1).filter((t, k) => !!t.allo !== !!vegyes[k].allo).length).toBeLessThanOrEqual(1)
    }
    const egy = terv([{ id: 'a', hossz: 900, szel: 600, db: 6 }], be(true), 'vegyes').tablak
    expect(egy.map((t) => !!t.allo)).toEqual([false])
  }, 20000)
  it('a válaszban benne van a motor változata', () => {
    const r = savosEredmeny({ id: 'm', name: 'x', parts: [{ id: 'a', w_mm: 400, h_mm: 600, qty: 2, allow_rot_90: true, grain_locked: false }], board: { w_mm: 2070, h_mm: 2800, trim_top_mm: 0, trim_left_mm: 20, trim_right_mm: 0, trim_bottom_mm: 20 }, params: { kerf_mm: 4.4 } }, { idoMs: 50 })
    expect(r.motorVerzio).toBe(MOTOR_VERZIO)
    expect(r.terv).toHaveLength(1)
  })
  it('a gépfájlban felcserélt táblaméret van', () => {
    const p = [{ id: 'a', hossz: 900, szel: 600, db: 6 }]
    const x = be(true)
    const t = terv(p, x, 'allo')
    const ad = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`a-${i + 1}`, { hossz: 900, szel: 600 }]))
    const m = { nev: 'n', datum: '', vevo: 'v', anyagKod: 'k', anyagNev: 'k', vastagsag: 18 }
    const g = olvasXPrg(gabbianiFajlok(t.tablak, x, ad, m)[0].tartalom)
    const s = olvasSigma(new TextDecoder('windows-1250').decode(sigmaFajlok(t.tablak, x, ad, m)[0].tartalom))
    expect([g.hossz, g.szel, s.hossz, s.szel]).toEqual([2070, 2800, 2070, 2800])
    expect(terkepSvg(t.tablak[0], x, ad, {})).toContain('viewBox="0 0 2070 2800"')
  })
  it('a szerkesztőben fekvő és álló tábla között a szálirány megmarad', () => {
    for (let k = 0; k < 8; k++) {
      const p = rendeles()
      const x = be(false)
      let a: AnyagTerv = { tablak: terv(p, x, 'vegyes').tablak, varakozo: [] }
      a = { ...a, tablak: [...a.tablak, { savok: [], allo: k % 2 === 0 }] }
      const db = a.tablak.flatMap((q) => elhelyez(q, x).darabok).length
      for (let i = 0; i < 120; i++) {
        const idk = [...a.tablak.flatMap((q) => elhelyez(q, x).darabok.map((d) => d.id)), ...a.varakozo.map((d) => d.id)]
        const id = idk[R(idk.length)]
        const ti = R(a.tablak.length)
        const mit = R(6)
        if (mit === 0 && !a.varakozo.some((d) => d.id === id)) a = varakozoba(a, id)
        else if (mit === 1) a = autoHely(a, ti, id, x) ?? a
        else {
          const e = ejt(a, ti, id, R(2800), R(2800), x)
          if (e.tipus === 'jo') a = e.terv
        }
        expect(tullogas(a, x)).toBe(0)
        expect(szalJo(a, p)).toBe(true)
        expect(a.tablak.flatMap((q) => elhelyez(q, x).darabok).length + a.varakozo.length).toBe(db)
      }
      for (const d of a.varakozo) expect(keres(a, d.id)!.szel).toBe(p.find((r) => d.id.replace(/-\d+$/, '') === r.id)!.hossz)
      expect(uresTablakLe(a).tablak.length).toBeGreaterThan(0)
    }
  }, 30000)
  it('az adapter fekve adja vissza az álló táblát a régi felületnek', () => {
    const r = savosEredmeny({ id: 'm', name: 'x', parts: [{ id: 'a', w_mm: 600, h_mm: 900, qty: 12, allow_rot_90: false, grain_locked: true }], board: { w_mm: 2070, h_mm: 2800, trim_top_mm: 0, trim_left_mm: 20, trim_right_mm: 0, trim_bottom_mm: 20 }, params: { kerf_mm: 5 } }, { idoMs: 100, allas: 'allo' })
    expect(r.placements.every((q) => q.w_mm === 900 && q.h_mm === 600 && q.x_mm >= 0 && q.x_mm + q.w_mm <= 2800 && q.y_mm >= 0 && q.y_mm + q.h_mm <= 2070)).toBe(true)
  })
})
