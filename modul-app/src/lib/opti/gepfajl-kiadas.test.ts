import { describe, expect, it } from 'vitest'

import { resolveGepfajlNevForKiadas } from '@/lib/opti/gepfajl-nev'

describe('resolveGepfajlNevForKiadas', () => {
  it('1. kiadás: nincs r jel', () => {
    const r = resolveGepfajlNevForKiadas(null, 1, () => 'vevo_0105_q798_351')
    expect(r.nev).toBe('vevo_0105_q798_351')
    expect(r.meta.valtozat).toBe(1)
    expect(r.meta.alapNev).toBe('vevo_0105_q798_351')
  })

  it('2. kiadás: r2; alapNev változatlan', () => {
    const first = resolveGepfajlNevForKiadas(null, 1, () => 'vevo_0105_q798_351')
    const r = resolveGepfajlNevForKiadas(first.meta, 2, () => 'MAS_NEV')
    expect(r.nev).toContain('r2')
    expect(r.meta.alapNev).toBe('vevo_0105_q798_351')
    expect(r.meta.valtozat).toBe(2)
  })

  it('ugyanaz a kiadás újra: ugyanaz a név', () => {
    const meta = {
      alapNev: 'vevo_0105_q798_351',
      valtozat: 2,
      ujjlenyomat: 'kiadas:2'
    }
    const a = resolveGepfajlNevForKiadas(meta, 2, () => 'x')
    const b = resolveGepfajlNevForKiadas(meta, 2, () => 'y')
    expect(a.nev).toBe(b.nev)
  })
})
