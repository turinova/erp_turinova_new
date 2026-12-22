/**
 * Nyomtatott munkalap: A4 álló, fekete-fehér. Egy kész HTML-oldalt ad, ezt kell kinyomtatni.
 * 1. lap vevői példány, 2. lap műhely példány. Utána anyagonként: szabáslista, majd a szabástérképek.
 * Nincs függősége. Minden kimenő méret mm.
 */
import {
  planPieceLabel,
  renderPieceLabelSvg,
  szEgeszMm,
  type PieceTooltipInfo
} from './darab-felirat'
import { anyagVagasHosszM, elhelyez, eltehetoE, hatsoSzelE, tablaBeallitas, tablaVagasHosszFeliratok, vagasHosszFelirat, vagasHosszOsszegM, type Beallitas, type Elhelyezett, type Tabla } from './szabasterkep'

export type LapDarab = {
  hossz: number
  szel: number
  megjegyzes?: string
  el1?: string
  el1Nev?: string
  el2?: string
  el2Nev?: string
  /** Egy kész darab élanyag-igénye méterben, ráhagyással. Sorrend a nyomtatáskor az Élanyag sorrendje. */
  elIgeny?: { kod: string; m: number }[]
  /** Kész darab / lerakott gyártási darab. Hiányzik: 1. */
  keszDb?: number
}
export type LapAnyag = {
  nev: string
  /** Párosítás az ajánlat anyagsorához. */
  anyagId?: string
  vastagsag: number
  terv: Tabla[]
  beallitas: Beallitas
  adat: Record<string, LapDarab>
  /** A motor `szelezesselSporolt` értéke. */
  szelezesselSporolt?: number
  /** Ajánlat összesítő db — csak teljes táblaként árazott lapok. */
  boardsCharged?: number
  /** Ajánlat charged m² (waste-tel). Kiírás: chargedSqm / wasteMulti. */
  chargedSqm?: number
  wasteMulti?: number
}
export type Munkalap = {
  vevo: string
  munka?: string // pl. a projekt neve
  /** Tárolt telefonszám, átformázás nélkül. Csak az 1. lapon. */
  vevoTelefon?: string
  /** Ügyfél e-mail. Csak az 1. lapon. */
  vevoEmail?: string
  rendeles: string // O-2026-716
  vonalkod: string // amit a pult beolvas
  gep: string
  gyartas: string // 2027. 01. 05.
  kiadas: number // 1, módosítás után 2, 3...
  nyomtatva: string
  megjegyzes?: string
  /** Régi kiadás újranyomtatása — fejlécben a kiadásszám mellett. */
  ervenytelen?: boolean
  /** Kép címe vagy data URI. A céglogó az első lap tetejére, a Turinova-logó minden lap aljára kerül. */
  cegLogo?: string
  cegNev?: string
  turinovaLogo?: string
  /** Az ajánlat „Élzáró összesítő” táblája. `jel`: ahogy a szabáslista Élanyag oszlopában szerepel, pl. "ABS2". */
  elzarok?: { anyag: string; elzaro: string; jel: string; hosszM: number }[]
  /** Nyomtatás / mentés fájlneve (ékezet nélkül); a lapon megjelenő nevek ékezetesek maradnak. */
  fajlnev?: string
  /** Vevői példány átvételi blokkja. Kész szöveg a cégadatokból. */
  atvetel?: {
    nev?: string
    cim?: string
    nyitvatartas?: string
    nyitvatartasMegjegyzes?: string
    telefon?: string
    email?: string
    web?: string
  }
  anyagok: LapAnyag[]
  /** Szögvágott panelek lapja. Hiányzik vagy üres: a lap elmarad. */
  szogKartyak?: MunkalapSzogKartya[]
  /** Komplett ajánlat bruttó végösszege. Csak a vevői példányon. */
  bruttoOsszesen?: number
  /**
   * Ajánlat összesítő szolgáltatásai, csak mennyiség. Az Élzárás nyomtatáskor a Kell összeg.
   * Hiányzik: régi snapshot, nyomtatáskor pótolható. Üres tömb: nincs ajánlati szolgáltatássor.
   */
  szolgaltatasok?: MunkalapSzolgaltatas[]
}

export type MunkalapSzolgaltatasTipus =
  | 'szabas'
  | 'elzaras'
  | 'duplungolas'
  | 'szogvagas'
  | 'panthelyfuras'

export type MunkalapSzolgaltatas = {
  tipus: MunkalapSzolgaltatasTipus
  mennyiseg: number
  egyseg: 'm' | 'm²' | 'db'
}

export type MunkalapSzogKartya = {
  kod: string
  db: number
  jeloles?: string
  szabas: string
  alak: string
  elek: Array<{ label: string; sides: string[] }>
  svg: string
}

const LAP_M = 264 // a fejléc és a lábléc közötti hely
const SOR = 5.6
const FEKVO = 17.2 // a fekvő tábla méretaránya, 1 : ennyi. Kettő fér egy lapra.
const ALLO = 12.8
const ALLO_MIN = 18 // ennél kisebb rajz már nem jól olvasható
const sz = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
/** Szabástérkép / maradék: mindig egész mm (floor). */
const szEgesz = szEgeszMm
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** 1. lap Megrendelő blokk: Tel. / E-mail, hiányzó mező nélkül. */
export function munkalapElerhetosegSor(
  telefon?: string | null,
  email?: string | null
): string {
  const tel = (telefon ?? '').trim()
  const mail = (email ?? '').trim()
  if (tel && mail) return `Tel.: ${tel} · E-mail: ${mail}`
  if (tel) return `Tel.: ${tel}`
  if (mail) return `E-mail: ${mail}`
  return ''
}

/** FALC h-sz mellett a puszta „falc” token ne jelenjen meg (régi adat is). */
function sanitizeMunkalapMegjegyzes(note: string): string {
  const parts = note
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (!parts.some((p) => /^FALC\s+\d+\s*-\s*\d+$/i.test(p))) return note
  return parts.filter((p) => !/^falc$/i.test(p)).join(', ')
}
const elek = (s?: string): [number, number] => {
  const m = /^(\d)-(\d)$/.exec((s ?? '').trim())
  return m ? [Number(m[1]), Number(m[2])] : [0, 0]
}

