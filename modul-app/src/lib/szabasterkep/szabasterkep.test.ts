import { describe, expect, it } from 'vitest'
import minta from './minta-terv.json'
import {
  autoHely,
  ejt,
  elhelyez,
  eltehetoE,
  forgat,
  hatsoSzelE,
  keres,
  meretSzinek,
  tullogas,
  uresTablakLe,
  vaghato,
  varakozoba,
  type AnyagTerv,
  type Beallitas
} from './szabasterkep'

const b: Beallitas = {
  hossz: 2800,
  szel: 2070,
  furesz: 4.4,
  szelezes: 20,
  hatsoSzelezes: 10,
  forgathato: true,
  vVagas: false
}
type Sor = [string, number, number]
const terv: AnyagTerv = {
  tablak: (minta as Sor[][][][]).map((t) => ({
    savok: t.map((s) => ({
      szeletek: s.map((z) => ({
        darabok: z.map(([id, szel, mag]) => ({ id, szel, mag }))
      }))
    }))
  })),
  varakozo: []
}
const mind = (t: AnyagTerv) => [
  ...t.tablak.flatMap((x) =>
    x.savok.flatMap((s) => s.szeletek.flatMap((z) => z.darabok))
  ),
  ...t.varakozo
]
const eredeti = new Map(mind(terv).map((d) => [d.id, d]))

describe('valós Korpusz-terv (48 darab, 4 tábla)', () => {
  it('vágási hossz és programsorok egyeznek', () => {
    const r = terv.tablak.map((t) => elhelyez(t, b))
    expect(r.reduce((a, x) => a + x.vagasM, 0)).toBeCloseTo(88.55, 1)
    expect(r.map((x) => x.sorok)).toEqual([27, 37, 36, 27])
    expect(r.map((x) => x.darabok.length)).toEqual([9, 14, 14, 11])
  })
  it('a 4. táblán két eltehető maradék van', () => {
    const m = elhelyez(terv.tablak[3], b)
      .maradek.filter((m) => eltehetoE(m))
      .map((x) => [Math.round(x.szel), Math.round(x.mag)])
    expect(m).toEqual([
      [1643, 280],
      [2800, 1011]
    ])
  })
  it('befér és vágható', () => {
    expect(tullogas(terv, b)).toBe(0)
    expect(vaghato(terv, b)).toBe(true)
  })
})

describe('szélezés', () => {
  it('az első sáv alul kezdődik, a szélezés fölött', () => {
    const d = elhelyez(terv.tablak[3], b).darabok[0]
    expect([d.id, d.x, d.y]).toEqual(['004_00038', 20, 20])
  })
  it('a 2. tábla felső 18 mm-es csíkja hátsó szélezés', () => {
    const m = elhelyez(terv.tablak[1], b).maradek.filter((x) =>
      hatsoSzelE(x, b)
    )
    expect(m.map((x) => [x.szel, Math.round(x.mag * 10) / 10])).toEqual([
      [2800, 18.4]
    ])
  })
  it('a tábla nyers széléig nem kerülhet darab', () => {
    const egy = (szel: number): AnyagTerv => ({
      tablak: [
        {
          savok: [
            { szeletek: [{ darabok: [{ id: 'a', szel, mag: 500 }] }] }
          ]
        }
      ],
      varakozo: []
    })
    expect(tullogas(egy(2770), b)).toBe(0)
    expect(tullogas(egy(2780), b)).toBe(10)
  })
})

describe('műveletek', () => {
  it('várakozóba, majd vissza', () => {
    const t = varakozoba(terv, '004_00038')
    expect(t.varakozo).toHaveLength(1)
    expect(autoHely(t, 0, '004_00038', b)).toBeNull()
    expect(autoHely(t, 3, '004_00038', b)!.varakozo).toHaveLength(0)
  })
  it('szálirányos anyag nem fordulhat el', () => {
    const g = { ...b, forgathato: false }
    expect(forgat(terv, '004_00047', g)).toBeNull()
    const e = ejt(terv, 3, '004_00038', 1500, 1500, g)
    expect(e.tipus).toBe('jo')
    if (e.tipus === 'jo')
      expect(keres(e.terv, '004_00038')).toMatchObject({
        szel: 300,
        mag: 750
      })
  })
  it('a kiürült tábla lekerül, de várakozó darabnál nem', () => {
    const egy: AnyagTerv = {
      tablak: [
        {
          savok: [
            { szeletek: [{ darabok: [{ id: 'a', szel: 500, mag: 500 }] }] }
          ]
        },
        { savok: [] }
      ],
      varakozo: []
    }
    expect(uresTablakLe(egy).tablak).toHaveLength(1)
    expect(
      uresTablakLe({ ...egy, varakozo: [{ id: 'b', szel: 1, mag: 1 }] })
        .tablak
    ).toHaveLength(2)
  })
  it('legfeljebb 8 szín, csak ismétlődő méretre', () => {
    const sz = meretSzinek(
      mind(terv).map(
        (d) => `${Math.max(d.szel, d.mag)} × ${Math.min(d.szel, d.mag)}`
      )
    )
    expect(Object.keys(sz)).toHaveLength(8)
    expect(sz['764 × 550']).toBeUndefined()
  })
})

describe.each([
  [true, false],
  [false, false],
  [true, true]
])('véletlen húzások (forgatható: %s, V vágás: %s)', (forgathato, vVagas) => {
  it('nem vész el darab, nincs átfedés, minden vágható', () => {
    const o = { ...b, forgathato, vVagas }
    let m = 7
    const R = () => ((m = (m * 16807) % 2147483647) - 1) / 2147483646
    const ids = [...eredeti.keys()]
    let t = terv
    let lepes = 0
    for (let k = 0; k < 4000; k++) {
      const id = ids[Math.floor(R() * 48)]
      const ti = Math.floor(R() * t.tablak.length)
      const v = R()
      let uj: AnyagTerv | null = null
      if (v < 0.05) uj = varakozoba(t, id)
      else if (v < 0.2) uj = autoHely(t, ti, id, o)
      else {
        const e = ejt(t, ti, id, R() * 2800, R() * 2070, o)
        if (e.tipus === 'jo') uj = e.terv
      }
      if (!uj) continue
      t = uj
      lepes++
      const d = mind(t)
      if (new Set(d.map((x) => x.id)).size !== 48 || d.length !== 48)
        throw new Error('elveszett darab')
      if (tullogas(t, o) || !vaghato(t, o)) throw new Error('nem vágható')
      for (const x of d) {
        const e = eredeti.get(x.id)!
        const all = x.szel === e.szel && x.mag === e.mag
        if (
          !all &&
          (!forgathato || x.szel !== e.mag || x.mag !== e.szel)
        )
          throw new Error('rossz méret')
      }
      for (const tab of t.tablak) {
        const p = elhelyez(tab, o).darabok
        p.forEach((x, i) => {
          if (
            x.x + x.szel > 2790.1 ||
            x.y + x.mag > 2060.1 ||
            x.x < 20 ||
            x.y < 20
          )
            throw new Error('kilóg')
          for (const y of p.slice(i + 1))
            if (
              x.x < y.x + y.szel - 0.1 &&
              y.x < x.x + x.szel - 0.1 &&
              x.y < y.y + y.mag - 0.1 &&
              y.y < x.y + x.mag - 0.1
            )
              throw new Error('átfedés')
        })
      }
    }
    expect(lepes).toBeGreaterThan(500)
  }, 60000)
})
