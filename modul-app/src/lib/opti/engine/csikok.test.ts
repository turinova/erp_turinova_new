import { describe, expect, it } from 'vitest'
import { keskenyekElokeszitese, type CsikSor } from './csikok'

const s = (hossz: number, szel: number, db: number, el1 = '0-0', megjegyzes = ''): CsikSor => ({ id: 'a', hossz, szel, db, el1, megjegyzes })
const fut = (p: CsikSor) => keskenyekElokeszitese([p]).map((q) => [q.hossz, q.szel, q.db, q.megjegyzes])

describe('keskeny csíkok', () => {
  // Mind valódi méret a régi gépfájlokból.
  it.each([
    [s(700, 50, 2, '0-1'), [[700, 130, 1, 'szétv 2db 50']]],
    [s(700, 35, 2, '0-1', 'szétv 2db 35'), [[700, 130, 1, 'szétv 2db 35']]],
    [s(700, 70, 2, '1-1'), [[700, 150, 1, 'szétv 2db 70']]],
    [s(2500, 100, 2, '1-1'), [[2500, 210, 1, 'szétv 2db 100']]],
    [s(2780, 40, 4, '2-0', 'szétv 2db 40'), [[2780, 90, 2, 'szétv 2db 40']]],
    [s(80, 500, 4, '1-1', 'szétv 4db 80'), [[350, 500, 1, 'szétv 4db 80']]]
  ])('%o', (be, ki) => expect(fut(be)).toEqual(ki))
  it('csak a hosszú oldal élzárt, 100 mm: marad', () => expect(fut(s(604, 100, 3, '1-0'))).toEqual([[604, 100, 3, '']]))
  it('60 mm élzárás nélkül: marad, 59 mm már nem', () => {
    expect(fut(s(730, 60, 2))).toEqual([[730, 60, 2, '']])
    expect(fut(s(730, 59, 2))).toEqual([[730, 128, 1, 'szétv 2db 59']])
  })
  it('fekvő méretmegadásnál is a keskeny oldalt nézi', () => {
    expect(fut(s(116, 591, 2, '0-2'))).toEqual([[116, 591, 2, '']]) // a hosszú oldalak élzártak
    expect(fut(s(116, 591, 2, '1-0'))).toEqual([[242, 591, 1, 'szétv 2db 116']])
  })
  it('pár nélkül: a legkisebb szélességgel, visszavágásra jelölve', () => {
    expect(fut(s(597, 115, 1, '2-2'))).toEqual([[597, 130, 1, 'visszav 115']])
    expect(fut(s(597, 115, 3, '2-2', 'falc'))).toEqual([
      [597, 240, 1, 'falc, szétv 2db 115'],
      [597, 130, 1, 'falc, visszav 115']
    ])
  })
  it('már összevont méret: nem nyúl hozzá', () => {
    const p = s(2400, 185, 1, '0-1', 'szétv 2db 85')
    expect(keskenyekElokeszitese([p])).toEqual([p])
  })
  it('minden élzárt oldal legalább 130 mm, a hosszabb is', () => {
    const f = (hossz: number, szel: number, el1: string, db = 2) => keskenyekElokeszitese<CsikSor>([{ id: 'a', hossz, szel, db, el1 }]).map((q) => [q.hossz, q.szel, q.db, q.megjegyzes])
    expect(f(110, 80, '1-0')).toEqual([[130, 80, 2, 'visszav 110x80']])
    expect(f(80, 110, '0-1')).toEqual([[80, 130, 2, 'visszav 80x110']])
    expect(f(110, 80, '0-0')).toEqual([[110, 80, 2, undefined]])
    for (const el1 of ['0-0', '1-0', '0-1', '1-1', '2-2'])
      for (const h of [40, 70, 110, 129, 130, 500]) for (const s of [40, 70, 110, 129, 130, 500]) for (const db of [1, 2, 3, 4])
        for (const q of keskenyekElokeszitese([{ id: 'a', hossz: h, szel: s, db, el1 }])) {
          const [a, c] = el1.split('-').map(Number)
          if (a) expect(q.hossz).toBeGreaterThanOrEqual(130)
          if (c) expect(q.szel).toBeGreaterThanOrEqual(130)
          expect(Math.min(q.hossz, q.szel)).toBeGreaterThanOrEqual(60)
        }
  })
  it('kapcsolók: összevonás, ráhagyás és egy sor kikapcsolása', () => {
    const p: CsikSor[] = [{ id: 'a', hossz: 2400, szel: 85, db: 3, el1: '0-1' }]
    const f = (o: object) => keskenyekElokeszitese(p, { minElzart: 130, minNyers: 60, hasitas: 10, ...o }).map((q) => [q.szel, q.db, q.megjegyzes])
    expect(f({})).toEqual([[180, 1, 'szétv 2db 85'], [130, 1, 'visszav 85']])
    expect(f({ osszevonas: false })).toEqual([[130, 3, 'visszav 85']])
    expect(f({ elzartRahagyas: false })).toEqual([[85, 3, undefined]])
    expect(f({ kihagy: ['a'] })).toEqual([[85, 3, undefined]])
  })
})