/** Code 128 B, SVG-ben. A csendes zóna benne van. */
const MINTA = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ')
export function code128(s: string): number[] {
  const t = s.trim()
  if (!t) throw new Error('A vonalkód hiányzik — munkalap nem nyomtatható.')
  if (!/^[ -~]+$/.test(t)) {
    throw new Error(`A vonalkód csak ékezet nélküli jeleket tartalmazhat: ${t}`)
  }
  const k = [104, ...Array.from(t, (c) => c.charCodeAt(0) - 32)]
  return [...k, k.reduce((a, v, i) => a + v * Math.max(i, 1), 0) % 103, 106]
}
function vonalkod(s: string, mag: number, modul = 0.38): string {
  let x = 10
  const ki: string[] = []
  for (const k of code128(s)) Array.from(MINTA[k], Number).forEach((w, i) => {
    if (i % 2 === 0) ki.push(`<rect x="${x}" y="0" width="${w}" height="1"/>`)
    x += w
  })
  return `<svg class="vk" viewBox="0 0 ${x + 10} 1" preserveAspectRatio="none" style="width:${((x + 10) * modul).toFixed(2)}mm;height:${mag}mm" shape-rendering="crispEdges">${ki.join('')}</svg>`
}

export type Tetel = LapDarab & { szam: number; db: number; tablak: Set<number>; idk: string[] }
const kulcs = (d: LapDarab) => [d.hossz, d.szel, d.el1, d.el1Nev, d.el2, d.el2Nev, d.megjegyzes].join('|')

/** Azonos darabok egy tételben. Sorrend: hossz, majd szél szerint csökkenő. A szám a térképen is ez. */
export function tetelek(a: LapAnyag): Tetel[] {
  const m = new Map<string, Tetel>()
  a.terv.forEach((t, i) => t.savok.forEach((s) => s.szeletek.forEach((z) => z.darabok.forEach((d) => {
    const p = a.adat[d.id]
    if (!p) throw new Error(`Nincs adat ehhez a darabhoz: ${d.id}`)
    const k = kulcs(p)
    const q = m.get(k) ?? { ...p, szam: 0, db: 0, tablak: new Set<number>(), idk: [] }
    q.db++
    q.tablak.add(i + 1)
    q.idk.push(d.id)
    m.set(k, q)
  }))))
  return [...m.values()].sort((p, q) => q.hossz - p.hossz || q.szel - p.szel).map((q, i) => ({ ...q, szam: i + 1 }))
}

/** Placement id → tétel (szabástérkép UI + munkalap közös számozás). */
export function tetelByPlacementId(a: LapAnyag): Map<string, Tetel> {
  return new Map(tetelek(a).flatMap((q) => q.idk.map((id) => [id, q] as const)))
}

export function tetelToTooltipInfo(q: Tetel): PieceTooltipInfo {
  return {
    szam: q.szam,
    hossz: q.hossz,
    szel: q.szel,
    megjegyzes: q.megjegyzes,
    el1: q.el1,
    el1Nev: q.el1Nev,
    el2: q.el2,
    el2Nev: q.el2Nev
  }
}

/** Placement id → tooltip / felirat info (UI). */
export function tetelTooltipById(a: LapAnyag): Record<string, PieceTooltipInfo> {
  const out: Record<string, PieceTooltipInfo> = {}
  for (const [id, q] of tetelByPlacementId(a)) {
    out[id] = tetelToTooltipInfo(q)
  }
  return out
}

/** "1-4, 7" */
const tol = (s: Set<number>) => {
  const n = [...s].sort((a, b) => a - b)
  const ki: string[] = []
  for (let i = 0; i < n.length; i++) {
    let j = i
    while (n[j + 1] === n[j] + 1) j++
    ki.push(j > i + 1 ? `${n[i]}–${n[j]}` : n.slice(i, j + 1).join(', '))
    i = j
  }
  return ki.join(', ')
}

function terkep(a: LapAnyag, ti: number, szamok: Map<string, Tetel>, M: number, vagasFelirat: string, hid: string): string {
  const t = a.terv[ti]
  const b = tablaBeallitas(t, a.beallitas)
  const r = elhelyez(t, a.beallitas)
  const [BAL, W, H] = [13, b.hossz / M, b.szel / M]
  const ki: string[] = []
  const Y = (y: number, mag: number) => (b.szel - y - mag) / M
  const szoveg = (x: number, y: number, s: string, m: number, o = '') => `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${m.toFixed(2)}" ${o}>${esc(s)}</text>`
  ki.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="url(#${hid})"/>`)
  for (const m of r.maradek) {
    if (hatsoSzelE(m, b) || !eltehetoE(m)) continue
    const [x, y, w, h] = [m.x / M, Y(m.y, m.mag), m.szel / M, m.mag / M]
    ki.push(`<rect x="${x + 0.6}" y="${y + 0.6}" width="${w - 1.2}" height="${h - 1.2}" fill="#fff" stroke="#000" stroke-width=".25" stroke-dasharray="2 1.2"/>`)
    const f = h > w * 1.3
    ki.push(szoveg(x + w / 2, y + h / 2, `MARADÉK ${szEgesz(m.szel)} × ${szEgesz(m.mag)}`, Math.min(3.4, (f ? h : w) / 15), `text-anchor="middle" dominant-baseline="central"${f ? ` transform="rotate(-90 ${x + w / 2} ${y + h / 2})"` : ''}`))
  }
  for (const d of r.darabok) ki.push(darab(d, M, Y(d.y, d.mag), a.adat[d.id], szamok.get(d.id)!))
  // Bal oldalt: a sávok száma és magassága, méretvonallal.
  const savok = new Map<number, { y: number; mag: number }>()
  for (const d of r.darabok) {
    const s = savok.get(d.sav) ?? { y: d.y, mag: 0 }
    savok.set(d.sav, { y: s.y, mag: Math.max(s.mag, d.y + d.mag - s.y) })
  }
  for (const [i, s] of savok) {
    const [y1, y2] = [Y(s.y, s.mag), Y(s.y, 0)]
    const k = (y1 + y2) / 2
    ki.push(`<path d="M-1 ${y1}H-5M-1 ${y2}H-5M-4 ${y1}V${y2}" stroke="#000" stroke-width=".2" fill="none"/><path d="M-4.8 ${y1 + 0.8}L-3.2 ${y1 - 0.8}M-4.8 ${y2 + 0.8}L-3.2 ${y2 - 0.8}" stroke="#000" stroke-width=".35"/>`)
    // <100 mm vagy szűk SVG: „3.” + alatta méret; különben „3. sáv 100”
    const keskeny = s.mag < 100 || y2 - y1 < 14
    if (keskeny) {
      ki.push(
        `<text x="-6.4" y="${k.toFixed(2)}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 -6.4 ${k.toFixed(2)})"><tspan font-size="2.4" font-weight="700">${i + 1}.</tspan><tspan x="-6.4" dy="1.15em" font-size="2.1">${esc(szEgesz(s.mag))}</tspan></text>`
      )
    } else {
      ki.push(
        szoveg(
          -6.4,
          k,
          `${i + 1}. sáv  ${szEgesz(s.mag)}`,
          2.9,
          `text-anchor="middle" transform="rotate(-90 -6.4 ${k})"`
        )
      )
    }
  }
  ki.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#000" stroke-width=".7"/>`)
  const db = r.darabok.length
  return `<section class="terkep"><h3><b>${ti + 1}.</b> tábla <small>/ ${a.terv.length}</small><em>${t.allo ? 'ÁLLÓ TÁBLA' : 'FEKVŐ TÁBLA'}</em><span>${szEgesz(b.hossz)} × ${szEgesz(b.szel)} mm</span><span>${db} db</span><span class="vg">vágás <b>${esc(vagasFelirat)}</b></span>${a.beallitas.forgathato ? '' : `<span>szál ${t.allo ? '↕' : '↔'}</span>`}<i>kész <u></u></i></h3>
<svg class="rajz" viewBox="${-BAL} -0.5 ${W + BAL + 1} ${H + 1}" style="width:${(W + BAL + 1).toFixed(2)}mm;height:${(H + 1).toFixed(2)}mm"><defs><pattern id="${hid}" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V2.4" stroke="#000" stroke-width=".12"/></pattern></defs>${ki.join('')}</svg></section>`
}

