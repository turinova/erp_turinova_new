import { describe, expect, it } from 'vitest'
import { tervHibak } from './ellenorzes'
import { savosEredmeny } from './savos-adapter'
import { elhelyez, type AnyagTerv, type Beallitas } from './szabasterkep'
import { forditHelyben, helyek, holVan, legjobbHely, lerak, miertNem, nelkul, tapad, ujTabla, varolistara } from './szerkeszto'

const b: Beallitas = { hossz: 2800, szel: 2070, furesz: 5, szelezes: 20, felsoSzelezes: 20, hatsoSzelezes: 10, forgathato: true, vVagas: true }
const d = (id: string, szel: number, mag: number) => ({ id, szel, mag })
const o = (...darabok: ReturnType<typeof d>[]) => ({ darabok })
const terv = (): AnyagTerv => ({ tablak: [{ savok: [{ szeletek: [o(d('a', 600, 700)), o(d('b', 500, 300), d('c', 500, 300)), o(d('e', 400, 700))] }, { szeletek: [o(d('f', 2000, 400))] }] }], varakozo: [] })
const mind = (t: AnyagTerv) => [...t.tablak.flatMap((x) => x.savok.flatMap((s) => s.szeletek.flatMap((z) => z.darabok))), ...t.varakozo]

describe('kézi szerkesztés', () => {
  it('kivett darab visszarakható a régi helyére, és ugyanaz a terv lesz', () => {
    const t = terv()
    for (const id of ['a', 'b', 'c', 'e', 'f']) {
      const var1 = varolistara(t, id)
      expect([holVan(var1, id), var1.varakozo.length]).toEqual([-1, 1])
      const regi = elhelyez(t.tablak[0], b).darabok.find((q) => q.id === id)!
      const hely = helyek(var1, 0, id, b).filter((q) => !q.tiltva.length && Math.abs(q.cel.x - regi.x) < 0.1 && !q.fordul)
      expect(hely.length, id).toBeGreaterThan(0)
      expect(elhelyez(lerak(var1, id, hely[0]).tablak[0], b).darabok).toHaveLength(5)
    }
    const v = varolistara(t, 'e')
    const h = tapad(helyek(v, 0, 'e', b), 1500, 350)!
    expect(elhelyez(lerak(v, 'e', h).tablak[0], b)).toEqual(elhelyez(t.tablak[0], b))
  })
  it('tapadás: sáv végén, új sávban, oszlop tetején, két darab között', () => {
    const t = { ...terv(), varakozo: [d('x', 500, 60), d('y', 300, 700), d('z', 900, 500)] }
    const hova = (id: string, x: number, y: number) => { const q = tapad(helyek(t, 0, id, b), x, y); return q && [q.tipus, q.cel.x, q.cel.y, q.fordul, q.mozgat] }
    expect(hova('x', 800, 680)).toEqual(['szelet', 625, 630, false, false])
    expect(hova('y', 2400, 300)).toEqual(['sav', 1535, 20, false, false])
    expect(hova('z', 2300, 1800)).toEqual(['ujsav', 20, 1130, false, false])
    expect(hova('y', 100, 300)).toEqual(['sav', 20, 20, false, true])
  })
  it('tiltás: az ok kiírható', () => {
    const t = { ...terv(), varakozo: [d('n', 2400, 950)] }
    const l = helyek(t, 0, 'n', { ...b, forgathato: false })
    expect(tapad(l, 1400, 1700)).toBeNull()
    expect(miertNem(l, 1400, 1700)).toContain('nem férnek el')
    expect(() => lerak(t, 'n', l[0])).toThrow()
  })
  it('szálirány: nem fordul el, álló táblára viszont a táblával együtt fordul', () => {
    const sz = { ...b, forgathato: false }
    const t = ujTabla({ ...terv(), varakozo: [d('x', 700, 300)] }, true)
    expect(helyek(t, 0, 'x', sz).every((q) => !q.fordul && q.cel.szel === 700)).toBe(true)
    const h = helyek(t, 1, 'x', sz)
    expect(h.map((q) => [q.cel.szel, q.cel.mag])).toEqual([[300, 700]])
    const k = lerak(t, 'x', h[0])
    expect(varolistara(k, 'x').varakozo[0]).toEqual(d('x', 700, 300))
    expect(forditHelyben(t, 'a', sz)).toBe('Szálirányos anyag, nem forgatható')
  })
  it('véletlen szerkesztés: minden lépés után vágható marad, és egy darab sem vész el', () => {
    let s = 7
    const v = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
    const k = (a: number, c: number) => a + Math.floor(v() * (c - a + 1))
    for (let kor = 0; kor < 24; kor++) {
      const szal = kor % 2 === 1
      const sz = kor % 4 === 3 ? 0 : 20
      const parts = Array.from({ length: k(6, 12) }, (_, i) => ({ id: `r${i}`, h_mm: k(150, 1200), w_mm: k(100, 700), qty: k(1, 4), allow_rot_90: !szal, grain_locked: szal }))
      const r = savosEredmeny({ id: 'm', name: 'x', parts, board: { h_mm: 2800, w_mm: 2070, trim_bottom_mm: sz, trim_left_mm: sz }, params: { kerf_mm: kor % 3 ? 5 : 4.4, szelezes_nelkul: sz === 0 } } as never, { idoMs: 20 })
      const B = r.beallitas
      let t: AnyagTerv = { tablak: r.terv, varakozo: [] }
      const ids = mind(t).map((q) => q.id).sort()
      for (let l = 0; l < 60; l++) {
        const id = ids[k(0, ids.length - 1)]
        const elotte = JSON.stringify(t)
        const m = v()
        let uj = t
        if (m < 0.3) uj = varolistara(t, id)
        else if (m < 0.4) { const f = forditHelyben(t, id, B, r.hatarok); if (typeof f !== 'string') uj = f }
        else if (m < 0.5) { const q = legjobbHely(t, id, B, r.hatarok); if (q) uj = lerak(t, id, q) }
        else {
          const ti = k(0, t.tablak.length - 1)
          const [x, y] = [k(0, 2800), k(0, 2800)]
          const q = tapad(helyek(t, ti, id, B, r.hatarok), x, y)
          if (q) {
            uj = lerak(t, id, q)
            const hol = holVan(uj, id)
            const e = elhelyez(uj.tablak[hol], B).darabok.find((z) => z.id === id)!
            expect([e.x, e.y]).toEqual([q.cel.x, q.cel.y])
            if (!q.mozgat) for (const z of elhelyez(nelkul(t, ti, id), B).darabok) expect(elhelyez(q.ujTabla, B).darabok.find((w) => w.id === z.id)).toMatchObject({ x: z.x, y: z.y })
          }
        }
        expect(JSON.stringify(t)).toBe(elotte)
        t = uj
        expect(mind(t).map((q) => q.id).sort()).toEqual(ids)
        expect(tervHibak(t.tablak.filter((q) => q.savok.length), B, r.hatarok).filter((q) => !q.szoveg.startsWith('Egész'))).toEqual([])
        if (szal) for (const [i, q] of t.tablak.entries()) for (const z of elhelyez(q, B).darabok) {
          const p = parts.find((w) => w.id === z.id.slice(0, z.id.lastIndexOf('-')))!
          expect([z.szel, z.mag], `tábla ${i}`).toEqual(q.allo ? [p.w_mm, p.h_mm] : [p.h_mm, p.w_mm])
        }
      }
    }
  }, 60000)
})
