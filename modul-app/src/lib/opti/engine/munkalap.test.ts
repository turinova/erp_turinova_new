import { describe, expect, it } from 'vitest'
import { code128, munkalapHtml, tetelek, type LapAnyag, type Munkalap } from './munkalap'

const anyag: LapAnyag = {
  nev: 'Próba <18>', vastagsag: 18,
  beallitas: { hossz: 2800, szel: 2070, furesz: 4.4, szelezes: 20, felsoSzelezes: 20, hatsoSzelezes: 10, forgathato: true, vVagas: true },
  terv: [{ savok: [{ szeletek: [{ darabok: [{ id: 'a-1', szel: 600, mag: 400 }] }, { darabok: [{ id: 'a-2', szel: 400, mag: 600 }] }] }] }, { allo: true, savok: [{ szeletek: [{ darabok: [{ id: 'b-1', szel: 85, mag: 700 }] }] }] }],
  adat: { 'a-1': { hossz: 600, szel: 400, el1: '1-0', el1Nev: 'ABS1' }, 'a-2': { hossz: 600, szel: 400, el1: '1-0', el1Nev: 'ABS1' }, 'b-1': { hossz: 700, szel: 85, megjegyzes: 'szétv 2db 35' } }
}
const lap: Munkalap = { vevo: 'Kovács & Társa', rendeles: 'O-1', vonalkod: 'R-B1', gep: 'Gyuri', gyartas: '2027. 01. 05.', kiadas: 1, nyomtatva: 'ma', anyagok: [anyag] }