function darab(d: Elhelyezett, M: number, y: number, p: LapDarab, q: Tetel): string {
  const [x, w, h] = [d.x / M, d.szel / M, d.mag / M]
  const plan = planPieceLabel({
    drawWMm: d.szel,
    drawHMm: d.mag,
    szam: q.szam,
    megjegyzes: p.megjegyzes,
    M
  })
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width=".3"/>${renderPieceLabelSvg(plan, { x, y, M })}`
}

/**
 * Anyagnév alatti egyetlen tagolt sor (ugyanakkora magasság, mint a régi .adat).
 * Nincs: darab/tétel, fűrészlap, szelezesselSporolt.
 */
function anyagFejHtml(a: LapAnyag): string {
  const b = a.beallitas
  const n = a.terv.length
  const meret = `${Math.round(b.hossz)} × ${Math.round(b.szel)} × ${Math.round(a.vastagsag)} mm`
  const szal = b.forgathato
    ? `<span class="sep norm">nem szálirányos</span>`
    : `<span class="sep neg">SZÁLIRÁNYOS</span>`
  const szelMm = Math.round(Number(b.szelezes) || 0)
  const szelez =
    szelMm <= 0
      ? `<span class="sep neg">SZÉLEZÉS NÉLKÜL</span>`
      : szelMm === 20
        ? `<span class="sep norm">szélezés ${szelMm} mm</span>`
        : `<span class="sep neg">SZÉLEZÉS ${szelMm} mm</span>`
  return `<h2>${esc(a.nev)}</h2><p class="adat"><span class="tablak">${n} tábla</span><span class="sep meret">${meret}</span>${szal}${szelez}</p>`
}

/** Kell-lel azonos kiírás: 1 tizedes, felfelé, tizedesvessző. */
export function elIgenyFelirat(m: number): string {
  return (Math.ceil(m * 10 - 1e-6) / 10).toFixed(1).replace('.', ',')
}

/** Tétel élanyag-igénye: kész darab × elIgeny, Élanyag sorrendben. */
export function tetelElIgeny(a: LapAnyag, q: Tetel): { kod: string; m: number }[] {
  const sum = new Map<string, number>()
  for (const id of q.idk) {
    const d = a.adat[id]
    if (!d?.elIgeny?.length) continue
    const mult = d.keszDb && d.keszDb > 0 ? d.keszDb : 1
    for (const sor of d.elIgeny) {
      const kod = sor.kod.trim()
      if (!kod) continue
      sum.set(kod, (sum.get(kod) ?? 0) + sor.m * mult)
    }
  }
  const pref = [q.el1Nev, q.el2Nev].map((n) => (n ?? '').trim()).filter(Boolean)
  const out: { kod: string; m: number }[] = []
  const seen = new Set<string>()
  for (const kod of pref) {
    if (seen.has(kod) || !sum.has(kod)) continue
    seen.add(kod)
    out.push({ kod, m: sum.get(kod)! })
  }
  for (const [kod, m] of sum) {
    if (seen.has(kod)) continue
    out.push({ kod, m })
  }
  return out
}

/**
 * Tételenkénti 1 tizedes úgy, hogy az összeg a Kell kerekítésével egyezzen:
 * a nyers összeg felfelé kerekítve, a maradék tized a legnagyobb törtrészeké.
 */
export function elIgenyTizedek(nyers: number[]): number[] {
  if (!nyers.length) return []
  const osszeg = nyers.reduce((n, m) => n + m, 0)
  const cel = Math.ceil(osszeg * 10 - 1e-6)
  const also = nyers.map((m) => Math.floor(m * 10 + 1e-9))
  let marad = cel - also.reduce((n, t) => n + t, 0)
  const sorrend = nyers
    .map((m, i) => ({ i, tort: m * 10 - Math.floor(m * 10 + 1e-9) }))
    .sort((a, b) => b.tort - a.tort || a.i - b.i)
  const ki = also.slice()
  for (const sor of sorrend) {
    if (marad <= 0) break
    ki[sor.i] += 1
    marad -= 1
  }
  return ki
}

function tizedFelirat(tized: number): string {
  return (tized / 10).toFixed(1).replace('.', ',')
}

/** Ahogy a Korpusz és a címke írja: "1-2" = 1 hossz és 2 szél méretű oldal. Két élanyagnál "1-2 + 1-0" és "ABS1 + FALC", azonos sorrendben. */
const elzaras = (
  d: LapDarab,
  igeny: { kod: string; m: number }[],
  tized: Map<string, number> | null
) => {
  const t = [[d.el1, d.el1Nev], [d.el2, d.el2Nev]].filter(([e]) => elek(e).some(Boolean))
  const nevAlap = t.map(([, n]) => (n ?? '').trim() || '?').join(' + ')
  const vanEl = t.length > 0 || igeny.length > 0
  const kodok = igeny.length ? igeny.map((sor) => sor.kod) : []
  const nev = kodok.length ? kodok.join(' + ') : nevAlap
  const elM = vanEl && igeny.length
    ? igeny.map((sor) => tizedFelirat(tized?.get(sor.kod) ?? Math.ceil(sor.m * 10 - 1e-6))).join(' + ')
    : ''
  return `<td class="ek">${t.map(([e]) => esc(e!.trim())).join(' + ') || '0-0'}</td><td class="el">${esc(vanEl ? nev : '')}</td><td class="em">${esc(elM)}</td>`
}

function ftFelirat(n: number): string {
  return `${new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 0 })
    .format(Math.round(n))
    .replace(/[\u00a0\u202f]/g, ' ')} Ft`
}

const SZOLGALTATAS_NEV: Record<Exclude<MunkalapSzolgaltatas['tipus'], 'elzaras'>, string> = {
  szabas: 'Szabás',
  duplungolas: 'Duplungolás',
  szogvagas: 'Szögvágás',
  panthelyfuras: 'Pánthelyfúrás'
}

function szolgaltatasMennyisegFelirat(s: MunkalapSzolgaltatas): string {
  if (s.egyseg === 'm²') return `${s.mennyiseg.toFixed(3).replace('.', ',')} m²`
  if (s.egyseg === 'db') return `${Math.round(s.mennyiseg)} db`
  return `${s.mennyiseg.toFixed(2).replace('.', ',')} m`
}

/** Az élzáró összesítő kiírt Kell métereinek összege. Nincs élzáró sor: nincs Élzárás szolgáltatás. */
function elzarasKellOsszegM(l: Munkalap): number | null {
  const e = l.elzarok ?? []
  if (!e.length) return null
  return e.reduce((s, q) => s + Math.ceil(q.hosszM * 10 - 1e-6), 0) / 10
}

function szolgaltatasSorok(l: Munkalap): Array<{ nev: string; mennyiseg: string }> {
  const lista = l.szolgaltatasok ?? []
  const sorok: Array<{ nev: string; mennyiseg: string }> = []
  const szabas = lista.find((s) => s.tipus === 'szabas' && Number.isFinite(s.mennyiseg))
  if (szabas) sorok.push({ nev: SZOLGALTATAS_NEV.szabas, mennyiseg: szolgaltatasMennyisegFelirat(szabas) })
  const kell = elzarasKellOsszegM(l)
  if (kell != null) sorok.push({ nev: 'Élzárás', mennyiseg: `${kell.toFixed(1).replace('.', ',')} m` })
  for (const tipus of ['duplungolas', 'szogvagas', 'panthelyfuras'] as const) {
    const svc = lista.find((s) => s.tipus === tipus && Number.isFinite(s.mennyiseg))
    if (svc) sorok.push({ nev: SZOLGALTATAS_NEV[tipus], mennyiseg: szolgaltatasMennyisegFelirat(svc) })
  }
  return sorok
}

function szolgaltatasBlokk(l: Munkalap): string {
  const sorok = szolgaltatasSorok(l)
  if (!sorok.length) return ''
  return `<h4 class="ec">Szolgáltatások</h4><table class="szolg"><tr><th>Szolgáltatás</th><th>Mennyiség</th></tr>${sorok
    .map((s) => `<tr><td>${esc(s.nev)}</td><td class="n">${esc(s.mennyiseg)}</td></tr>`)
    .join('')}</table>`
}

function fizBlokk(l: Munkalap): string {
  if (l.bruttoOsszesen == null || !Number.isFinite(l.bruttoOsszesen)) {
    throw new Error('Hiányzik az ajánlat bruttó végösszege.')
  }
  return `<div class="fiz"><div><small>Bruttó összesen</small><b>${esc(ftFelirat(l.bruttoOsszesen))}</b></div><div><small>Előleg</small><span class="vonal"></span><i>Ft</i></div></div>`
}

function atvetelBlokk(l: Munkalap): string {
  const a = l.atvetel
  if (!a) return ''
  const nev = (a.nev ?? '').trim()
  const cim = (a.cim ?? '').trim()
  const nyit = (a.nyitvatartas ?? '').trim()
  const tel = (a.telefon ?? '').trim()
  const mail = (a.email ?? '').trim()
  const web = (a.web ?? '').trim()
  const balVan = Boolean(nev || cim || nyit)
  const jobbVan = Boolean(tel || mail || web)
  if (!balVan && !jobbVan) return ''
  const kapcsolat = [mail, web].filter(Boolean).join(' · ')
  const bal = `${balVan ? '<b>Átvétel</b>' : ''}${nev ? `<p>${esc(nev)}</p>` : ''}${cim ? `<p>${esc(cim)}</p>` : ''}${nyit ? `<p>Nyitvatartás: ${esc(nyit)}</p>` : ''}`
  const jobb = `<b>Kérdése van?</b>${tel ? `<p>Tel.: ${esc(tel)}</p>` : ''}${kapcsolat ? `<p>${esc(kapcsolat)}</p>` : ''}<p>Hivatkozzon a rendelésszámra.</p>`
  return `<div class="atvetel"><div>${bal}</div><div>${jobb}</div></div>`
}

/** Kész panel: a lerakott darab, szétvágásnál a kész darabszám. */
function anyagPanelDb(a: LapAnyag): number {
  let n = 0
  for (const t of a.terv)
    for (const s of t.savok)
      for (const z of s.szeletek)
        for (const d of z.darabok) {
          const kesz = a.adat[d.id]?.keszDb
          n += kesz && kesz > 0 ? kesz : 1
        }
  return n
}

function kellTized(m: number): number {
  return Math.ceil(m * 10 - 1e-6)
}

function elzarasFeliratTized(tized: number): string {
  return `${(tized / 10).toFixed(1).replace('.', ',')} m`
}

/** Az anyag élzárása: a Kell sorok kiírt tizedeinek összege. Nincs élzáró sor: –. */
function anyagElzarasTized(l: Munkalap, nev: string): number | null {
  const sorok = (l.elzarok ?? []).filter((e) => e.anyag === nev)
  if (!sorok.length) return null
  return sorok.reduce((s, e) => s + kellTized(e.hosszM), 0)
}

/** Megjegyzés sorai a szabáslista keskeny oszlopában. */
function megjegyzesSorDb(mj: string): number {
  const n = mj.trim().length
  if (n <= 24) return 1
  return Math.min(4, Math.ceil(n / 24))
}

function listaSorMagassag(mj: string): number {
  const lines = megjegyzesSorDb(mj)
  return lines <= 1 ? SOR : lines * 3.8
}

function szogKartyaHtml(k: MunkalapSzogKartya): string {
  const elek = k.elek.length
    ? `<div class="szogel"><b>Élzárás</b>${k.elek
        .map((g) => `<p>${esc(g.label)} — ${esc(g.sides.join(', '))}</p>`)
        .join('')}</div>`
    : ''
  return `<div class="szogkartya"><div class="szogfej"><b>${esc(k.kod)}</b><span>${k.db} db</span></div>${
    k.jeloles ? `<p class="szogjel">${esc(k.jeloles)}</p>` : ''
  }<div class="szogadat"><div><small>Szabás</small><b>${esc(k.szabas)}</b></div><div><small>Alak</small><b>${esc(k.alak)}</b></div></div>${elek}<div class="szograjz">${k.svg}</div></div>`
}

function szogLapok(l: Munkalap): { cim: string; tart: string }[] {
  const kartyak = l.szogKartyak ?? []
  if (!kartyak.length) return []
  const lapok: { cim: string; tart: string }[] = []
  for (let i = 0; i < kartyak.length; i += 4) {
    const resz = kartyak.slice(i, i + 4)
    lapok.push({
      cim: 'Szögvágott panelek',
      tart: `<h4 class="ec">Szögvágott panelek</h4><div class="szogracs">${resz.map(szogKartyaHtml).join('')}</div>`
    })
  }
  return lapok
}

/** Élzáró összesítő. A vevő példányon Jel és Kikészítve nélkül: azok a műhelynek szólnak. */
function elzaroTabla(l: Munkalap, vevo = false): string {
  const e = l.elzarok ?? []
  if (!e.length) return ''
  const fej = vevo ? '<th>Anyag</th><th>Élzáró</th><th>Kell</th>' : '<th>Anyag</th><th>Jel</th><th>Élzáró</th><th>Kell</th><th>Kikészítve</th>'
  return `<h4 class="ec">Élzáró összesítő</h4><table class="elz${vevo ? ' ev' : ''}"><tr>${fej}</tr>${e
    .map((q, i) => `<tr${i && e[i - 1].anyag !== q.anyag ? ' class="uj"' : ''}><td>${i && e[i - 1].anyag === q.anyag ? '' : esc(q.anyag)}</td>${vevo ? '' : `<td class="j">${esc(q.jel)}</td>`}<td>${esc(q.elzaro)}</td><td class="n">${(Math.ceil(q.hosszM * 10 - 1e-6) / 10).toFixed(1).replace('.', ',')} m</td>${vevo ? '' : '<td class="p"><u></u></td>'}</tr>`)
    .join('')}</table>`
}

export function munkalapHtml(l: Munkalap): string {
  if (!l.anyagok.length || l.anyagok.some((a) => !a.terv.length)) throw new Error('Üres munkalap: minden anyaghoz kell szabásterv')
  const elz = elzaroTabla(l)
  // Sok anyagnál az élzáró összesítő külön lapra kerül, a két összesítő példány után.
  const szolgDb = szolgaltatasSorok(l).length
  const szolgMm = szolgDb ? 12.5 + szolgDb * 7 : 0
  const kulon = elz !== '' && (l.anyagok.length - 6) * 10.5 + l.elzarok!.length * 7 + szolgMm > 64
  const lapok: { cim: string; tart: string }[] = kulon ? [{ cim: 'Élzáró összesítő', tart: elz }] : []
  lapok.push(...szogLapok(l))
  const elsoLap: number[] = []
  const FEJ = `<tr><th>Tétel</th><th>Hossz</th><th>Szél</th><th>Db</th><th>Élzárás</th><th>Élanyag</th><th>Él (m)</th><th>Megjegyzés</th><th>Táblán</th><th>✓</th></tr>`
  l.anyagok.forEach((a, ai) => {
    const tt = tetelek(a)
    const szamok = new Map(tt.flatMap((q) => q.idk.map((id) => [id, q] as const)))
    const cim = `${ai + 1}. ${a.nev}`
    elsoLap.push(lapok.length + 3)
    let hely = 0
    let puffer: string[] = []
    const zar = () => {
      if (puffer.length) lapok.push({ cim, tart: puffer.join('') })
      ;[puffer, hely] = [[], 0]
    }
    const b = a.beallitas
    const anyagFej = anyagFejHtml(a)
    const igenyek = tt.map((q) => tetelElIgeny(a, q))
    const kodok = [...new Set(igenyek.flatMap((sor) => sor.map((s) => s.kod)))]
    const tizedSor = tt.map(() => new Map<string, number>())
    for (const kod of kodok) {
      const idx: number[] = []
      const nyers: number[] = []
      igenyek.forEach((sor, i) => {
        const hit = sor.find((s) => s.kod === kod)
        if (!hit) return
        idx.push(i)
        nyers.push(hit.m)
      })
      const tized = elIgenyTizedek(nyers)
      idx.forEach((sorI, j) => tizedSor[sorI]!.set(kod, tized[j]!))
    }
    const sorok = tt.map((q, i) => {
      const mjRaw = q.megjegyzes && q.megjegyzes !== '-' ? q.megjegyzes : ''
      const mj = sanitizeMunkalapMegjegyzes(mjRaw)
      const sorDb = megjegyzesSorDb(mj)
      return {
        mag: listaSorMagassag(mj),
        html: `<tr${sorDb > 1 ? ` class="m${sorDb}"` : ''}><td class="t">${q.szam}${mj ? '*' : ''}</td><td class="me"><b>${sz(q.hossz)}</b></td><td class="me"><b>${sz(q.szel)}</b></td><td class="db">${q.db}</td>${elzaras(q, igenyek[i]!, tizedSor[i]!)}<td class="mj">${esc(mj)}</td><td class="tb">${tol(q.tablak)}</td><td class="x"><u></u></td></tr>`
      }
    })
    for (let i = 0; i < sorok.length; ) {
      const fej = i === 0 ? 21 : 0
      const keret = LAP_M - fej - 8
      const elsoSzelet = i === 0
      const r: string[] = []
      let magas = 0
      while (i < sorok.length && (r.length === 0 || magas + sorok[i]!.mag <= keret)) {
        magas += sorok[i]!.mag
        r.push(sorok[i]!.html)
        i++
      }
      puffer.push(`${elsoSzelet ? anyagFej : ''}<table class="lista">${FEJ}${r.join('')}</table>`)
      hely = fej + 8 + magas + 4
      if (i < sorok.length) zar()
    }
    const vagasFeliratok = tablaVagasHosszFeliratok(a.terv, a.beallitas)
    a.terv.forEach((t, ti) => {
      let M = t.allo ? ALLO : FEKVO
      const mag = t.allo ? b.hossz : b.szel
      // Ha egy kicsit kisebb rajzzal még ráfér a megkezdett lapra, ne kezdjen újat.
      const szukseges = mag / (LAP_M - hely - 11)
      if (hely > 0 && szukseges > M && szukseges <= ALLO_MIN) M = szukseges
      const m = mag / M + 11
      if (hely + m > LAP_M + 0.01) zar()
      puffer.push(terkep(a, ti, szamok, M, vagasFeliratok[ti]!, `h${ai}-${ti}`))
      hely += m
    })
    zar()
  })
  const N = lapok.length + 2
  const ossz = l.anyagok.reduce((n, a) => n + a.terv.length, 0)
  const vagasokM = l.anyagok.map((a) => anyagVagasHosszM(a.terv, a.beallitas))
  const kiadasFej =
    `${l.kiadas}. kiadás` + (l.ervenytelen ? ' · ÉRVÉNYTELEN' : '')
  const elerhet = munkalapElerhetosegSor(l.vevoTelefon, l.vevoEmail)
  const fejlecAlap = `<div class="cimke${elerhet ? ' van-elerhet' : ''}"><div><small>Megrendelő</small><h1>${esc(l.vevo)}</h1>${l.munka && l.munka.trim().toLowerCase() !== l.vevo.trim().toLowerCase() ? `<p>${esc(l.munka)}</p>` : ''}${elerhet ? `<p class="elerhet">${esc(elerhet)}</p>` : ''}</div><div class="kod">${vonalkod(l.vonalkod, 17)}<b>${esc(l.vonalkod)}</b></div></div>`
  const fejlecVege = `${l.kiadas > 1 && !l.ervenytelen ? `<p class="figy">${l.kiadas}. KIADÁS. A korábbi munkalap érvénytelen, dobd el.</p>` : ''}${l.megjegyzes ? `<p class="figy">${esc(l.megjegyzes)}</p>` : ''}`
  const fejlecVevo = `${fejlecAlap}
