/**
 * Sigma (WinCut) .012 vágási program és .lst munkalista írása, olvasása.
 * A formátum a gép mappájában lévő, Korpusz által írt fájlokból van, ezekre bájtra azonosan ír vissza.
 * FONTOS: a gép windows-1250 kódolást vár. Mindig a bajtok() eredményét mentsd, ne a szöveget.
 */
export type SigmaCimke = {
  azonosito: string // "001_00001": táblaszám_sorszám, a sorszám táblákon át folytatódik
  hossz: number
  szel: number
  szaliranyos: boolean
  vevo: string
  megjegyzes: string
  anyagNev: string
  el1: string // pl. "1-2"
  el2: string // pl. "0-0"
  el1Nev: string
  el2Nev: string
}
/** cimke: index a cimkek tömbben */
export type SigmaDarab = { szel: number; mag: number; cimke: number }
export type SigmaSzelet = { szel: number; sorok: { mag: number; darabok: SigmaDarab[] }[] }
export type SigmaSav = { mag: number; szelezes: number; szeletek: SigmaSzelet[] }
export type SigmaTabla = {
  kod: string
  hossz: number
  szel: number
  vastagsag: number
  szelezes: number
  savok: SigmaSav[]
  cimkek: SigmaCimke[]
}

const CRLF = '\r\n'
const E = 0.05

export function irSigma(t: SigmaTabla): string {
  const sor: string[] = []
  const hiv: string[] = []
  const vag = (op: string, m: number, c?: number) => {
    sor.push(`${op},${m.toFixed(6)},1,0.000000,0.000000,0.000000,0.000000`)
    hiv.push(c === undefined ? '' : `(${c + 1})`)
  }
  const zar = (op: string) => {
    sor.push(op)
    hiv.push('')
  }
  // Szélezés nélkül a régi programokban sincs RY és RX sor, nem 0 áll bennük.
  if (t.szelezes > 0) vag('RY', t.szelezes)
  for (const s of t.savok) {
    vag('Y', s.mag)
    if (s.szelezes > 0) vag('RX', s.szelezes)
    for (const x of s.szeletek) {
      const u0 = x.sorok[0]
      if (x.sorok.length === 1 && u0.darabok.length === 1 && Math.abs(u0.mag - s.mag) < E && Math.abs(u0.darabok[0].szel - x.szel) < E) {
        vag('X', x.szel, u0.darabok[0].cimke)
        if (s.szeletek.length > 1) zar('U*')
        continue
      }
      vag('X', x.szel)
      for (const u of x.sorok) {
        if (u.darabok.length === 1 && Math.abs(u.darabok[0].szel - x.szel) < E) {
          vag('U', u.mag, u.darabok[0].cimke)
          if (x.sorok.length > 1) zar('V*')
        } else {
          vag('U', u.mag)
          for (const d of u.darabok) vag('V', d.szel, d.cimke)
        }
      }
    }
  }
  // A vessző és a sortörés elcsúsztatná a címke mezőit.
  const sz = (v: string) => v.replace(/[,\r\n]+\s*/g, ' ')
  const cimke = (c: SigmaCimke) => {
    const m = `${c.hossz.toFixed(2)},${c.szel.toFixed(2)}`
    return `,,1,,,${c.azonosito},${m},${t.vastagsag.toFixed(2)},${sz(t.kod).replace(/ /g, '_')},${c.szaliranyos ? 1 : 0},1,,,,,${sz(c.vevo)},${sz(c.megjegyzes)},${sz(c.anyagNev)},${m},${c.el1},${c.el2},${sz(c.el1Nev)},${sz(c.el2Nev)},${sz(c.vevo)},,,,,,,,,,`
  }
  return [
    '[Intestazione]',
    `Descrizione=${t.kod}`,
    `Lunghezza=${t.hossz.toFixed(6)}`,
    `Larghezza=${t.szel.toFixed(6)}`,
    `Spessore=${t.vastagsag.toFixed(6)}`,
    `AltPacco=${t.vastagsag.toFixed(6)}`,
    '',
    '[Righe]',
    `NumeroRighe=${sor.length}`,
    ...sor.map((v, i) => `${i + 1}=${v}`),
    '',
    '[Dati]',
    `NumeroDati=${t.cimkek.length}`,
    ...t.cimkek.map((c, i) => `${i + 1}=${cimke(c)}`),
    '',
    '[Riferimenti]',
    ...hiv.map((v, i) => `${i + 1}=${v}`),
    ''
  ].join(CRLF)
}

