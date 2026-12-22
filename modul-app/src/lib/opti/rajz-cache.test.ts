import { describe, expect, it } from 'vitest'

import { elhelyez, type Beallitas, type Tabla } from '@/lib/opti/engine/szabasterkep'
import { elhelyezCached } from '@/lib/opti/rajz-cache'

const beallitas: Beallitas = {
  hossz: 2800,
  szel: 2070,
  furesz: 4.4,
  szelezes: 20,
  hatsoSzelezes: 10,
  felsoSzelezes: 20,
  forgathato: true,
  vVagas: true
}

const tabla: Tabla = {
  savok: [{ szeletek: [{ darabok: [{ id: 'a-1', szel: 600, mag: 400 }] }] }]
}

describe('elhelyezCached', () => {
  it('ugyanarra a táblára és beállításra ugyanazt a rajzot adja', () => {
    const a = elhelyezCached(tabla, beallitas)
    const b = elhelyezCached(tabla, beallitas)
    expect(b).toBe(a)
    expect(a.darabok).toEqual(elhelyez(tabla, beallitas).darabok)
  })
})
