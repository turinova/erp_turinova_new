import { describe, expect, it } from 'vitest'
import type { MaterialData } from '@/lib/opti/optimization-types'
import { keskenyekElokeszitese, minSzelesseg } from './csikok'
import { tervHibak } from './ellenorzes'
import { savosEredmeny } from './savos-adapter'
import { gabbianiFajlok, sigmaFajlok, type DarabAdat, type Munka } from './savos-kimenet'
import { savosOptimalizalas, type Alkatresz } from './savos'
import type { Tabla } from './szabasterkep'
import { vagasiSor } from './vagasok'

type P = [string, number, number, number] // id, hossz, szel, db
const anyag = (p: P[], o: { hossz?: number; szel?: number; szal?: boolean; kerf?: number } = {}) =>
  ({ id: 'm', name: 'x', parts: p.map(([id, h_mm, w_mm, qty]) => ({ id, h_mm, w_mm, qty, allow_rot_90: !o.szal, grain_locked: !!o.szal })), board: { w_mm: o.szel ?? 2070, h_mm: o.hossz ?? 2800, trim_top_mm: 0, trim_left_mm: 20, trim_right_mm: 0, trim_bottom_mm: 20 }, params: { kerf_mm: o.kerf ?? 4.4 } }) as unknown as MaterialData
const munka: Munka = { nev: 'proba_1217_121', datum: '17/12/2026', vevo: 'Próba', anyagKod: '121-FS01-18', anyagNev: '121-FS01-18 Fehér', vastagsag: 18 }
const adatok = (p: P[], plusz: Partial<DarabAdat> = {}) => Object.fromEntries(p.flatMap(([id, hossz, szel, db]) => Array.from({ length: db }, (_, i) => [`${id}-${i + 1}`, { hossz, szel, ...plusz }])))

/** Minden kemény korlát egy helyen, a motortól független számolással. */
function ellenoriz(tablak: Tabla[], K: number, b: { hossz: number; szel: number; szelez: number; jobb: number; szal: boolean }, p: Alkatresz[]) {
  const volt = new Map<string, number>()
  for (const t of tablak) {
    const [L, W] = t.allo ? [b.szel, b.hossz] : [b.hossz, b.szel]
    let [y, sorok] = [b.szelez, 1]
    for (const s of t.savok) {
      const H = Math.max(...s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + K, -K)))
      if (t.allo) expect(H).toBeLessThanOrEqual(2070.01)
      let x = b.szelez
      sorok += 2
      for (const z of s.szeletek) {
        const w = Math.max(...z.darabok.map((d) => d.szel))
        const teli = z.darabok.length === 1 && Math.abs(z.darabok[0].mag - H) < 0.06
        const tobb = z.darabok.length > 1
        sorok += 1 + (teli ? Number(s.szeletek.length > 1) : z.darabok.reduce((n, d) => n + (d.szel < w - 0.06 || tobb ? 2 : 1), 0))
        if (!teli) {
          expect(w).toBeLessThanOrEqual(1500.01)
        }
        for (const d of z.darabok) {
          if (d.szel < w - 0.06) {
            expect(d.mag).toBeLessThanOrEqual(1500.01)
          }
          const id = d.id.slice(0, d.id.lastIndexOf('-'))
          const a = p.find((q) => q.id === id)!
          const jo = (h: number, v: number) => Math.abs(d.szel - h) < 0.01 && Math.abs(d.mag - v) < 0.01
          expect((t.allo ? jo(a.szel, a.hossz) : jo(a.hossz, a.szel)) || (!b.szal && (jo(a.szel, a.hossz) || jo(a.hossz, a.szel)))).toBe(true)
          volt.set(d.id, (volt.get(d.id) ?? 0) + 1)
        }
        x += w + K
      }
      expect(L - (x - K)).toBeGreaterThanOrEqual(b.jobb - 0.01)
      y += H + K
    }
    expect(W - (y - K)).toBeGreaterThanOrEqual(b.szelez - 0.01)
    expect(sorok).toBeLessThanOrEqual(100)
  }
  return volt
}

