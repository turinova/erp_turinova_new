import { describe, expect, it } from 'vitest'

import {
  gepfajlAnyag,
  gepfajlHhnn,
  gepfajlNev,
  gepfajlNevReszek,
  gepfajlRendeles,
  gepfajlZipNev,
  munkalapFajlnev,
  resolveGepfajlExport,
  tablaSorszam
} from './gepfajl-nev'

describe('gepfajlNev', () => {
  it('Q-2026-798 / O-2026-716 / 2027-01-05 / 351 FS08 → 1. tábla név', () => {
    const nev = gepfajlNev({
      vevo: 'Ladányi Sanyi',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-716',
      quoteNumber: 'Q-2026-798',
      anyagKod: '351-FS08-18',
      vastagsagMm: 18,
      tablaDb: 1
    })
    expect(nev).toBe('ladanyisanyi_0105_716_351_fs08')
    expect(`${nev}_${tablaSorszam(1, 1)}`).toBe(
      'ladanyisanyi_0105_716_351_fs08_01'
    )
  })

  it('HDF 3 mm: nincs v3; 16 mm: v16 a végén', () => {
    expect(gepfajlAnyag('HDF-K536-3', 3)).toBe('hdf_k536')
    expect(gepfajlAnyag('351-FS08-16', 16)).toBe('351_fs08v16')
    expect(gepfajlAnyag('351-FS08-18', 18)).toBe('351_fs08')
  })

  it('azonos anyagkód a rendelésen: b, c', () => {
    const a = gepfajlNev({
      vevo: 'Teszt',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-100',
      quoteNumber: 'Q-1',
      anyagKod: '351-FS08-18',
      vastagsagMm: 18,
      anyagAzonositoIndex: 0
    })
    const b = gepfajlNev({
      vevo: 'Teszt',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-100',
      quoteNumber: 'Q-1',
      anyagKod: '351-FS08-18',
      vastagsagMm: 18,
      anyagAzonositoIndex: 1
    })
    expect(a).toBe('teszt_0105_100_351_fs08')
    expect(b).toBe('teszt_0105_100_351_fs08b')
    expect(a).not.toBe(b)
  })

  it('két rendelés azonos napon, azonos anyaggal: különböző név', () => {
    const a = gepfajlNev({
      vevo: 'Ladányi Sanyi',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-716',
      quoteNumber: 'Q-2026-798',
      anyagKod: '351-FS08-18',
      vastagsagMm: 18
    })
    const b = gepfajlNev({
      vevo: 'Ladányi Sanyi',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-717',
      quoteNumber: 'Q-2026-799',
      anyagKod: '351-FS08-18',
      vastagsagMm: 18
    })
    expect(a).not.toBe(b)
    expect(a).toContain('_716_')
    expect(b).toContain('_717_')
  })

  it('nincs rendelésszám → q + ajánlat', () => {
    expect(gepfajlRendeles(null, 'Q-2026-798')).toBe('q798')
    expect(
      gepfajlNev({
        vevo: 'X',
        productionDate: '2027-01-05',
        orderNumber: null,
        quoteNumber: 'Q-2026-798',
        anyagKod: '351-FS08-18',
        vastagsagMm: 18
      })
    ).toBe('x_0105_q798_351_fs08')
  })

  it('nincs production_date → mai nap', () => {
    expect(gepfajlHhnn(null, new Date(2026, 11, 17))).toBe('1217')
  })

  it('módosított terv: r2; változatlan: ugyanaz a név', () => {
    const alap = () =>
      gepfajlNev({
        vevo: 'Ladányi Sanyi',
        productionDate: '2027-01-05',
        orderNumber: 'O-2026-716',
        quoteNumber: 'Q-2026-798',
        anyagKod: '351-FS08-18',
        vastagsagMm: 18
      })
    const first = resolveGepfajlExport(null, 'fp1', alap)
    expect(first.nev).toBe('ladanyisanyi_0105_716_351_fs08')
    const same = resolveGepfajlExport(first.meta, 'fp1', alap)
    expect(same.nev).toBe(first.nev)
    const changed = resolveGepfajlExport(first.meta, 'fp2', alap)
    expect(changed.nev).toBe('ladanyisanyi_0105_716_351_fs08r2')
    const again = resolveGepfajlExport(changed.meta, 'fp2', alap)
    expect(again.nev).toBe(changed.nev)
    // Átütemezés: új alapNev factory más dátummal — a mentett alap marad
    const reschedule = resolveGepfajlExport(changed.meta, 'fp2', () =>
      gepfajlNev({
        vevo: 'Ladányi Sanyi',
        productionDate: '2027-02-20',
        orderNumber: 'O-2026-716',
        quoteNumber: 'Q-2026-798',
        anyagKod: '351-FS08-18',
        vastagsagMm: 18
      })
    )
    expect(reschedule.nev).toBe('ladanyisanyi_0105_716_351_fs08r2')
  })

  it('teljes fájlnév ≤ 49; ha kell, a vevő rövidül', () => {
    const nev = gepfajlNev({
      vevo: 'Nagyonhosszúvevőnévaminemtúlférbele',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-716',
      quoteNumber: 'Q-2026-798',
      anyagKod: '351-FS08-16',
      vastagsagMm: 16,
      tablaDb: 1,
      valtozat: 12
    })
    const full = `${nev}_${tablaSorszam(1, 1)}.xPrg`
    expect(full.length).toBeLessThanOrEqual(49)
  })

  it('ZIP név', () => {
    expect(
      gepfajlZipNev('ladanyisanyi_0105_716_351_fs08', 'sigma')
    ).toBe('ladanyisanyi_0105_716_sigma')
    expect(
      gepfajlZipNev('ladanyisanyi_0105_716_351_fs08r2', 'gabbiani')
    ).toBe('ladanyisanyi_0105_716_gabbiani')
  })

  it('tábla sorszám: 2 jegy, 100-tól 3', () => {
    expect(tablaSorszam(1, 12)).toBe('01')
    expect(tablaSorszam(12, 12)).toBe('12')
    expect(tablaSorszam(1, 100)).toBe('001')
    expect(tablaSorszam(100, 100)).toBe('100')
  })

  it('munkalap fájlnév = ugyanaz a három rész', () => {
    const input = {
      vevo: 'Szabó Őrs & Társa Kft.',
      productionDate: '2027-01-05',
      orderNumber: 'O-2026-716',
      quoteNumber: 'Q-2026-798'
    }
    const r = gepfajlNevReszek(input)
    expect(r.vevo).toBe('szaboorstarsakft')
    expect(munkalapFajlnev(input)).toBe('munkalap_szaboorstarsakft_0105_716')
    expect(gepfajlNev({ ...input, anyagKod: '351-FS08-18', vastagsagMm: 18 })).toBe(
      'szaboorstarsakft_0105_716_351_fs08'
    )
  })
})
