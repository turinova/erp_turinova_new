import { describe, expect, it } from 'vitest'
import { code128, elIgenyTizedek, munkalapElerhetosegSor, munkalapHtml, tetelek, type LapAnyag, type Munkalap } from './munkalap'
import { anyagVagasHosszM, tablaVagasHosszFeliratok, tablaVagasTizedek, vagasHosszFelirat, vagasHosszOsszegM } from './szabasterkep'

const anyag: LapAnyag = {
  nev: 'Próba <18>', vastagsag: 18,
  boardsCharged: 2, chargedSqm: 0, wasteMulti: 1.25,
  beallitas: { hossz: 2800, szel: 2070, furesz: 4.4, szelezes: 20, felsoSzelezes: 20, hatsoSzelezes: 10, forgathato: true, vVagas: true },
  terv: [{ savok: [{ szeletek: [{ darabok: [{ id: 'a-1', szel: 600, mag: 400 }] }, { darabok: [{ id: 'a-2', szel: 400, mag: 600 }] }] }] }, { allo: true, savok: [{ szeletek: [{ darabok: [{ id: 'b-1', szel: 85, mag: 700 }] }] }] }],
  adat: { 'a-1': { hossz: 600, szel: 400, el1: '1-0', el1Nev: 'ABS1' }, 'a-2': { hossz: 600, szel: 400, el1: '1-0', el1Nev: 'ABS1' }, 'b-1': { hossz: 700, szel: 85, megjegyzes: 'szétv 2db 35' } }
}
const lap: Munkalap = { vevo: 'Kovács & Társa', rendeles: 'O-1', vonalkod: 'R-B1', gep: 'Gyuri', gyartas: '2027. 01. 05.', kiadas: 1, nyomtatva: 'ma', bruttoOsszesen: 405302, anyagok: [anyag] }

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
    expect(h).toContain('<td class="ek"><span class="nul">–</span></td><td class="el"><span class="nul">–</span></td>')
    expect(h).toContain('Próba &lt;18&gt;')
    expect(h.split('Turinova Vállalatirányítási Rendszerrel készült').length).toBe(h.split('<article>').length)
    expect(munkalapHtml({ ...lap, cegLogo: '/logo.svg' })).toContain('<img src="/logo.svg"')
    expect(h).toContain('ÁLLÓ TÁBLA')
    expect(h).not.toContain('érvénytelen')
    const falc = { ...anyag, adat: { ...anyag.adat, 'b-1': { hossz: 700, szel: 85, el1: '1-2', el1Nev: 'ABS1', el2: '1-0', el2Nev: 'FALC' } } }
    expect(munkalapHtml({ ...lap, anyagok: [falc] })).toContain('<td class="ek">1-2 + 1-0</td><td class="el">ABS1 · FALC</td>')
    expect(munkalapHtml({ ...lap, kiadas: 2 })).toContain('2. KIADÁS')
    expect(munkalapHtml({ ...lap, kiadas: 1, ervenytelen: true })).toContain(
      '1. kiadás · ÉRVÉNYTELEN'
    )
    expect(() => munkalapHtml({ ...lap, anyagok: [{ ...anyag, adat: {} }] })).toThrow('Nincs adat')
    expect(() => munkalapHtml({ ...lap, vonalkod: 'é' })).toThrow('ékezet')
    expect(() => munkalapHtml({ ...lap, vonalkod: '' })).toThrow('hiányzik')
  })

  it('1. lap: telefon + e-mail egy sorban, többi lap fejlécében nincs', () => {
    const h = munkalapHtml({
      ...lap,
      vevoTelefon: '+36 30 555 1001',
      vevoEmail: 'eva@example.com'
    })
    const elso = h.split('</article>')[0]
    // Címke nélkül, félkövéren: csak a telefonszám és az e-mail.
    const sor = '<p class="elerhet"><b>+36 30 555 1001</b><i>·</i><b>eva@example.com</b></p>'
    expect(elso).toContain(sor)
    expect(h).not.toContain('Tel.:')
    expect(h).not.toContain('E-mail:')
    const masodik = h.split('</article>')[1]
    expect(masodik).toContain(sor)
    const tobbi = h.split('</article>').slice(2).join('')
    expect(tobbi).not.toContain('+36 30 555 1001')
    expect(tobbi).not.toContain('eva@example.com')
    expect(munkalapElerhetosegSor('+36 30 555 1001', 'eva@example.com')).toBe(
      'Tel.: +36 30 555 1001 · E-mail: eva@example.com'
    )
    expect(munkalapElerhetosegSor('', 'eva@example.com')).toBe(
      'E-mail: eva@example.com'
    )
  })

  it('1. lap: csak telefon, elválasztó nélkül', () => {
    const h = munkalapHtml({ ...lap, vevoTelefon: '06301234567' })
    expect(h).toContain('<p class="elerhet"><b>06301234567</b></p>')
    expect(h).not.toContain('<i>·</i><b></b>')
    expect(munkalapElerhetosegSor('06301234567', '')).toBe('Tel.: 06301234567')
  })

  it('1. lap: nincs elérhetőség → a sor elmarad', () => {
    const h = munkalapHtml(lap)
    expect(h).not.toContain('class="elerhet"')
    expect(h).not.toContain('Tel.:')
    expect(h).not.toContain('E-mail:')
    expect(munkalapElerhetosegSor(null, null)).toBe('')
    expect(munkalapElerhetosegSor('  ', '')).toBe('')
  })

  it('1. lap vevői példány negatív, 2. lap műhely példány, a Lap a szabáslistára mutat', () => {
    const h = munkalapHtml(lap)
    const lapok = h.split('</article>')
    const vevo = lapok[0]
    const muhely = lapok[1]
    const harmadik = lapok[2]
    // A példány cella kitölti a sáv utolsó celláját: vevőn negatív, műhelyen pozitív.
    expect(vevo).toContain('<div class="peldany vevo"><strong>VEVŐ PÉLDÁNY</strong><small>1. kiadás · ma</small></div>')
    expect(vevo).not.toContain('MŰHELY PÉLDÁNY')
    expect(vevo).not.toContain('1 / ')
    expect(muhely).toContain('<div class="peldany"><strong>MŰHELY PÉLDÁNY</strong><small>1. kiadás · ma · 2 / ')
    expect(h).not.toContain('<strong>MUNKALAP</strong>')
    expect(muhely).not.toContain('VEVŐ PÉLDÁNY')
    expect(muhely).toContain('Kovács &amp; Társa')
    expect(muhely).toContain('R-B1')
    expect(harmadik).not.toContain('VEVŐ PÉLDÁNY')
    expect(harmadik).not.toContain('MŰHELY PÉLDÁNY')
    expect(harmadik).not.toContain('header class="elso"')
    const tabla = muhely.match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    const lapSzam = tabla.match(/<td>(\d+)\.<\/td><td><u>/)?.[1]
    expect(lapSzam).toBe('3')
    expect(vevo).not.toContain('<th>Lap</th>')
    expect(harmadik).toContain(`${lapSzam} / `)
    expect(h).toContain('header.elso{display:grid;grid-template-columns:auto 1fr auto;')
    expect(h).toContain('.sav .peldany.vevo{background:#000;color:#fff}')
    expect(vevo.indexOf('class="vk"')).toBeLessThan(vevo.indexOf('class="sav"'))
    expect(h).toContain('print-color-adjust:exact')
  })

  it('vevői összesítő: Panel és Élzárás, Lap és pipa nélkül', () => {
    const h = munkalapHtml({
      ...lap,
      elzarok: [
        { anyag: 'Próba <18>', elzaro: 'ABS1', jel: 'ABS1', hosszM: 1.24 },
        { anyag: 'Próba <18>', elzaro: 'ABS2', jel: 'ABS2', hosszM: 2.01 }
      ]
    })
    const vevo = h.split('</article>')[0]
    const muhely = h.split('</article>')[1]
    const tabla = vevo.match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    expect(tabla).toContain('<th>Tábla</th>')
    // Az élzárók az anyag sora alatt, behúzva (vevőn Jel nélkül).
    expect(tabla).toContain('<tr class="al"><td></td><td colspan="2"><span class="beh">└</span>ABS1</td><td></td><td></td><td></td><td></td><td class="el">1,3 m</td></tr>')
    expect(vevo).not.toContain('Élzáró összesítő')
    expect(muhely).toContain('<span class="jel">ABS2</span>ABS2</td><td colspan="3" class="kell">2,1 m</td>')
    expect(tabla).toContain('<th>m²</th>')
    expect(tabla).toContain('<th>Panel</th>')
    expect(tabla).toContain('<th>Élzárás</th>')
    expect(tabla).toContain('<td class="nagy">2</td><td class="m2">–</td>')
    expect(tabla).not.toContain('<th>Lap</th>')
    expect(tabla).not.toContain('Kikészítve')
    expect(tabla).not.toContain('<th>Szabás</th>')
    expect(tabla).toContain('<td class="nagy">3</td><td class="el">3,4 m</td>')
    expect(muhely).toContain('<th>Lap</th>')
    expect(muhely).toContain('<th>Kikészítve</th>')
    expect(muhely).toContain('<th>Szabás</th>')
  })

  it('vevői példányon bruttó összesen és előleg, a műhely példányon is', () => {
    const h = munkalapHtml(lap)
    const vevo = h.split('</article>')[0]
    const muhely = h.split('</article>')[1]
    expect(vevo).toContain('<div class="fiz">')
    // Nyugta-logika: bruttó, levont előleg (nincs: 0 Ft), kiemelt fizetendő.
    const nincs = '<div class="fiz"><div class="sor"><span>Bruttó összesen</span><b>405 302 Ft</b></div><div class="sor el"><span>Befizetett előleg</span><b>0 Ft</b></div><div class="fz"><span>Fizetendő átvételkor<small>bruttó összesen − előleg</small></span><b>405 302 Ft</b></div></div>'
    expect(vevo).toContain(nincs)
    expect(muhely).toContain(nincs)
    expect(vevo).not.toContain('class="vonal"')
    const fizetve = munkalapHtml({ ...lap, elolegOsszesen: 20000 })
    for (const pld of fizetve.split('</article>').slice(0, 2)) {
      expect(pld).toContain('<span>Befizetett előleg</span><b>− 20 000 Ft</b>')
      expect(pld).toContain('</small></span><b>385 302 Ft</b></div></div>')
    }
    expect(() => munkalapHtml({ ...lap, bruttoOsszesen: undefined })).toThrow(
      'Hiányzik az ajánlat bruttó végösszege'
    )
  })

  it('vevői példányon szolgáltatások az élzáró összesítő stílusában, az Élzárás a Kell összege', () => {
    const h = munkalapHtml({
      ...lap,
      elzarok: [
        { anyag: 'A', elzaro: 'ABS', jel: 'ABS1', hosszM: 23.11 },
        { anyag: 'A', elzaro: 'ABS', jel: 'ABS1', hosszM: 8.71 }
      ],
      szolgaltatasok: [
        { tipus: 'szabas', mennyiseg: 217.16, egyseg: 'm' },
        { tipus: 'elzaras', mennyiseg: 141.02, egyseg: 'm' },
        { tipus: 'duplungolas', mennyiseg: 1.25, egyseg: 'm²' },
        { tipus: 'szogvagas', mennyiseg: 4, egyseg: 'db' },
        { tipus: 'panthelyfuras', mennyiseg: 8, egyseg: 'db' }
      ]
    })
    const vevo = h.split('</article>')[0]
    const muhely = h.split('</article>')[1]
    expect(vevo).toContain('<div class="also"><div><h4 class="ec">Szolgáltatások</h4><table class="szolg">')
    expect(vevo).not.toContain('<th>Szolgáltatás</th>')
    // A Szabás a lap Vágáshossz összegét írja (nem az ajánlat 217,16-át), hogy egyezzen a táblázattal.
    const vagas = vagasHosszFelirat(vagasHosszOsszegM([anyagVagasHosszM(anyag.terv, anyag.beallitas)]))
    expect(vevo).toContain(`<td>Szabás</td><td class="n">${vagas}</td>`)
    expect(vevo).not.toContain('217')
    expect(vevo).toContain('<td>Élzárás</td><td class="n">32,0 m</td>')
    expect(vevo).not.toContain('141,02 m')
    expect(vevo).not.toContain('Szabás díj')
    expect(vevo).toContain('<td>Duplungolás</td><td class="n">1,250 m²</td>')
    expect(vevo).toContain('<td>Szögvágás</td><td class="n">4 db</td>')
    expect(vevo).toContain('<td>Pánthelyfúrás</td><td class="n">8 db</td>')
    expect(vevo.indexOf('Szolgáltatások')).toBeLessThan(vevo.indexOf('Bruttó összesen'))
    expect(vevo).toContain('<div class="fiz"><div class="sor"><span>Bruttó összesen</span><b>405 302 Ft</b>')
    expect(muhely).toContain('<h4 class="ec">Szolgáltatások</h4><table class="szolg">')
    // Szolgáltatások + fizetés alul, fix helyen: a műhelyen az aláírások, a vevőn az átvétel felett.
    expect(h).toContain('.also{display:grid;grid-template-columns:1fr 1fr;gap:6mm;align-items:start;margin-top:auto;')
    expect(muhely.indexOf('class="also"')).toBeLessThan(muhely.indexOf('class="alair"'))
    expect(muhely.indexOf('Szolgáltatások')).toBeLessThan(muhely.indexOf('Bruttó összesen'))
    expect(munkalapHtml(lap).split('</article>')[0]).not.toContain('Szolgáltatások')
    expect(munkalapHtml({ ...lap, szolgaltatasok: [] }).split('</article>')[0]).not.toContain('class="szolg"')
  })

  it('pánthely a megjegyzésben, szögvágott panelek külön lapon', () => {
    const panthely = 'Pánthelyfúrás 3 db – hosszú oldal (720 mm)'
    const h = munkalapHtml({
      ...lap,
      anyagok: [
        {
          ...anyag,
          adat: {
            ...anyag.adat,
            'a-1': { ...anyag.adat['a-1']!, megjegyzes: panthely }
          }
        }
      ],
      szogKartyak: [
        {
          kod: 'H1145',
          db: 2,
          jeloles: 'Ajtó',
          szabas: '720 × 400 mm',
          alak: 'Ötszög',
          elek: [{ label: 'ABS 22', sides: ['Felső'] }],
          svg: '<svg viewBox="0 0 10 10"></svg>'
        }
      ]
    })
    const lapok = h.split('</article>')
    expect(lapok[2]).toContain('Szögvágott panelek')
    expect(lapok[2]).toContain('<b>H1145</b><span>2 db</span>')
    expect(lapok[2]).toContain('720 × 400 mm')
    expect(lapok[2]).toContain('ABS 22 — Felső')
    expect(lapok[2]).toContain('<svg viewBox="0 0 10 10"></svg>')
    expect(lapok[3]).toContain('<td class="mj"><b>Pánthelyfúrás 3 db – hosszú oldal</b> (720 mm)</td>')
    expect(lapok[3]).toContain('class="m2"')
    expect(h).not.toContain('Szögkártya szerint: a kész oldalak élzárása')
    expect(munkalapHtml(lap)).not.toContain('Szögvágott panelek')
  })

  it('vevői példányon átvételi blokk, a műhely példányon nincs', () => {
    const h = munkalapHtml({
      ...lap,
      atvetel: {
        nev: 'Hírös-Ablak Kft.',
        cim: '6000 Kecskemét, Mindszenti Krt. 10.',
        nyitvatartas: 'H–P 8:00–17:00, Szo 8:00–12:00',
        telefon: '+36 30 999 2800',
        email: 'hirosablak@hirosablak.hu',
        web: 'hirosablak.hu'
      }
    })
    const lapok = h.split('</article>')
    const vevo = lapok[0]
    const muhely = lapok[1]
    expect(vevo).toContain('<div class="atvetel">')
    expect(vevo).toContain('<p><b>Átvétel:</b> Hírös-Ablak Kft., 6000 Kecskemét, Mindszenti Krt. 10. · Nyitvatartás: H–P 8:00–17:00, Szo 8:00–12:00</p>')
    expect(vevo).toContain('<p><b>Kérdése van?</b> +36 30 999 2800 · hirosablak@hirosablak.hu · hirosablak.hu · Hivatkozzon a rendelésszámra.</p>')
    expect(vevo).toContain('Hírös-Ablak Kft.')
    expect(vevo).toContain('6000 Kecskemét, Mindszenti Krt. 10.')
    expect(vevo).toContain('Nyitvatartás: H–P 8:00–17:00, Szo 8:00–12:00')
    expect(vevo).toContain('hirosablak@hirosablak.hu · hirosablak.hu')
    expect(vevo).toContain('Hivatkozzon a rendelésszámra.')
    expect(muhely).not.toContain('class="atvetel"')
    expect(muhely).not.toContain('Hivatkozzon a rendelésszámra.')
    const telefonNelkul = munkalapHtml({
      ...lap,
      atvetel: { nev: 'Hírös-Ablak Kft.', email: 'hirosablak@hirosablak.hu' }
    })
    expect(telefonNelkul.split('</article>')[0]).not.toContain('Tel.:')
  })

  it('műhely példányon is ott a szolgáltatások és a bruttó / előleg blokk, átvétel nélkül', () => {
    const h = munkalapHtml(lap)
    const lapok = h.split('</article>')
    const vevo = lapok[0]
    const muhely = lapok[1]
    expect(vevo).toContain('class="fiz"')
    expect(muhely).toContain('class="fiz"')
    expect(muhely.indexOf('class="fiz"')).toBeLessThan(muhely.indexOf('class="alair"'))
    expect(muhely).not.toContain('class="atvetel"')
  })

  it('jelmagyarázat egyik példányon sincs, aláírás csak a műhely példányon, fix helyen', () => {
    const h = munkalapHtml(lap)
    const lapok = h.split('</article>')
    const vevo = lapok[0]
    const muhely = lapok[1]
    expect(vevo).not.toContain('Jelmagyarázat')
    expect(vevo).not.toContain('Szabta')
    expect(vevo).not.toContain('Élzárta')
    expect(vevo).not.toContain('Ellenőrizte')
    expect(muhely).not.toContain('Jelmagyarázat')
    expect(h).not.toContain('class="jel"')
    expect(muhely).toContain('<div class="alair"><div>Szabta</div>')
    expect(h).toContain('main.osszlap{display:flex;flex-direction:column}')
    expect(h).toContain('.alair{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;padding-top:12mm;padding-bottom:4mm}')
    expect(muhely).toContain('Szabta')
    expect(muhely).toContain('Élzárta')
    expect(muhely).toContain('Ellenőrizte')
  })

  it('1. lap összesítő: Vágáshossz a Darab helyén, egy anyagnál nincs Összesen', () => {
    const h = munkalapHtml(lap)
    const tabla = h.match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    expect(tabla).toContain('<th>Vágáshossz</th>')
    expect(tabla).not.toContain('<th class=')
    expect(h).toContain('.ossz td.vh,.ossz td.m2,.ossz td.el{text-align:right;font-weight:700;font-size:3.9mm;white-space:nowrap}')
    expect(h).toContain('.ossz tr.fo td{height:9mm;')
    expect(tabla).not.toContain('<th>Darab</th>')
    expect(tabla).toContain('<th>Tábla (mm)</th>')
    expect(tabla).toContain('<td class="tm">2800 × 2070 × 18</td>')
    const cut = vagasHosszFelirat(anyagVagasHosszM(anyag.terv, anyag.beallitas))
    expect(tabla).toContain(`<td class="vh">${cut}</td>`)
    expect(tabla).not.toContain('Összesen')
    expect(tabla).not.toContain('class="sum"')
    expect(h).not.toContain('Összes tábla')
    const vevoFej = h.split('</article>')[0]
    const muhelyFej = h.split('</article>')[1]
    const mezo = `<div class="sav"><div><small>Rendelés</small><b>${lap.rendeles}</b></div><div><small>Gyártás napja</small><b>${lap.gyartas}</b></div><div><small>Gép</small><b>${lap.gep}</b></div><div class="peldany`
    expect(vevoFej).toContain(mezo)
    expect(muhelyFej).toContain(mezo)
    expect(h).not.toContain('class="mezok')
    expect(h).toContain('.sav{display:grid;grid-template-columns:1fr 1fr 1fr 1.3fr;')
  })

  it('vágáshossz: azonos táblák táblánként, a szabástérkép számával egyezik', () => {
    const egy = anyagVagasHosszM([anyag.terv[0]], anyag.beallitas)
    const ketto = anyagVagasHosszM([anyag.terv[0], anyag.terv[0]], anyag.beallitas)
    expect(ketto).toBeCloseTo(egy * 2, 9)
    const masik: LapAnyag = {
      ...anyag,
      nev: 'Másik',
      boardsCharged: 1,
      terv: [anyag.terv[0]],
      adat: { 'a-1': anyag.adat['a-1'], 'a-2': anyag.adat['a-2'] }
    }
    const h = munkalapHtml({ ...lap, anyagok: [anyag, masik] })
    const tabla = h.match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    const a = anyagVagasHosszM(anyag.terv, anyag.beallitas)
    const b = anyagVagasHosszM(masik.terv, masik.beallitas)
    expect(tabla).toContain(`<td class="vh">${vagasHosszFelirat(a)}</td>`)
    expect(tabla).toContain(`<td class="vh">${vagasHosszFelirat(b)}</td>`)
    expect(tabla).toContain(
      `<tr class="sum"><td colspan="3">Összesen</td><td class="nagy">3</td><td class="m2">–</td><td class="vh">${vagasHosszFelirat(vagasHosszOsszegM([a, b]))}</td><td class="nagy">5</td><td class="el">–</td></tr>`
    )
    const muhelyTabla = h.split('</article>')[1].match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    expect(muhelyTabla).toContain(
      `<tr class="sum"><td colspan="3">Összesen</td><td class="nagy">3</td><td class="m2">–</td><td class="vh">${vagasHosszFelirat(vagasHosszOsszegM([a, b]))}</td><td></td><td></td><td></td><td></td></tr>`
    )
    expect(h).not.toContain('Összes tábla')
  })

  it('tábla fejsor: vágáshossz, a kiírt értékek az anyag összegét adják', () => {
    const h = munkalapHtml(lap)
    const feliratok = tablaVagasHosszFeliratok(anyag.terv, anyag.beallitas)
    for (const felirat of feliratok) {
      expect(h).toContain(`<span class="vg">vágás <b>${felirat}</b></span>`)
    }
    const tized = feliratok.map((f) => Math.round(Number(f.replace(' m', '').replace(',', '.')) * 10))
    expect(tized.reduce((n, t) => n + t, 0)).toBe(
      Math.round(Number(anyagVagasHosszM(anyag.terv, anyag.beallitas).toFixed(1)) * 10)
    )
    // Tábla sor: egy keretes elem, szál és darabszám nélkül.
    expect(h).toContain('<h3><b>1. tábla</b><small>(1/2)</small><em>FEKVŐ TÁBLA</em><span>2800 × 2070 mm</span><i class="p">·</i><span class="vg">vágás <b>')
    expect(h).toContain('<i class="kesz">Kész <u></u></i></h3>')
    expect(h).not.toMatch(/<h3>[^\n]*szál [↔↕]/)
    expect(h).not.toMatch(/<h3>[^\n]*<span>\d+ db<\/span>/)
    expect(h).toContain('h3{display:flex;gap:2.5mm;align-items:center;height:8mm;')
  })

  it('348 FS02 táblánkénti tizedek összege a lap 127,7 m értéke', () => {
    const nyers = [19.2, 19.65, 17.794, 19.65, 25.398, 26.045]
    const tized = tablaVagasTizedek(nyers)
    expect(tized.reduce((n, t) => n + t, 0)).toBe(1277)
    expect(tized.map((t) => (t / 10).toFixed(1)).join('+')).toBe('19.2+19.7+17.8+19.6+25.4+26.0')
  })

  it('anyagFej: tábla keret, szál/szélezés, nincs fűrész/darab/sporolt', () => {
    // 351 FS08-szerű: nem szálirányos, szélezés 20
    const h = munkalapHtml(lap)
    expect(h).toContain('<div class="afej"><h2>Próba &lt;18&gt;</h2><b class="tablak">2<small>tábla</small></b></div>')
    expect(h).toContain('<p class="adat"><span>2800 × 2070 × 18 mm</span><i>·</i><span>Szélezés 20 mm</span><i>·</i><span>nem szálirányos</span></p>')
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
    expect(szal).toContain('<p class="adat"><span>2800 × 2070 × 18 mm</span><i>·</i><span>Szélezés 20 mm</span><span class="neg">SZÁLIRÁNYOS</span></p>')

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
    expect(tiz).toContain('<span class="neg">SZÉLEZÉS 10 mm</span>')
    expect(tiz).not.toContain('Szélezés 10 mm')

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
    expect(nulla).toContain('<span class="neg">SZÉLEZÉS NÉLKÜL</span>')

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
    const e = (n: number, anyagNev = 'Próba <18>') => Array.from({ length: n }, (_, i) => ({ anyag: anyagNev, elzaro: 'ABS-22/2-Színazonos', jel: 'ABS2', hosszM: 111.92 + i }))
    const h = munkalapHtml({ ...lap, elzarok: e(2) })
    expect(h.split('</article>')[0]).toContain('<td class="el">112,0 m</td>')
    expect(h.split('</article>')[1]).toContain('<td colspan="3" class="kell">112,0 m</td>')
    expect(h).toContain('2 / 4. lap')
    // Ismeretlen anyagnévhez tartozó élzáró: nem tudjuk az anyag alá tenni → külön lap.
    expect(munkalapHtml({ ...lap, elzarok: e(2, 'A') }).split('</article>')[2]).toContain('Élzáró összesítő')
    // 20 élzáró még elfér (sűrű mód), 40 már nem.
    const kozepes = munkalapHtml({ ...lap, elzarok: e(20) })
    expect(kozepes.split('</article>')[0]).toContain('ABS-22/2')
    expect(kozepes).not.toContain('Élzáró összesítő')
    const sok = munkalapHtml({ ...lap, elzarok: e(40) })
    expect(sok.split('</article>')[0]).not.toContain('ABS-22/2')
    expect(sok.split('</article>')[1]).not.toContain('ABS-22/2')
    expect(sok.split('</article>')[2]).toContain('Élzáró összesítő')
    expect(sok).toContain('2 / 5. lap')
    expect(munkalapHtml(lap)).not.toContain('Élzáró összesítő')
  })

  it('szabáslista: Él (m) a tétel kész darabjaira, 0-0 üres', () => {
    const a: LapAnyag = {
      ...anyag,
      adat: {
        'a-1': {
          hossz: 600,
          szel: 400,
          el1: '0-2',
          el1Nev: '4',
          el2: '1-0',
          el2Nev: 'ABS2',
          elIgeny: [
            { kod: '4', m: 0.85 },
            { kod: 'ABS2', m: 0.65 }
          ],
          keszDb: 1
        },
        'a-2': {
          hossz: 600,
          szel: 400,
          el1: '0-2',
          el1Nev: '4',
          el2: '1-0',
          el2Nev: 'ABS2',
          elIgeny: [
            { kod: '4', m: 0.85 },
            { kod: 'ABS2', m: 0.65 }
          ],
          keszDb: 1
        },
        'b-1': { hossz: 700, szel: 85, megjegyzes: 'szétv 2db 35' }
      }
    }
    const h = munkalapHtml({ ...lap, anyagok: [a] })
    expect(h).toContain('<th class="em">Él (m)</th>')
    expect(h).toContain('<td class="ek">0-2 + 1-0</td><td class="el">4 · ABS2</td><td class="em">1,7 · 1,3</td>')
    expect(h).toContain('<td class="ek"><span class="nul">–</span></td><td class="el"><span class="nul">–</span></td><td class="em"><span class="nul">–</span></td>')
    // Ha az anyag egyik tételénél sincs Él (m), az oszlop elmarad.
    expect(munkalapHtml(lap)).not.toContain('Él (m)')
  })

  it('szögpanelnél az Élzárás a szögkártyára mutat, az Élanyag a ferde kódot is írja', () => {
    const a: LapAnyag = {
      ...anyag,
      adat: {
        ...anyag.adat,
        'a-1': {
          hossz: 1000,
          szel: 500,
          el1: '1-0',
          el1Nev: 'ABS1',
          el2: '1-1',
          el2Nev: 'ABS2',
          szogKartya: true,
          elIgeny: [
            { kod: 'ABS1', m: 1.04 },
            { kod: 'ABS2', m: 1.58 },
            { kod: '4', m: 0.66 }
          ]
        }
      }
    }
    const h = munkalapHtml({
      ...lap,
      anyagok: [a],
      szogKartyak: [
        {
          kod: 'H1145',
          db: 1,
          szabas: '1000 × 500 mm',
          alak: 'Trapéz',
          elek: [
            { label: 'ABS2', sides: ['Felső', 'Bal'] },
            { label: 'ABS1', sides: ['Alsó'] },
            { label: '4', sides: ['Ferde'] }
          ],
          svg: '<svg viewBox="0 0 10 10"></svg>'
        }
      ]
    })
    expect(h).toContain(
      '<td class="ek szog">Szögkártya</td><td class="el">ABS1 · ABS2 · 4</td>'
    )
    expect(h).not.toContain('<td class="ek">1-0 + 1-1</td>')
    expect(h).toContain('4 — Ferde')
    expect(h).not.toContain('Szögkártya szerint: a kész oldalak élzárása')
  })

  it('Tábla és m²: vevő és műhely ugyanazt az ajánlati mennyiséget írja', () => {
    const kevert: LapAnyag = {
      ...anyag,
      boardsCharged: 1,
      chargedSqm: 4.1668,
      wasteMulti: 1.25
    }
    const h = munkalapHtml({ ...lap, anyagok: [kevert] })
    const vevo = h.split('</article>')[0].match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    const muhely = h.split('</article>')[1].match(/<table class="ossz[\s\S]*?<\/table>/)?.[0] ?? ''
    expect(vevo).toContain('<td class="nagy">1</td><td class="m2">3,33</td>')
    expect(muhely).toContain('<td class="nagy">1</td><td class="m2">3,33</td>')
    expect(munkalapHtml(lap)).toContain('<td class="m2">–</td>')
    expect(munkalapHtml(lap)).not.toContain('<td class="m2">0,00</td>')
    expect(h).not.toContain('Összes tábla')
    expect(() =>
      munkalapHtml({
        ...lap,
        anyagok: [{ ...anyag, boardsCharged: undefined, chargedSqm: undefined, wasteMulti: undefined }]
      })
    ).toThrow('Hiányzik az ajánlat mennyisége')
  })

  it('0 tábla (m²-es árazás) „–”, a szolgáltatás és a fizetés teteje egy vonalban', () => {
    const m2es: LapAnyag = { ...anyag, boardsCharged: 0, chargedSqm: 3, wasteMulti: 1.25 }
    const h = munkalapHtml({ ...lap, anyagok: [m2es] })
    expect(h.split('</article>')[0]).toContain('<td class="nagy">–</td><td class="m2">2,40</td>')
    expect(h).not.toContain('<td class="nagy">0</td>')
    expect(h).toContain('.also{display:grid;grid-template-columns:1fr 1fr;gap:6mm;align-items:start;')
  })

  it('nincs gyártási nap: vevőn „egyeztetés alatt”, műhelyen üres', () => {
    for (const gyartas of ['', '—', ' - ']) {
      const [vevo, muhely] = munkalapHtml({ ...lap, gyartas }).split('</article>')
      expect(vevo).toContain('<small>Gyártás napja</small><b class="egy">egyeztetés alatt</b>')
      expect(muhely).toContain('<small>Gyártás napja</small><b>&nbsp;</b>')
    }
    expect(munkalapHtml(lap)).toContain('<small>Gyártás napja</small><b>2027. 01. 05.</b>')
  })

  it('Él (m) tizedei összeadva a Kell értékét adják', () => {
    const nyers = [6.368, 3.32, 4.752, 1.528, 0.764, 3.128, 4.108, 3.528]
    const tized = elIgenyTizedek(nyers)
    expect(tized.reduce((n, t) => n + t, 0)).toBe(275)
    expect(tized.map((t) => (t / 10).toFixed(1)).join('+')).toBe('6.4+3.3+4.8+1.5+0.8+3.1+4.1+3.5')
  })

  it('vevő példány élzáró összesítő: Jel és Kikészítve nélkül, a műhelyen megvan', () => {
    const h = munkalapHtml({ ...lap, elzarok: [{ anyag: 'Próba <18>', elzaro: 'ABS-22/2', jel: 'ABS2', hosszM: 12.04 }] })
    const [vevo, muhely] = h.split('</article>')
    expect(vevo).toContain('<span class="beh">└</span>ABS-22/2</td><td></td><td></td><td></td><td></td><td class="el">12,1 m</td></tr>')
    expect(vevo).not.toContain('class="jel"')
    expect(vevo).not.toContain('Kikészítve')
    expect(muhely).toContain('<tr class="al"><td></td><td colspan="2"><span class="jel">ABS2</span>ABS-22/2</td><td colspan="3" class="kell">12,1 m</td><td></td><td><u class="k"></u></td><td></td><td></td></tr>')
  })

  it('átvétel: az ünnepi / rendkívüli nyitvatartás nem kerül a lapra', () => {
    const h = munkalapHtml({ ...lap, atvetel: { nev: 'Cég', nyitvatartas: 'H–P 8:00–17:00', nyitvatartasMegjegyzes: 'December 24. – január 2. zárva.' } })
    expect(h).toContain('Nyitvatartás: H–P 8:00–17:00')
    expect(h).not.toContain('December 24.')
    expect(munkalapHtml({ ...lap, atvetel: { nyitvatartasMegjegyzes: 'Zárva' } })).not.toContain('class="atvetel"')
  })

  it('szabáslista: a számok egy alapvonalon, a fejlécek az értékekhez igazítva', () => {
    const h = munkalapHtml(lap)
    expect(h).toContain('.lista td{height:5.6mm;line-height:5mm;vertical-align:middle}')
    expect(h).toContain('.lista th.me,.lista th.em{text-align:right}')
    expect(h).toContain('.lista th.el,.lista th.mj{text-align:left}')
    expect(h).toContain('.lista .tb{width:15mm;text-align:center}')
  })
})