describe('szélsőséges esetek', () => {
  it('véletlen rendelések: minden korlát teljesül, és egy darab sem vész el', () => {
    let s = 4711
    const R = (a: number, z: number) => a + ((s = (s * 48271) % 2147483647) % (z - a + 1))
    for (let i = 0; i < 80; i++) {
      const fajta = i % 5
      const p: Alkatresz[] = Array.from({ length: R(1, fajta === 4 ? 3 : 14) }, (_, k) => {
        const id = `p-${k}` // kötőjel az azonosítóban is lehet
        if (fajta === 0) return { id, hossz: R(60, 2770), szel: R(60, 2030), db: R(1, 3) }
        if (fajta === 1) return { id, hossz: R(1500, 2770), szel: R(60, 900), db: R(1, 4) }
        if (fajta === 2) return { id, hossz: R(60, 160), szel: R(60, 160), db: R(1, 40) }
        if (fajta === 3) return { id, hossz: R(600, 20000) / 10, szel: R(600, 8000) / 10, db: R(1, 5) }
        return { id, hossz: 597, szel: R(1, 2) * 100 + 97, db: R(20, 60) }
      })
      const szal = i % 2 === 1
      const K = i % 4 < 2 ? 4.4 : 5
      const allas = (['vegyes', 'fekvo', 'allo'] as const)[i % 3]
      const t = savosOptimalizalas(p, { tablaHossz: 2800, tablaSzel: 2070, furesz: K, szelezesAlul: 20, szelezesBal: 20, szelezesFelul: 20, szelezesJobb: 10, forgathato: !szal, vVagas: true, idoMs: 60, allas })
      const volt = ellenoriz(t.tablak, K, { hossz: 2800, szel: 2070, szelez: 20, jobb: 10, szal }, p)
      expect([...volt.values()].every((n) => n === 1)).toBe(true)
      expect(tervHibak(t.tablak, { hossz: 2800, szel: 2070, furesz: K, szelezes: 20, felsoSzelezes: 20, hatsoSzelezes: 10, forgathato: !szal, vVagas: true })).toEqual([])
      const mind = p.flatMap((q) => Array.from({ length: q.db }, (_, n) => `${q.id}-${n + 1}`))
      expect([...volt.keys(), ...t.kimaradt.map((k) => k.id)].sort()).toEqual(mind.sort())
      if (allas !== 'allo') expect(t.kimaradt).toEqual([])
    }
  }, 60000)
  it('a keskenyebb darab oldalsó vágása sem lehet 1500 mm-nél hosszabb', () => {
    const p = [{ id: 'a', hossz: 1640, szel: 560, db: 4 }, { id: 'b', hossz: 600, szel: 380, db: 4 }, { id: 'c', hossz: 1640, szel: 520, db: 4 }]
    const t = savosOptimalizalas(p, { tablaHossz: 2800, tablaSzel: 2070, furesz: 5, szelezesAlul: 20, szelezesBal: 20, szelezesFelul: 20, szelezesJobb: 10, forgathato: true, vVagas: true, idoMs: 400, maxForgatas: 9, maxForgatasTablaert: 9 })
    for (const z of t.tablak.flatMap((q) => q.savok.flatMap((s) => s.szeletek))) {
      const w = Math.max(...z.darabok.map((d) => d.szel))
      for (const d of z.darabok) if (d.szel < w - 0.06) expect(d.mag).toBeLessThanOrEqual(1500)
    }
  })
  it('régi profil (maxForgatas 6) mellett is a kemény határ él', () => {
    const p = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, hossz: 300 + i * 37, szel: 180 + i * 29, db: 3 }))
    const t = savosOptimalizalas(p, { tablaHossz: 2800, tablaSzel: 2070, furesz: 5, szelezesAlul: 20, szelezesBal: 20, szelezesFelul: 20, szelezesJobb: 10, forgathato: true, vVagas: true, idoMs: 300, maxForgatas: 6, maxForgatasTablaert: 3 })
    ellenoriz(t.tablak, 5, { hossz: 2800, szel: 2070, szelez: 20, jobb: 10, szal: false }, p)
  })
  it('hibás bemenet: kimarad és látszik, nem tűnik el', () => {
    const r = savosEredmeny(anyag([['a', 600, 400, 2], ['nulla', 0, 400, 1], ['nan', NaN, 400, 1], ['neg', -5, 400, 1], ['tort', 600, 400, 1.5], ['nagy', 2900, 400, 1], ['kihagy', 600, 400, 0]]), { idoMs: 50 })
    expect(r.placements.map((p) => p.id).sort()).toEqual(['a-1', 'a-2'])
    expect(r.unplaced.map((u) => u.id).sort()).toEqual(['nagy-1', 'nan', 'neg', 'nulla', 'tort'])
    expect(savosEredmeny(anyag([['a', '600' as never, '400' as never, '2' as never]]), { idoMs: 50 }).placements).toHaveLength(2)
    expect(savosEredmeny(anyag([]), { idoMs: 50 }).terv).toEqual([])
    expect(() => savosEredmeny(anyag([['a', 600, 400, 1], ['a', 500, 300, 1]]))).toThrow('kétszer')
  })
  it('más táblaméret: 3050-es megy, 3250-es csak fekve, 4100-as nem', () => {
    const p: P[] = [['a', 900, 500, 12]]
    expect(savosEredmeny(anyag(p, { hossz: 3050, szel: 1530 }), { idoMs: 50 }).unplaced).toEqual([])
    const h = savosEredmeny(anyag(p, { hossz: 3250, szel: 1530 }), { idoMs: 50 })
    expect([h.unplaced.length, h.terv.some((t) => t.allo)]).toEqual([0, false])
    const m = savosEredmeny(anyag([['a', 900, 500, 2]], { hossz: 4100, szel: 600 }), { idoMs: 50 })
    expect([m.terv.length, m.unplaced.length]).toEqual([0, 2])
    expect(m.unplaced[0].reason).toContain('gép')
  })
  it('nagy munka: 1200 darab, ésszerű időn belül', () => {
    const p: P[] = Array.from({ length: 60 }, (_, i) => [`p${i}`, 250 + ((i * 137) % 1900), 100 + ((i * 89) % 700), 20])
    const t0 = Date.now()
    const r = savosEredmeny(anyag(p), { idoMs: 1000 })
    expect(Date.now() - t0).toBeLessThan(15000)
    expect([r.placements.length, r.unplaced.length]).toEqual([1200, 0])
  }, 30000)
  it('keskeny darabok: egyik oldal sem marad a határ alatt', () => {
    for (const el1 of ['0-0', '1-0', '0-1', '2-2'])
      for (const hossz of [30, 59, 100, 129, 400])
        for (const szel of [30, 59, 100, 129, 400])
          for (const db of [1, 2, 3])
            for (const q of keskenyekElokeszitese([{ id: 'a', hossz, szel, db, el1, megjegyzes: '-' }])) {
              expect(Math.min(q.hossz, q.szel)).toBeGreaterThanOrEqual(minSzelesseg(q))
              expect(q.megjegyzes ?? '').not.toMatch(/^-,/)
            }
    expect(keskenyekElokeszitese([{ id: 'a', hossz: 110, szel: 110, db: 2, el1: '2-2' }])).toEqual([{ id: 'a~1', hossz: 130, szel: 130, db: 2, el1: '2-2', megjegyzes: 'visszav 110x110' }])
  })
  it('gépfájl: különleges karakterek, hosszú szöveg, rossz adat', () => {
    const p: P[] = [['a', 600, 400, 3]]
    const r = savosEredmeny(anyag(p), { idoMs: 50 })
    const ad = adatok(p, { megjegyzes: 'x, y\n"z" <&> ' + 'á'.repeat(60), el1: '1-2', el1Nev: 'NAGYONHOSSZUKOD1234' })
    const m = { ...munka, nev: 'Szőke Éva 1217/121', vevo: 'Kovács, "Kft" & Társa <Nagyon Hosszú Nevű Cég>' }
    const s = sigmaFajlok(r.terv, r.beallitas, ad, m)
    expect(s.map((f) => f.nev)).toEqual(['prg/Szoke_Eva_1217_121_01.012', 'lst/Szoke_Eva_1217_121.012'])
    const szoveg = new TextDecoder('windows-1250').decode(s[0].tartalom)
    const mezok = (t: string) => t.split('\r\n').find((l) => l.startsWith('1=,,1,'))!.split(',').length
    const sima = sigmaFajlok(r.terv, r.beallitas, adatok(p), munka)[0].tartalom
    expect(mezok(szoveg)).toBe(mezok(new TextDecoder('windows-1250').decode(sima)))
    const g = gabbianiFajlok(r.terv, r.beallitas, ad, m)
    expect(g[0].tartalom).not.toMatch(/Campo14="[^"]*[<&](?!amp;|lt;|gt;|quot;)/)
    expect(/Campo21="([^"]*)"/.exec(g[0].tartalom)![1]).toBe('NAGYONHOSSZU')
    expect(() => sigmaFajlok(r.terv, r.beallitas, {}, munka)).toThrow('Nincs adat')
    expect(() => sigmaFajlok(r.terv, r.beallitas, adatok([['a', 600, 410, 3]]), munka)).toThrow('nem egyezik')
    expect(() => gabbianiFajlok(r.terv, r.beallitas, adatok(p, { el1: 'ABS1' }), munka)).toThrow('élzárás')
    expect(() => gabbianiFajlok(r.terv, r.beallitas, adatok(p), { ...munka, vastagsag: 60 })).toThrow('50')
    expect(() => sigmaFajlok([], r.beallitas, {}, munka)).toThrow('Üres')
  })
  it('kézzel elrontott terv: a hiba tiltja a gépfájlt, a műhelyszabály csak figyelmeztet', () => {
    const b = { hossz: 2800, szel: 2070, furesz: 5, szelezes: 20, felsoSzelezes: 20, hatsoSzelezes: 10, forgathato: true, vVagas: true }
    const d = (id: string, szel: number, mag: number) => ({ id, szel, mag })
    const sav = (...z: ReturnType<typeof d>[][]) => ({ szeletek: z.map((darabok) => ({ darabok })) })
    const h = (...savok: ReturnType<typeof sav>[]) => tervHibak([{ savok }], b).map((q) => `${q.suly}: ${q.szoveg}`)
    expect(h(sav([d('a-1', 2770, 2030)]))).toEqual([])
    expect(h(sav([d('a-1', 2771, 500)]))).toEqual(['hiba: A sáv nem fér el a szélezésen belül'])
    expect(h(sav([d('a-1', 500, 1000)]), sav([d('a-2', 500, 1026)]))).toEqual(['hiba: A sávok együtt nem férnek el a táblán a szélezéssel'])
    expect(h(sav([d('a-1', 500, 500)], [d('a-1', 500, 500)]))).toEqual(['hiba: Ez a darab kétszer szerepel: a-1'])
    expect(h(sav([d('a-1', 1600, 400), d('a-2', 1600, 400)]))).toEqual(['figyelmeztetes: 1600 mm hosszú vágás elfordított darabon, a határ 1500'])
    expect(h(sav([d('a-1', 500, 300), d('a-2', 400, 1600)]))).toEqual(['figyelmeztetes: 1600 mm hosszú vágás elfordított darabon, a határ 1500'])
    expect(h(sav(...[1, 2, 3, 4].map((n) => [d(`a-${n}`, 300, 200), d(`b-${n}`, 300, 200)])))).toEqual([])
    expect(tervHibak([{ savok: [1, 2, 3, 4].map((n) => sav([d(`a-${n}`, 300, 200), d(`b-${n}`, 300, 200)])) }], b, { maxForgatas: 3, maxUjraVagas: 1500, maxSavMag: 2070, maxProgramSor: 100 }).map((q) => q.szoveg)).toEqual(['4 forgatás, a határ 3'])
    expect(() => gabbianiFajlok([{ savok: [sav([d('a-1', 2771, 500)])] }], b, { 'a-1': { hossz: 2771, szel: 500 } }, munka)).toThrow('1. tábla')
  })
  it('szálirányos anyagnál az elforgatott címke hibát ad', () => {
    const p: P[] = [['a', 600, 400, 2]]
    const r = savosEredmeny(anyag(p, { szal: true }), { idoMs: 50 })
    expect(() => sigmaFajlok(r.terv, r.beallitas, adatok([['a', 400, 600, 2]]), munka)).toThrow('nem egyezik')
    expect(sigmaFajlok(r.terv, r.beallitas, adatok(p), munka)).toHaveLength(r.terv.length + 1)
  })
  it('100-nál több tábla: a Sigma listája több részre bomlik', () => {
    const p: P[] = [['a', 2700, 1900, 101]]
    const r = savosEredmeny(anyag(p), { idoMs: 50 })
    const f = sigmaFajlok(r.terv, r.beallitas, adatok(p), munka).map((q) => q.nev)
    expect(f.filter((q) => q.startsWith('lst/'))).toEqual(['lst/proba_1217_121.012', 'lst/proba_1217_121_lista2.012'])
  })
  it('szélezés nélkül (OSB): a tábla széle is darabszél, a gépfájlban nincs RY és RX', () => {
    const osb = (p: P[], plusz = {}) => {
      const m = anyag(p, { hossz: 2500, szel: 1250, szal: true, kerf: 5 })
      return { ...m, board: { ...m.board, trim_left_mm: 0, trim_bottom_mm: 0 }, params: { ...m.params, szelezes_nelkul: true, ...plusz } } as MaterialData
    }
    const p: P[] = [['a', 2500, 1250, 1], ['b', 1247.5, 1250, 2], ['c', 2500, 622.5, 2]]
    const r = savosEredmeny(osb(p), { idoMs: 50 })
    expect([r.terv.length, r.unplaced.length, r.beallitas.szelezes, r.beallitas.hatsoSzelezes, r.szelezesCsokkentve]).toEqual([3, 0, 0, 0, false])
    expect(tervHibak(r.terv, r.beallitas, r.hatarok).map((q) => q.szoveg)).toEqual(['Egész tábla, nincs rajta vágás'])
    const s = sigmaFajlok(r.terv, r.beallitas, adatok(p), munka).filter((f) => f.nev.startsWith('prg/')).map((f) => new TextDecoder('windows-1250').decode(f.tartalom))
    expect(s.some((t) => /=R[XY],/.test(t))).toBe(false)
    const g = gabbianiFajlok(r.terv, r.beallitas, adatok(p), munka).filter((f) => f.nev.startsWith('xPrg/')).map((f) => f.tartalom)
    expect(g.some((t) => /T="(RX|RY|P)"/.test(t))).toBe(false)
    expect(g.every((t) => /<Cut T="Y"[^>]* ID="1" \/>/.test(t))).toBe(true)
    expect(r.terv.map((t) => vagasiSor(t, r.beallitas).vagasok.length).sort()).toEqual([0, 1, 1])
    expect(() => savosEredmeny(osb(p, { szelezes_nelkul: false }), { idoMs: 50 })).toThrow('Nincs megadva szélezés')
  })
})

