import { describe, expect, it } from 'vitest'
import minta from './minta-terv.json'
import { anyagVagasHosszM, elhelyez, type Beallitas, type Tabla } from './szabasterkep'
import { vagasiSor } from './vagasok'

const b: Beallitas = { hossz: 2800, szel: 2070, furesz: 5, szelezes: 20, hatsoSzelezes: 5, forgathato: true, vVagas: true }
let n = 0
const d = (szel: number, mag: number) => ({ id: `d${++n}`, szel, mag })
const valodi: Tabla[] = (minta as [string, number, number][][][][]).map((t) => ({
  savok: t.map((s) => ({ szeletek: s.map((z) => ({ darabok: z.map(([id, szel, mag]) => ({ id, szel, mag })) })) }))
}))

/** Minden, aminek igaznak kell lennie egy levágható tervre. */
function ellenoriz(t: Tabla, x: Beallitas) {
  const { vagasok, kesz } = vagasiSor(t, x)
  const rajz = elhelyez(t, x)
  expect(vagasok.reduce((a, v) => a + v.hosszMm, 0) / 1000).toBeCloseTo(rajz.vagasM, 6)
  expect(anyagVagasHosszM([t], x)).toBeCloseTo(rajz.vagasM, 9)
  expect(Object.keys(kesz)).toHaveLength(rajz.darabok.length)
  vagasok.forEach((v, i) => {
    expect(v.sorszam).toBe(i + 1)
    const m = v.munkadarab
    const vizszintes = v.y1 === v.y2
    // Széltől szélig vág, a munkadarabon belül.
    if (vizszintes) expect([v.x1, v.x2]).toEqual([m.x, m.x + m.szel])
    else expect([v.y1, v.y2]).toEqual([m.y, m.y + m.mag])
    // Egyetlen vonal sem megy át darabon.
    for (const q of rajz.darabok) {
      const atmegy = vizszintes
        ? v.y1 > q.y + 0.01 && v.y1 < q.y + q.mag - 0.01 && v.x1 < q.x + q.szel - 0.01 && v.x2 > q.x + 0.01
        : v.x1 > q.x + 0.01 && v.x1 < q.x + q.szel - 0.01 && v.y1 < q.y + q.mag - 0.01 && v.y2 > q.y + 0.01
      expect(atmegy, `${v.felirat} átmegy: ${q.id}`).toBe(false)
    }
  })
}

describe('vágási sor', () => {
  it('1800×400 kétszer, mellette 688×595: a sorvágás csak az 1800-as szeleten megy végig', () => {
    const t: Tabla = { savok: [{ szeletek: [{ darabok: [d(1800, 400), d(1800, 400)] }, { darabok: [d(688, 595)] }] }] }
    ellenoriz(t, b)
    const { vagasok, kesz, ujraBeadas } = vagasiSor(t, b)
    expect(vagasok.map((v) => v.szint)).toEqual([1, 1, 2, 2, 2, 3, 3])
    const sor = vagasok.filter((v) => v.szint === 3)
    expect([sor[0].x1, sor[0].x2]).toEqual([20, 1820])
    expect([sor[1].x1, sor[1].x2]).toEqual([1825, 2513])
    expect(ujraBeadas).toBe(2)
    expect(Object.values(kesz)).toEqual([6, 6, 7])
  })
  it('V vágás: a keskenyebb darab a saját sorában válik le', () => {
    const t: Tabla = { savok: [{ szeletek: [{ darabok: [d(900, 300), d(600, 200)] }] }] }
    ellenoriz(t, b)
    expect(vagasiSor(t, b).vagasok.at(-1)).toMatchObject({ szint: 4, hosszMm: 200 })
  })
  it('valódi rendelés 4 táblája', () => valodi.forEach((t) => ellenoriz(t, { ...b, furesz: 4.4 })))
  it('üres tábla', () => expect(vagasiSor({ savok: [] }, b)).toEqual({ vagasok: [], kesz: {}, ujraBeadas: 0 }))
})