describe('munkalap', () => {
  it('azonos darabok egy tételben, a számuk és a táblák is megvannak', () => {
    expect(tetelek(anyag).map((q) => [q.szam, q.hossz, q.szel, q.db, [...q.tablak]])).toEqual([[1, 700, 85, 1, [2]], [2, 600, 400, 2, [1]]])
  })
  it('a vonalkód ellenőrző száma', () => expect(code128('PJJ123C').slice(-2)).toEqual([55, 106]))
  it('a lap: escape, kiadás, hiányzó adat', () => {
    const h = munkalapHtml(lap)
    expect(h).toContain('Kovács &amp; Társa')
    expect(h.split('</article>')[0].split('Kovács &amp; Társa').length).toBe(2) // az első lapon egyszer
    expect(h).toContain('<td class="ek">1-0</td><td class="el">ABS1</td>')
    expect(h).toContain('<td class="ek">0-0</td><td class="el"></td>')
    expect(h).toContain('Próba &lt;18&gt;')
    expect(h.split('Turinova Vállalatirányítási Rendszerrel készült').length).toBe(h.split('<article>').length)
    expect(munkalapHtml({ ...lap, cegLogo: '/logo.svg' })).toContain('<img src="/logo.svg"')
    expect(h).toContain('ÁLLÓ TÁBLA')
    expect(h).not.toContain('érvénytelen')
    const falc = { ...anyag, adat: { ...anyag.adat, 'b-1': { hossz: 700, szel: 85, el1: '1-2', el1Nev: 'ABS1', el2: '1-0', el2Nev: 'FALC' } } }
    expect(munkalapHtml({ ...lap, anyagok: [falc] })).toContain('<td class="ek">1-2 + 1-0</td><td class="el">ABS1 + FALC</td>')
    expect(munkalapHtml({ ...lap, kiadas: 2 })).toContain('2. KIADÁS')
    expect(munkalapHtml({ ...lap, kiadas: 1, ervenytelen: true })).toContain(
      '1. kiadás · ÉRVÉNYTELEN'
    )
    expect(() => munkalapHtml({ ...lap, anyagok: [{ ...anyag, adat: {} }] })).toThrow('Nincs adat')
    expect(() => munkalapHtml({ ...lap, vonalkod: 'é' })).toThrow('ékezet')
    expect(() => munkalapHtml({ ...lap, vonalkod: '' })).toThrow('hiányzik')
  })

  it('anyagFej: tábla keret, szál/szélezés, nincs fűrész/darab/sporolt', () => {
    // 351 FS08-szerű: nem szálirányos, szélezés 20
    const h = munkalapHtml(lap)
    expect(h).toContain('<span class="tablak">2 tábla</span>')
    expect(h).toContain('2800 × 2070 × 18 mm')
    expect(h).toContain('<span class="sep norm">nem szálirányos</span>')
    expect(h).toContain('<span class="sep norm">szélezés 20 mm</span>')
    const adat = h.match(/<p class="adat">[\s\S]*?<\/p>/)?.[0] ?? ''
    expect(adat).not.toContain('fűrészlap')
    expect(adat).not.toContain('darab')
    expect(adat).not.toContain('tétel')
    expect(h).not.toMatch(/TÁBLÁVAL KEVESEBB/)

    // K006PW-szerű: SZÁLIRÁNYOS negatív
    const szal = munkalapHtml({
      ...lap,
      anyagok: [
        {
          ...anyag,
          beallitas: { ...anyag.beallitas, forgathato: false }
        }
      ]
    })
    expect(szal).toContain('<span class="sep neg">SZÁLIRÁNYOS</span>')
    expect(szal).toContain('szélezés 20 mm')

    // 10 mm szélezés → negatív
    const tiz = munkalapHtml({
      ...lap,
      anyagok: [
        {
          ...anyag,
          beallitas: { ...anyag.beallitas, szelezes: 10 }
        }
      ]
    })
    expect(tiz).toContain('<span class="sep neg">SZÉLEZÉS 10 mm</span>')
    expect(tiz).not.toContain('szélezés 10 mm')

    // szélezés nélkül
    const nulla = munkalapHtml({
      ...lap,
      anyagok: [
        {
          ...anyag,
          beallitas: { ...anyag.beallitas, szelezes: 0 }
        }
      ]
    })
    expect(nulla).toContain('<span class="sep neg">SZÉLEZÉS NÉLKÜL</span>')

    // sporolt csak szoftverben — munkalapon nincs
    const sporolt = munkalapHtml({
      ...lap,
      anyagok: [{ ...anyag, szelezesselSporolt: 1 }]
    })
    expect(sporolt).not.toContain('TÁBLÁVAL KEVESEBB')
    expect(sporolt).not.toContain('10 MM SZÉLEZÉS')
  })

  it('megjegyzés FALC 1-0, falc → csak FALC 1-0', () => {
    const a: LapAnyag = {
      ...anyag,
      adat: {
        ...anyag.adat,
        'b-1': {
          hossz: 700,
          szel: 85,
          megjegyzes: 'FALC 1-0, falc',
          el1: '1-2',
          el1Nev: 'ABS2',
          el2: '0-2',
          el2Nev: '4'
        }
      }
    }
    const h = munkalapHtml({ ...lap, anyagok: [a] })
    expect(h).toContain('>FALC 1-0<')
    expect(h).not.toContain('FALC 1-0, falc')
  })

  it('keskeny sáv (<100 mm): sorszám + méret látszik', () => {
    const keskeny: LapAnyag = {
      ...anyag,
      terv: [
        {
          savok: [
            { szeletek: [{ darabok: [{ id: 'k-1', szel: 600, mag: 80 }] }] },
            { szeletek: [{ darabok: [{ id: 'k-2', szel: 600, mag: 90 }] }] },
            { szeletek: [{ darabok: [{ id: 'k-3', szel: 600, mag: 70 }] }] }
          ]
        }
      ],
      adat: {
        'k-1': { hossz: 600, szel: 80 },
        'k-2': { hossz: 600, szel: 90 },
        'k-3': { hossz: 600, szel: 70 }
      }
    }
    const h = munkalapHtml({ ...lap, anyagok: [keskeny] })
    // „3.” + méret (nem csak a magasság szám)
    expect(h).toMatch(/<tspan[^>]*>3\.<\/tspan>/)
    expect(h).toMatch(/<tspan[^>]*>70<\/tspan>/)
    expect(h).not.toContain('3. sáv  70')
  })

  it('80 / 130 mm darab: tételszám a térképen, szétv csillag', () => {
    const a: LapAnyag = {
      ...anyag,
      terv: [
        {
          savok: [
            {
              szeletek: [
                {
                  darabok: [
                    { id: 'h80', szel: 651, mag: 80 },
                    { id: 'h130', szel: 842, mag: 130 }
                  ]
                }
              ]
            }
          ]
        }
      ],
      adat: {
        h80: { hossz: 651, szel: 80 },
        h130: { hossz: 842, szel: 130, megjegyzes: 'szétv 2db 40' }
      }
    }
    const h = munkalapHtml({ ...lap, anyagok: [a] })
    // hossz szerint: 842 → tétel 1*, 651 → tétel 2
    expect(h).toMatch(/font-weight="700"[^>]*>1\*</)
    expect(h).toMatch(/font-weight="700"[^>]*>2</)
    expect(h).toMatch(/MARADÉK \d+ × \d+/)
  })

  it('maradék / térkép: egész mm, nincs tizedes', () => {
    // Nagy szabad terület → eltehető maradék a térképen
    const egyDarab: LapAnyag = {
      ...anyag,
      beallitas: { ...anyag.beallitas, forgathato: true },
      terv: [
        {
          savok: [
            { szeletek: [{ darabok: [{ id: 'm-1', szel: 600, mag: 400 }] }] }
          ]
        }
      ],
      adat: { 'm-1': { hossz: 600, szel: 400 } }
    }
    const h = munkalapHtml({ ...lap, anyagok: [egyDarab] })
    expect(h).toMatch(/MARADÉK \d+ × \d+/)
    expect(h).not.toMatch(/MARADÉK \d+,\d/)
    // sáv / tábla méret a térkép fejlécében egész
    expect(h).toMatch(/\d+ × \d+ mm/)
  })

  it('élzáró összesítő: az első lapon, sok sornál külön lapon', () => {
    const e = (n: number) => Array.from({ length: n }, (_, i) => ({ anyag: 'A', elzaro: 'ABS-22/2-Színazonos', jel: 'ABS2', hosszM: 111.92 + i }))
    const h = munkalapHtml({ ...lap, elzarok: e(2) })
    expect(h.split('</article>')[0]).toContain('112,0 m')
    expect(h).toContain('1 / 3. lap')
    const sok = munkalapHtml({ ...lap, elzarok: e(20) })
    expect(sok.split('</article>')[0]).not.toContain('ABS-22/2')
    expect(sok).toContain('1 / 4. lap')
    expect(munkalapHtml(lap)).not.toContain('Élzáró összesítő')
  })
})