/** A munka táblái sorrendben. Ezt nyitja meg a kezelő a gépen. */
export const irSigmaLista = (fajlok: string[]) =>
  ['[Intestazione]', 'Descrizione=', '', '[Righe]', `NumeroRighe=${fajlok.length}`, ...fajlok.map((f, i) => `${i + 1}=C:\\WinCut\\Prg\\${f},1,0`), ''].join(CRLF)

/** Korpusz-fájl visszaolvasása. Ismételt (pakett) vagy kézzel írt programnál hibát dob. */
export function olvasSigma(szoveg: string): SigmaTabla {
  const r: Record<string, Map<string, string>> = {}
  let most = ''
  for (const l of szoveg.split(/\r?\n/)) {
    if (l.startsWith('[')) r[(most = l.slice(1, -1))] = new Map()
    else if (most && l.includes('=')) r[most].set(l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1))
  }
  const fej = r['Intestazione']
  const t: SigmaTabla = { kod: fej.get('Descrizione') ?? '', hossz: Number(fej.get('Lunghezza')), szel: Number(fej.get('Larghezza')), vastagsag: Number(fej.get('Spessore')), szelezes: 0, savok: [], cimkek: [] }
  for (let i = 1; i <= Number(r['Dati'].get('NumeroDati')); i++) {
    const d = r['Dati'].get(String(i))!.split(',')
    t.cimkek.push({ azonosito: d[5], hossz: Number(d[6]), szel: Number(d[7]), szaliranyos: d[10] === '1', vevo: d[16], megjegyzes: d[17], anyagNev: d[18], el1: d[21], el2: d[22], el1Nev: d[23], el2Nev: d[24] })
  }
  let x: SigmaSzelet | undefined
  for (let i = 1; i <= Number(r['Righe'].get('NumeroRighe')); i++) {
    const [op, ertek, db] = r['Righe'].get(String(i))!.split(',')
    const m = Number(ertek)
    const h = r['Riferimenti'].get(String(i)) ?? ''
    if (op === 'U*' || op === 'V*') continue
    if (Number(db) !== 1 || (h.match(/\(/g) ?? []).length > 1) throw new Error(`${i}. sor: ismételt vágás, ezt nem kezeljük`)
    const c = h ? Number(h.slice(1, -1)) - 1 : null
    const s = t.savok[t.savok.length - 1]
    if (op === 'RY') t.szelezes = m
    else if (op === 'Y') t.savok.push({ mag: m, szelezes: 0, szeletek: [] })
    else if (op === 'RX') s.szelezes = m
    else if (op === 'X') s.szeletek.push((x = { szel: m, sorok: c === null ? [] : [{ mag: s.mag, darabok: [{ szel: m, mag: s.mag, cimke: c }] }] }))
    else if (op === 'U') x!.sorok.push({ mag: m, darabok: c === null ? [] : [{ szel: x!.szel, mag: m, cimke: c }] })
    else if (op === 'V') {
      const u = x!.sorok[x!.sorok.length - 1]
      u.darabok.push({ szel: m, mag: u.mag, cimke: c! })
    } else throw new Error(`${i}. sor: nem kezelt vágás: ${op}`)
  }
  return t
}

const EKEZET: Record<string, number> = { á: 0xe1, é: 0xe9, í: 0xed, ó: 0xf3, ö: 0xf6, ő: 0xf5, ú: 0xfa, ü: 0xfc, ű: 0xfb, Á: 0xc1, É: 0xc9, Í: 0xcd, Ó: 0xd3, Ö: 0xd6, Ő: 0xd5, Ú: 0xda, Ü: 0xdc, Ű: 0xdb, ä: 0xe4, Ä: 0xc4, ß: 0xdf, '°': 0xb0, '×': 0xd7, '–': 0x96, '\u00a0': 0xa0 }

/** windows-1250 bájtok. A táblázatban nem szereplő jelből kérdőjel lesz. */
export const bajtok = (s: string): Uint8Array => Uint8Array.from(Array.from(s.normalize('NFC')), (c) => (c.charCodeAt(0) < 128 && c.length === 1 ? c.charCodeAt(0) : (EKEZET[c] ?? 63)))