<div class="mezok vevo"><div><small>Rendelés</small><b>${esc(l.rendeles)}</b></div><div><small>Gyártás napja</small><b>${esc(l.gyartas)}</b></div></div>
${fejlecVege}`
  const fejlec = `${fejlecAlap}
<div class="mezok"><div><small>Rendelés</small><b>${esc(l.rendeles)}</b></div><div><small>Gyártás napja</small><b>${esc(l.gyartas)}</b></div><div><small>Gép</small><b>${esc(l.gep)}</b></div><div><small>Összes tábla</small><b>${ossz}</b></div></div>
${fejlecVege}`
  const ajanlatM2 = (a: LapAnyag) => {
    if (a.boardsCharged == null || a.chargedSqm == null || a.wasteMulti == null) {
      throw new Error(`Hiányzik az ajánlat mennyisége: ${a.nev}`)
    }
    const waste = a.wasteMulti > 0 ? a.wasteMulti : 1
    return a.chargedSqm / waste
  }
  const m2sz = (n: number) => n.toFixed(2).replace('.', ',')
  const m2k = l.anyagok.map((a) => ajanlatM2(a))
  const m2Ossz = m2sz(m2k.reduce((s, n) => s + Number(n.toFixed(2)), 0))
  const vevoTablaDb = l.anyagok.map((a) => a.boardsCharged ?? 0)
  const vevoTablaOssz = vevoTablaDb.reduce((n, db) => n + db, 0)
  const anyagSorEleje = (a: LapAnyag, i: number, tablaDb: number) =>
    `<tr><td>${i + 1}.</td><td class="an">${esc(a.nev)}${a.beallitas.forgathato ? '' : '<small>szálirányos</small>'}</td><td>${sz(a.beallitas.hossz)} × ${sz(a.beallitas.szel)} × ${sz(a.vastagsag)} mm</td><td class="nagy">${tablaDb}</td><td class="m2">${m2sz(m2k[i]!)}</td><td class="vh">${vagasHosszFelirat(vagasokM[i])}</td>`
  const panelek = l.anyagok.map((a) => anyagPanelDb(a))
  const elTized = l.anyagok.map((a) => anyagElzarasTized(l, a.nev))
  const panelOssz = panelek.reduce((n, db) => n + db, 0)
  const elOssz = elTized.reduce<number | null>((s, t) => (t == null ? s : (s ?? 0) + t), null)
  const osszVevo = l.anyagok.length > 1
    ? `<tr class="sum"><td colspan="3">Összesen</td><td class="nagy">${vevoTablaOssz}</td><td class="m2">${m2Ossz}</td><td class="vh">${vagasHosszFelirat(vagasHosszOsszegM(vagasokM))}</td><td class="nagy">${panelOssz}</td><td class="el">${elOssz == null ? '–' : elzarasFeliratTized(elOssz)}</td></tr>`
    : ''
  const osszMuhely = l.anyagok.length > 1
    ? `<tr class="sum"><td colspan="3">Összesen</td><td class="nagy">${vevoTablaOssz}</td><td class="m2">${m2Ossz}</td><td class="vh">${vagasHosszFelirat(vagasHosszOsszegM(vagasokM))}</td><td></td><td></td><td></td><td></td></tr>`
    : ''
  const tablaVevo = `<table class="ossz vevo${l.anyagok.length > 12 ? ' s' : ''}"><tr><th></th><th>Anyag</th><th>Tábla mérete</th><th>Tábla</th><th>m²</th><th>Vágáshossz</th><th>Panel</th><th>Élzárás</th></tr>${l.anyagok
    .map((a, i) => `${anyagSorEleje(a, i, vevoTablaDb[i]!)}<td class="nagy">${panelek[i]}</td><td class="el">${elTized[i] == null ? '–' : elzarasFeliratTized(elTized[i]!)}</td></tr>`)
    .join('')}${osszVevo}</table>`
  const tablaMuhely = `<table class="ossz${l.anyagok.length > 12 ? ' s' : ''}"><tr><th></th><th>Anyag</th><th>Tábla mérete</th><th>Tábla</th><th>m²</th><th>Vágáshossz</th><th>Lap</th><th>Kikészítve</th><th>Szabás</th><th>Élzárás</th></tr>${l.anyagok
    .map((a, i) => {
      const van = Object.values(a.adat).some((d) => [...elek(d.el1), ...elek(d.el2)].some(Boolean))
      return `${anyagSorEleje(a, i, vevoTablaDb[i]!)}<td>${elsoLap[i]}.</td><td><u></u></td><td><u></u></td><td>${van ? '<u></u>' : '–'}</td></tr>`
    })
    .join('')}${osszMuhely}</table>`
  const elso = `${fejlec}${tablaMuhely}${kulon ? '' : elz}`
  const vevoLap = `${fejlecVevo}${tablaVevo}${kulon ? '' : elzaroTabla(l, true)}${szolgaltatasBlokk(l)}${fizBlokk(l)}${atvetelBlokk(l)}`
  const muhelyZar = `<div class="jel"><h4>Jelmagyarázat</h4><dl><dt><b>1-2</b></dt><dd>élzárás: 1 hossz és 2 szél oldal</dd><dt><b>12*</b></dt><dd>utómunka, lásd a lista megjegyzését</dd><dt><b>szétv 2db 85</b></dt><dd>a végén 2 darab 85-ösre vágni</dd><dt><b>visszav 85</b></dt><dd>a végén 85-re visszavágni</dd></dl>