describe('egész tábla megspórolása', () => {
  const anyag = (parts: { w_mm: number; h_mm: number; qty: number }[], szal = true) =>
    ({ id: 'a', name: 'a', board: { w_mm: 2070, h_mm: 2800, trim_top_mm: 0, trim_right_mm: 0, trim_bottom_mm: 20, trim_left_mm: 20 }, params: { kerf_mm: 5 }, parts: parts.map((p, i) => ({ id: `p${i}`, ...p, allow_rot_90: !szal, grain_locked: szal })) }) as never
  it('10 mm-es szélezéssel, ha azzal kevesebb tábla kell', async () => {
    // 3 × 680 + 2 fűrészrés = 2050: 20 + 10 szélezéssel nem fér ki, 10 + 10-zel igen. Régi valódi munka (9 tábla).
    const m = anyag([{ h_mm: 1470, w_mm: 680, qty: 6 }, { h_mm: 1220, w_mm: 680, qty: 6 }])
    const uj = savosEredmeny(m, { szelezesTablaert: true })
    const regi = savosEredmeny(m, { szelezesTablaert: false })
    expect(uj.terv.length).toBe(2)
    expect(regi.terv.length).toBe(3)
    expect(uj.szelezesselSporolt).toBe(1)
    expect(uj.szelezesCsokkentve).toBe(true)
    expect(uj.beallitas.szelezes).toBe(10)
    expect(tervHibak(uj.terv, uj.beallitas, uj.hatarok)).toEqual([])

    const { buildSavedPlan } = await import('@/lib/opti/szabas-plan')
    const { CUT_MACHINE_PROFILES } = await import('@/lib/opti/machine-profile')
    const { munkalapHtml } = await import('./munkalap')
    const plan = buildSavedPlan({
      quoteId: 'q',
      machineId: 'm',
      machineName: 'G',
      profile: CUT_MACHINE_PROFILES.gabbiani,
      results: [uj]
    })
    expect(plan.materials[0].szelezesselSporolt).toBe(1)
    const adat = Object.fromEntries(
      uj.placements.map((p) => [
        p.id,
        { hossz: p.h_mm, szel: p.w_mm }
      ])
    )
    const html = munkalapHtml({
      vevo: 'V',
      rendeles: 'O-1',
      vonalkod: 'R-T1',
      gep: 'G',
      gyartas: 'ma',
      kiadas: 1,
      nyomtatva: 'ma',
      bruttoOsszesen: 0,
      anyagok: [
        {
          nev: 'a',
          vastagsag: 18,
          terv: uj.terv,
          beallitas: uj.beallitas,
          adat,
          boardsCharged: uj.terv.length,
          chargedSqm: 0,
          wasteMulti: 1,
          szelezesselSporolt: plan.materials[0].szelezesselSporolt
        }
      ]
    })
    expect(html).toContain('<span class="sep neg">SZÉLEZÉS 10 mm</span>')
    expect(html).not.toContain('TÁBLÁVAL KEVESEBB')
  })
})