describe('szálirány-erezet a térképen', () => {
  it('szálirányos fekvő táblán vízszintes erezet minden darabon, a feliratok fehér körvonallal', () => {
    const a: LapAnyag = { ...anyag, beallitas: { ...anyag.beallitas, forgathato: false }, terv: [anyag.terv[0]], adat: { 'a-1': anyag.adat['a-1'], 'a-2': anyag.adat['a-2'] } }
    const h = munkalapHtml({ ...lap, anyagok: [a] })
    expect(h).toContain('<svg class="rajz szal"')
    expect(h).toMatch(/<pattern id="[^"]+-g" width="10" height="1.6"/)
    expect((h.match(/class="erezet"/g) ?? []).length).toBe(2)
    expect(h).toContain('.rajz.szal text{paint-order:stroke;stroke:#fff;stroke-width:.5;stroke-linejoin:round}')
  })
  it('szálirányos álló táblán függőleges erezet', () => {
    const a: LapAnyag = { ...anyag, beallitas: { ...anyag.beallitas, forgathato: false }, terv: [anyag.terv[1]], adat: { 'b-1': anyag.adat['b-1'] } }
    const h = munkalapHtml({ ...lap, anyagok: [a] })
    expect(h).toMatch(/<pattern id="[^"]+-g" width="1.6" height="10"/)
    expect((h.match(/class="erezet"/g) ?? []).length).toBe(1)
  })
  it('nem szálirányos anyagon nincs erezet', () => {
    const h = munkalapHtml(lap)
    expect(h).not.toContain('class="erezet"')
    expect(h).not.toContain('rajz szal')
    expect(h).not.toMatch(/<pattern id="[^"]+-g"/)
  })
})