<p>A térképen a szám a szabáslista tétele, a csíkozott rész hulladék, a szaggatott keret eltehető maradék.</p></div>
<div class="alair"><div>Szabta</div><div>Élzárta</div><div>Ellenőrizte</div></div>`
  const logo = l.cegLogo
    ? `<img src="${esc(l.cegLogo)}" alt="${esc(l.cegNev ?? '')}">`
    : `<b>${esc(l.cegNev ?? '')}</b>`
  const osszesitoFej = (i: number, peldany: string, vevo: boolean) =>
    `<header class="elso">${logo}<div class="fejjobb"><strong>MUNKALAP</strong><span class="peldany${vevo ? ' vevo' : ''}">${peldany}</span><span class="kiad">${esc(kiadasFej)}, ${esc(l.nyomtatva)}${vevo ? '' : `<b>${i} / ${N}. lap</b>`}</span></div></header>`
  const lap = (i: number, cim: string, tart: string, fej?: string) =>
    `<article>${
      fej ??
      `<header><b>${esc(l.vevo)}</b><span>${esc(l.rendeles)}</span><span>${esc(cim)}</span><span>${esc(l.gep)}</span><span>${esc(kiadasFej)}</span><b class="lsz">${i} / ${N}. lap</b></header>`
    }<main>${tart}</main><footer><span>Ez a munkalap a Turinova Vállalatirányítási Rendszerrel készült.</span>${l.turinovaLogo ? `<img src="${esc(l.turinovaLogo)}" alt="Turinova">` : ''}</footer></article>`
  const title = l.fajlnev?.trim() || `${l.rendeles} munkalap`
  return `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${lap(1, 'Munkalap', vevoLap, osszesitoFej(1, 'VEVŐ PÉLDÁNY', true))}${lap(2, 'Munkalap', elso + muhelyZar, osszesitoFej(2, 'MŰHELY PÉLDÁNY', false))}${lapok.map((q, i) => lap(i + 3, q.cim, q.tart)).join('')}</body></html>`
}

const CSS = `@page{size:A4 portrait;margin:0}*{box-sizing:border-box;margin:0;padding:0}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:3.4mm/1.25 Arial,"Liberation Sans",Helvetica,sans-serif;color:#000;background:#fff}
article{width:210mm;height:297mm;padding:8mm 10mm 7mm 12mm;display:flex;flex-direction:column;break-after:page;overflow:hidden}article:last-child{break-after:auto}
header{display:flex;gap:6mm;align-items:baseline;height:7mm;border-bottom:.5mm solid #000;font-size:3.4mm;white-space:nowrap}header b{font-size:4.2mm}header span:nth-of-type(2){flex:1;overflow:hidden;text-overflow:ellipsis}
main{flex:1;padding-top:3mm;min-height:0}footer{display:flex;align-items:center;justify-content:space-between;border-top:.35mm solid #000;font-size:2.7mm;height:8mm;padding-top:1mm}footer img{height:5.2mm;width:auto;display:block}header .lsz{font-size:3.8mm}header.elso{height:19mm;align-items:center;justify-content:space-between;padding-bottom:2mm}header.elso img{height:11mm;width:auto}.fejjobb{display:flex;flex-direction:column;align-items:flex-end;text-align:right}.fejjobb strong{display:block;font-size:6mm;line-height:6.6mm;letter-spacing:.6mm;font-weight:700}.fejjobb .peldany{display:inline-block;margin:.8mm 0 .6mm;padding:.4mm 2mm;border:.5mm solid #000;background:#fff;color:#000;font-size:3.4mm;line-height:1.25;font-weight:700;letter-spacing:.3mm;white-space:nowrap}.fejjobb .peldany.vevo{background:#000;color:#fff}.fejjobb .kiad{font-size:3.2mm;line-height:4mm;white-space:nowrap}.fejjobb .kiad b{font-size:3.2mm;margin-left:4mm;font-weight:700}
small{font-weight:400;font-size:3mm}u{display:inline-block;width:4mm;height:4mm;border:.35mm solid #000;vertical-align:middle}
h2{font-size:6.4mm;line-height:8mm}.adat{display:flex;align-items:center;height:10mm;white-space:nowrap;font-size:3.7mm;gap:0}.adat .tablak{font-size:5.4mm;font-weight:700;line-height:1.05;border:.4mm solid #000;padding:.35mm 2.2mm}.adat .sep{border-left:.25mm solid #000;margin-left:3mm;padding-left:3mm;line-height:1.15}.adat .meret{font-size:3.7mm;font-weight:400}.adat .norm{font-size:3.7mm;font-weight:400}.adat .neg{font-size:3.5mm;font-weight:700;background:#000;color:#fff;padding:.45mm 1.8mm}
table{width:100%;border-collapse:collapse}td,th{border:.2mm solid #000;padding:0 1.5mm;text-align:left}th{font-size:3mm;font-weight:700;border-bottom-width:.5mm}
.lista{margin-bottom:3mm}.lista th{height:8mm}.lista td{height:5.6mm;line-height:5mm;vertical-align:middle}.lista th:nth-child(2),.lista th:nth-child(3){text-align:right}.lista th:nth-child(4),.lista th:nth-child(5){text-align:center}.lista .t{font-weight:700;font-size:4mm;width:13mm;text-align:center}.lista .me{width:17mm;text-align:right;font-size:4.2mm}.lista .db{width:12mm;text-align:center;font-weight:700;font-size:4.4mm}.lista .ek{width:20mm;text-align:center;font-weight:700;font-size:4.2mm;white-space:nowrap}.lista .el{width:22mm;font-size:3.6mm;white-space:nowrap}.lista .em{width:24mm;text-align:right;font-weight:400;font-size:3.6mm;white-space:nowrap}.lista th:nth-child(7){text-align:right;white-space:nowrap}.lista .tb{width:20mm}.lista .x{width:8mm;text-align:center}.lista .mj{font-weight:700;white-space:normal;line-height:1.15}.lista tr.m2 td{height:7.6mm}.lista tr.m3 td{height:11.4mm}.lista tr.m4 td{height:15.2mm}.lista .x u{width:3.2mm;height:3.2mm}
.szogracs{display:grid;grid-template-columns:1fr 1fr;gap:4mm;margin-top:1mm}.szogkartya{border:.4mm solid #000;padding:2.5mm 3mm;break-inside:avoid}.szogfej{display:flex;justify-content:space-between;align-items:baseline;gap:3mm;font-size:3.8mm;font-weight:700}.szogjel{font-size:3.2mm;margin:.4mm 0 1.2mm}.szogadat{display:grid;grid-template-columns:1fr 1fr;border-top:.2mm solid #000;border-bottom:.2mm solid #000;margin:1.2mm 0;padding:1.2mm 0}.szogadat div+div{border-left:.2mm solid #000;padding-left:2.5mm}.szogadat small{display:block}.szogadat b{font-size:3.6mm}.szogel{margin-bottom:1.5mm;font-size:3.3mm}.szogel b{display:block;font-size:3mm}.szogel p{line-height:1.25}.szograjz{text-align:center}.szograjz svg{width:78mm;height:auto;max-height:68mm}

.terkep{break-inside:avoid;margin-bottom:2mm}h3{display:flex;gap:5mm;align-items:center;height:8mm;font-size:3.8mm;font-weight:400;white-space:nowrap}h3 b{font-size:5.6mm;margin-right:-3.6mm}h3 small{margin-left:-3.6mm;font-size:3.8mm}h3 em{font-style:normal;font-weight:700;border:.4mm solid #000;padding:.6mm 1.8mm}h3 .vg{font-weight:400;border:.4mm solid #000;padding:.6mm 1.8mm}h3 .vg b{font-size:3.8mm;font-weight:700;margin:0}h3 i{font-style:normal;margin-left:auto}.rajz{display:block}.rajz text{font-family:Arial,"Liberation Sans",sans-serif;white-space:pre}
.cimke{display:flex;justify-content:space-between;align-items:flex-start;padding:2mm 0 4mm}.cimke.van-elerhet{padding-bottom:1mm}.cimke h1{font-size:10mm;line-height:11mm}.cimke p{font-size:5mm}.cimke .elerhet{font-size:3.4mm;font-weight:400;line-height:3.6mm;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:130mm}.kod{text-align:center}.kod b{display:block;font-size:4mm;letter-spacing:.4mm}.vk{display:block}
.mezok{display:grid;grid-template-columns:1fr 1fr 1fr .7fr;border:.4mm solid #000}.mezok.vevo{grid-template-columns:1fr 1fr}.mezok div{padding:1.6mm 2.5mm;border-left:.2mm solid #000}.mezok div:first-child{border-left:0}.mezok small{display:block}.mezok b{font-size:5.2mm}
.figy{border:.7mm solid #000;font-weight:700;font-size:4.4mm;padding:2mm 3mm;margin-top:3mm}
.ossz{margin-top:5mm}.ossz td:nth-child(3){white-space:nowrap}.ossz td{height:10.5mm}.ossz th{height:7mm}.ossz td:nth-child(n+4),.ossz th:nth-child(n+4){text-align:center}.ossz th:nth-child(6),.ossz td.vh{width:26mm;white-space:nowrap}.ossz td.vh{text-align:right;font-weight:700;font-size:4.6mm}.ossz:not(.vevo) td,.ossz:not(.vevo) th{padding-left:1mm;padding-right:1mm}.ossz th:nth-child(5),.ossz td.m2{width:16mm;white-space:nowrap}.ossz td.m2{text-align:right;font-weight:700;font-size:4.6mm}.ossz tr.sum td.m2{font-size:4.6mm;line-height:6mm}.ossz.vevo th:last-child,.ossz.vevo td.el{width:26mm;white-space:nowrap}.ossz.vevo td.el{text-align:right;font-weight:700;font-size:4.6mm}.ossz .an{font-weight:700;font-size:3.9mm;white-space:nowrap}.ossz .an small{display:block;white-space:nowrap}.ossz .nagy{font-size:7mm;font-weight:700}.ossz u{width:5mm;height:5mm}.ossz tr.sum{height:7mm}.ossz tr.sum td{height:7mm;max-height:7mm;padding-top:0;padding-bottom:0;line-height:6mm;font-weight:700;border-top:.55mm solid #000;vertical-align:middle}.ossz tr.sum td:first-child{text-align:left}.ossz tr.sum .nagy{font-size:4.6mm;line-height:6mm}
.ossz.s td{height:6.5mm}.ossz.s tr.sum td{height:7mm}.ossz.s .nagy{font-size:5mm}.ossz.s td.m2{font-size:5mm}.ossz.s tr.sum .nagy,.ossz.s tr.sum td.m2{font-size:4.6mm}.ossz.s small{display:inline;margin-left:2mm}.ec{font-size:4.2mm;margin:5mm 0 1.5mm}.elz td{height:7mm;font-size:3.8mm;border-top-color:#999;border-bottom-color:#999}.elz th{height:6mm}.elz tr:nth-child(2) td,.elz .uj td{border-top:.35mm solid #000}.elz tr:last-child td{border-bottom:.2mm solid #000}.elz td:first-child{font-weight:700}.elz .j{font-weight:700;width:24mm}.elz .n{text-align:right;font-weight:700;font-size:4.6mm;width:26mm}.elz .p,.elz th:last-child{text-align:center;width:22mm}.elz th:nth-child(4){text-align:right}.elz.ev th:last-child{text-align:right;width:26mm}
.jel{margin-top:6mm}.jel h4{font-size:3.8mm;margin-bottom:2mm}.jel dl{display:grid;grid-template-columns:26mm 1fr 26mm 1fr;gap:2mm 3mm;align-items:center}.jel p{margin-top:3mm}
.alair{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;margin-top:13mm}.alair div{border-top:.25mm solid #000;padding-top:1mm;text-align:center}
.szolg{width:100%;border-collapse:collapse;break-inside:avoid}.szolg th{height:6mm;font-size:3mm;font-weight:700;text-align:left;padding:0 1.5mm;border:.2mm solid #000;border-bottom-width:.5mm}.szolg th:last-child{text-align:right}.szolg td{height:7mm;font-size:3.8mm;padding:0 1.5mm;border:.2mm solid #000;border-top-color:#999;border-bottom-color:#999}.szolg tr:nth-child(2) td{border-top:.35mm solid #000}.szolg tr:last-child td{border-bottom:.2mm solid #000}.szolg .n{text-align:right;font-weight:700;font-size:4.6mm;width:32mm;white-space:nowrap}h4.ec + .szolg{break-before:avoid}
.fiz{display:grid;grid-template-columns:1fr 1fr;border:.4mm solid #000;margin-top:5mm;break-inside:avoid}.fiz>div{padding:2.5mm 3mm;display:flex;flex-direction:column;justify-content:space-between;min-height:16mm}.fiz>div+div{border-left:.2mm solid #000;position:relative}.fiz small{font-size:3mm}.fiz b{font-size:6.4mm;font-weight:700;white-space:nowrap}.fiz .vonal{display:block;border-bottom:.25mm solid #000;height:7mm;margin-right:8mm}.fiz i{position:absolute;right:3mm;bottom:2.5mm;font-style:normal;font-size:4mm;font-weight:700}
.atvetel{display:grid;grid-template-columns:1fr 1fr;border:.4mm solid #000;margin-top:5mm}.atvetel>div{padding:2.2mm 3mm}.atvetel>div+div{border-left:.2mm solid #000}.atvetel b{display:block;font-size:3.6mm;line-height:4.4mm;margin-bottom:.6mm}.atvetel p{font-size:3.4mm;line-height:4.2mm}
@media screen{body{background:#ddd}article{background:#fff;margin:6mm auto}}`
