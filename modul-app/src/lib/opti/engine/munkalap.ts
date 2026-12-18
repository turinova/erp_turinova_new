/**
 * Nyomtatott munkalap a műhelynek: A4 álló, fekete-fehér. Egy kész HTML-oldalt ad, ezt kell kinyomtatni.
 * Összesítő lap, utána anyagonként új lapon: szabáslista, majd a szabástérképek.
 * Nincs függősége. Minden kimenő méret mm.
 */
import { elhelyez, eltehetoE, hatsoSzelE, tablaBeallitas, type Beallitas, type Elhelyezett, type Tabla } from './szabasterkep'

export type LapDarab = { hossz: number; szel: number; megjegyzes?: string; el1?: string; el1Nev?: string; el2?: string; el2Nev?: string }
export type LapAnyag = {
  nev: string
  vastagsag: number
  terv: Tabla[]
  beallitas: Beallitas
  adat: Record<string, LapDarab>
  /** A motor `szelezesselSporolt` értéke. */
  szelezesselSporolt?: number
}
export type Munkalap = {
  vevo: string
  munka?: string // pl. a projekt neve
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
  anyagok: LapAnyag[]
}

const LAP_M = 264 // a fejléc és a lábléc közötti hely
const SOR = 5.6
const FEKVO = 17.2 // a fekvő tábla méretaránya, 1 : ennyi. Kettő fér egy lapra.
const ALLO = 12.8
const ALLO_MIN = 18 // ennél kisebb rajz már nem jól olvasható
const sz = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
/** Szabástérkép / maradék: mindig egész mm (floor). */
const szEgesz = (n: number) => String(Math.floor(n + 1e-9))
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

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

type Tetel = LapDarab & { szam: number; db: number; tablak: Set<number>; idk: string[] }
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

function terkep(a: LapAnyag, ti: number, szamok: Map<string, Tetel>, M: number): string {
  const t = a.terv[ti]
  const b = tablaBeallitas(t, a.beallitas)
  const r = elhelyez(t, a.beallitas)
  const [BAL, W, H] = [13, b.hossz / M, b.szel / M]
  const ki: string[] = []
  const Y = (y: number, mag: number) => (b.szel - y - mag) / M
  const szoveg = (x: number, y: number, s: string, m: number, o = '') => `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${m.toFixed(2)}" ${o}>${esc(s)}</text>`
  ki.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="url(#h)"/>`)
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
  return `<section class="terkep"><h3><b>${ti + 1}.</b> tábla <small>/ ${a.terv.length}</small><em>${t.allo ? 'ÁLLÓ TÁBLA' : 'FEKVŐ TÁBLA'}</em><span>${szEgesz(b.hossz)} × ${szEgesz(b.szel)} mm</span><span>${db} db</span>${a.beallitas.forgathato ? '' : `<span>szál ${t.allo ? '↕' : '↔'}</span>`}<i>kész <u></u></i></h3>
<svg class="rajz" viewBox="${-BAL} -0.5 ${W + BAL + 1} ${H + 1}" style="width:${(W + BAL + 1).toFixed(2)}mm;height:${(H + 1).toFixed(2)}mm"><defs><pattern id="h" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V2.4" stroke="#000" stroke-width=".12"/></pattern></defs>${ki.join('')}</svg></section>`
}

function darab(d: Elhelyezett, M: number, y: number, p: LapDarab, q: Tetel): string {
  const [x, w, h] = [d.x / M, d.szel / M, d.mag / M]
  const ki = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#000" stroke-width=".3"/>`]
  const csillag = p.megjegyzes && p.megjegyzes !== '-' ? '*' : ''
  const [a, b] = [szEgesz(d.szel), szEgesz(d.mag)]
  const t = (tx: number, ty: number, s: string, m: number, fordul = false, vastag = false) =>
    ki.push(`<text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" font-size="${m.toFixed(2)}" text-anchor="middle" dominant-baseline="central"${vastag ? ' font-weight="700"' : ''}${fordul ? ` transform="rotate(-90 ${tx.toFixed(2)} ${ty.toFixed(2)})"` : ''}>${s}</text>`)
  if (w >= 15 && h >= 13) {
    const m = Math.min(5.4, h * 0.3)
    t(x + w / 2 + 1, y + h / 2 - 0.8, `${q.szam}${csillag}`, m, false, true)
    t(x + w / 2, y + h - 3.2, a, 2.9)
    t(x + 3.2, y + h / 2, b, 2.9, true)
  } else {
    const all = h > w
    const [hosszu, rovid] = all ? [h, w] : [w, h]
    const s = `<tspan font-weight="700">${q.szam}${csillag}</tspan>  ${all ? `${b}×${a}` : `${a}×${b}`}`
    const m = Math.min(2.9, (rovid - 0.4) * 0.8, hosszu / ((`${q.szam}${csillag}`.length + a.length + b.length + 3) * 0.56))
    if (m >= 1.75) t(x + w / 2, y + h / 2, s, m, all)
    else t(x + w / 2, y + h / 2, `${q.szam}${csillag}`, Math.min(2.6, rovid * 0.75, hosszu * 0.5), all, true)
  }
  return ki.join('')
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

/** Ahogy a Korpusz és a címke írja: "1-2" = 1 hossz és 2 szél méretű oldal. Két élanyagnál "1-2 + 1-0" és "ABS1 + FALC", azonos sorrendben. */
const elzaras = (d: LapDarab) => {
  const t = [[d.el1, d.el1Nev], [d.el2, d.el2Nev]].filter(([e]) => elek(e).some(Boolean))
  const nev = t.map(([, n]) => (n ?? '').trim() || '?').join(' + ')
  return `<td class="ek">${t.map(([e]) => esc(e!.trim())).join(' + ') || '0-0'}</td><td class="el">${esc(nev)}</td>`
}

function elzaroTabla(l: Munkalap): string {
  const e = l.elzarok ?? []
  if (!e.length) return ''
  return `<h4 class="ec">Élzáró összesítő</h4><table class="elz"><tr><th>Anyag</th><th>Jel</th><th>Élzáró</th><th>Kell</th><th>Kikészítve</th></tr>${e
    .map((q, i) => `<tr${i && e[i - 1].anyag !== q.anyag ? ' class="uj"' : ''}><td>${i && e[i - 1].anyag === q.anyag ? '' : esc(q.anyag)}</td><td class="j">${esc(q.jel)}</td><td>${esc(q.elzaro)}</td><td class="n">${(Math.ceil(q.hosszM * 10 - 1e-6) / 10).toFixed(1).replace('.', ',')} m</td><td class="p"><u></u></td></tr>`)
    .join('')}</table>`
}

export function munkalapHtml(l: Munkalap): string {
  if (!l.anyagok.length || l.anyagok.some((a) => !a.terv.length)) throw new Error('Üres munkalap: minden anyaghoz kell szabásterv')
  const elz = elzaroTabla(l)
  // Sok anyagnál az élzáró összesítő külön, második lapra kerül.
  const kulon = elz !== '' && (l.anyagok.length - 6) * 10.5 + l.elzarok!.length * 7 > 64
  const lapok: { cim: string; tart: string }[] = kulon ? [{ cim: 'Élzáró összesítő', tart: elz }] : []
  const elsoLap: number[] = []
  const FEJ = `<tr><th>Tétel</th><th>Hossz</th><th>Szél</th><th>Db</th><th>Élzárás</th><th>Élanyag</th><th>Megjegyzés</th><th>Táblán</th><th>✓</th></tr>`
  l.anyagok.forEach((a, ai) => {
    const tt = tetelek(a)
    const szamok = new Map(tt.flatMap((q) => q.idk.map((id) => [id, q] as const)))
    const cim = `${ai + 1}. ${a.nev}`
    elsoLap.push(lapok.length + 2)
    let hely = 0
    let puffer: string[] = []
    const zar = () => {
      if (puffer.length) lapok.push({ cim, tart: puffer.join('') })
      ;[puffer, hely] = [[], 0]
    }
    const b = a.beallitas
    const anyagFej = anyagFejHtml(a)
    const sorok = tt.map((q) => {
      const mjRaw = q.megjegyzes && q.megjegyzes !== '-' ? q.megjegyzes : ''
      const mj = sanitizeMunkalapMegjegyzes(mjRaw)
      return `<tr><td class="t">${q.szam}${mj ? '*' : ''}</td><td class="me"><b>${sz(q.hossz)}</b></td><td class="me"><b>${sz(q.szel)}</b></td><td class="db">${q.db}</td>${elzaras(q)}<td class="mj">${esc(mj)}</td><td class="tb">${tol(q.tablak)}</td><td class="x"><u></u></td></tr>`
    })
    for (let i = 0; i < sorok.length; ) {
      const fej = i === 0 ? 21 : 0
      const n = Math.floor((LAP_M - fej - 8) / SOR)
      const r = sorok.slice(i, i + n)
      puffer.push(`${i === 0 ? anyagFej : ''}<table class="lista">${FEJ}${r.join('')}</table>`)
      hely = fej + 8 + r.length * SOR + 4
      i += n
      if (i < sorok.length) zar()
    }
    a.terv.forEach((t, ti) => {
      let M = t.allo ? ALLO : FEKVO
      const mag = t.allo ? b.hossz : b.szel
      // Ha egy kicsit kisebb rajzzal még ráfér a megkezdett lapra, ne kezdjen újat.
      const szukseges = mag / (LAP_M - hely - 11)
      if (hely > 0 && szukseges > M && szukseges <= ALLO_MIN) M = szukseges
      const m = mag / M + 11
      if (hely + m > LAP_M + 0.01) zar()
      puffer.push(terkep(a, ti, szamok, M))
      hely += m
    })
    zar()
  })
  const N = lapok.length + 1
  const ossz = l.anyagok.reduce((n, a) => n + a.terv.length, 0)
  const kiadasFej =
    `${l.kiadas}. kiadás` + (l.ervenytelen ? ' · ÉRVÉNYTELEN' : '')
  const elso = `<div class="cimke"><div><small>Megrendelő</small><h1>${esc(l.vevo)}</h1>${l.munka && l.munka.trim().toLowerCase() !== l.vevo.trim().toLowerCase() ? `<p>${esc(l.munka)}</p>` : ''}</div><div class="kod">${vonalkod(l.vonalkod, 17)}<b>${esc(l.vonalkod)}</b></div></div>
<div class="mezok"><div><small>Rendelés</small><b>${esc(l.rendeles)}</b></div><div><small>Gyártás napja</small><b>${esc(l.gyartas)}</b></div><div><small>Gép</small><b>${esc(l.gep)}</b></div><div><small>Összes tábla</small><b>${ossz}</b></div></div>
${l.kiadas > 1 && !l.ervenytelen ? `<p class="figy">${l.kiadas}. KIADÁS. A korábbi munkalap érvénytelen, dobd el.</p>` : ''}${l.megjegyzes ? `<p class="figy">${esc(l.megjegyzes)}</p>` : ''}
<table class="ossz${l.anyagok.length > 12 ? ' s' : ''}"><tr><th></th><th>Anyag</th><th>Tábla mérete</th><th>Tábla</th><th>Darab</th><th>Lap</th><th>Kikészítve</th><th>Szabás</th><th>Élzárás</th></tr>${l.anyagok
    .map((a, i) => {
      const db = a.terv.reduce((n, t) => n + t.savok.reduce((k, s) => k + s.szeletek.reduce((j, z) => j + z.darabok.length, 0), 0), 0)
      const van = Object.values(a.adat).some((d) => [...elek(d.el1), ...elek(d.el2)].some(Boolean))
      return `<tr><td>${i + 1}.</td><td class="an">${esc(a.nev)}${a.beallitas.forgathato ? '' : '<small>szálirányos</small>'}</td><td>${sz(a.beallitas.hossz)} × ${sz(a.beallitas.szel)} × ${sz(a.vastagsag)}</td><td class="nagy">${a.terv.length}</td><td>${db}</td><td>${elsoLap[i]}.</td><td><u></u></td><td><u></u></td><td>${van ? '<u></u>' : '–'}</td></tr>`
    })
    .join('')}</table>${kulon ? '' : elz}
<div class="jel"><h4>Jelmagyarázat</h4><dl><dt><b>1-2</b></dt><dd>élzárás: 1 hossz és 2 szél oldal</dd><dt><b>12*</b></dt><dd>utómunka, lásd a lista megjegyzését</dd><dt><b>szétv 2db 85</b></dt><dd>a végén 2 darab 85-ösre vágni</dd><dt><b>visszav 85</b></dt><dd>a végén 85-re visszavágni</dd></dl>
<p>A térképen a szám a szabáslista tétele, a csíkozott rész hulladék, a szaggatott keret eltehető maradék.</p></div>
<div class="alair"><div>Szabta</div><div>Élzárta</div><div>Ellenőrizte</div></div>`
  const lap = (i: number, cim: string, tart: string) =>
    `<article>${
      i === 1
        ? `<header class="elso">${l.cegLogo ? `<img src="${esc(l.cegLogo)}" alt="${esc(l.cegNev ?? '')}">` : `<b>${esc(l.cegNev ?? '')}</b>`}<div><strong>MUNKALAP</strong><span>${esc(kiadasFej)}, ${esc(l.nyomtatva)}<b>${i} / ${N}. lap</b></span></div></header>`
        : `<header><b>${esc(l.vevo)}</b><span>${esc(l.rendeles)}</span><span>${esc(cim)}</span><span>${esc(l.gep)}</span><span>${esc(kiadasFej)}</span><b class="lsz">${i} / ${N}. lap</b></header>`
    }<main>${tart}</main><footer><span>Ez a munkalap a Turinova Vállalatirányítási Rendszerrel készült.</span>${l.turinovaLogo ? `<img src="${esc(l.turinovaLogo)}" alt="Turinova">` : ''}</footer></article>`
  const title = l.fajlnev?.trim() || `${l.rendeles} munkalap`
  return `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${lap(1, 'Munkalap', elso)}${lapok.map((q, i) => lap(i + 2, q.cim, q.tart)).join('')}</body></html>`
}

const CSS = `@page{size:A4 portrait;margin:0}*{box-sizing:border-box;margin:0;padding:0}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font:3.4mm/1.25 Arial,"Liberation Sans",Helvetica,sans-serif;color:#000;background:#fff}
article{width:210mm;height:297mm;padding:8mm 10mm 7mm 12mm;display:flex;flex-direction:column;break-after:page;overflow:hidden}article:last-child{break-after:auto}
header{display:flex;gap:6mm;align-items:baseline;height:7mm;border-bottom:.5mm solid #000;font-size:3.4mm;white-space:nowrap}header b{font-size:4.2mm}header span:nth-of-type(2){flex:1;overflow:hidden;text-overflow:ellipsis}
main{flex:1;padding-top:3mm;min-height:0}footer{display:flex;align-items:center;justify-content:space-between;border-top:.35mm solid #000;font-size:2.7mm;height:8mm;padding-top:1mm}footer img{height:5.2mm;width:auto;display:block}header .lsz{font-size:3.8mm}header.elso{height:14mm;align-items:center;justify-content:space-between;padding-bottom:2mm}header.elso img{height:11mm;width:auto}header.elso div{text-align:right}header.elso strong{display:block;font-size:6mm;line-height:6.6mm;letter-spacing:.6mm}header.elso span{font-size:3.2mm;line-height:4mm}header.elso span b{font-size:3.2mm;margin-left:4mm}
small{font-weight:400;font-size:3mm}u{display:inline-block;width:4mm;height:4mm;border:.35mm solid #000;vertical-align:middle}
h2{font-size:6.4mm;line-height:8mm}.adat{display:flex;align-items:center;height:10mm;white-space:nowrap;font-size:3.7mm;gap:0}.adat .tablak{font-size:5.4mm;font-weight:700;line-height:1.05;border:.4mm solid #000;padding:.35mm 2.2mm}.adat .sep{border-left:.25mm solid #000;margin-left:3mm;padding-left:3mm;line-height:1.15}.adat .meret{font-size:3.7mm;font-weight:400}.adat .norm{font-size:3.7mm;font-weight:400}.adat .neg{font-size:3.5mm;font-weight:700;background:#000;color:#fff;padding:.45mm 1.8mm}
table{width:100%;border-collapse:collapse}td,th{border:.2mm solid #000;padding:0 1.5mm;text-align:left}th{font-size:3mm;font-weight:700;border-bottom-width:.5mm}
.lista{margin-bottom:3mm}.lista th{height:8mm}.lista td{height:5.6mm;line-height:1}.lista .t{font-weight:700;font-size:4mm;width:13mm;text-align:center}.lista .me{width:17mm;text-align:right;font-size:4.2mm}.lista .db{width:12mm;text-align:center;font-weight:700;font-size:4.4mm}.lista .ek{width:22mm;text-align:center;font-weight:700;font-size:4.2mm;white-space:nowrap}.lista .el{width:32mm;font-size:3.8mm;white-space:nowrap}.lista .tb{width:22mm}.lista .x{width:8mm;text-align:center}.lista .mj{font-weight:700}.lista .x u{width:3.2mm;height:3.2mm}

.terkep{break-inside:avoid;margin-bottom:2mm}h3{display:flex;gap:5mm;align-items:center;height:8mm;font-size:3.8mm;font-weight:400}h3 b{font-size:5.6mm;margin-right:-3.6mm}h3 small{margin-left:-3.6mm;font-size:3.8mm}h3 em{font-style:normal;font-weight:700;border:.4mm solid #000;padding:.6mm 1.8mm}h3 i{font-style:normal;margin-left:auto}.rajz{display:block}.rajz text{font-family:Arial,"Liberation Sans",sans-serif;white-space:pre}
.cimke{display:flex;justify-content:space-between;align-items:flex-start;padding:2mm 0 4mm}.cimke h1{font-size:10mm;line-height:11mm}.cimke p{font-size:5mm}.kod{text-align:center}.kod b{display:block;font-size:4mm;letter-spacing:.4mm}.vk{display:block}
.mezok{display:grid;grid-template-columns:1fr 1fr 1fr .7fr;border:.4mm solid #000}.mezok div{padding:1.6mm 2.5mm;border-left:.2mm solid #000}.mezok div:first-child{border-left:0}.mezok small{display:block}.mezok b{font-size:5.2mm}
.figy{border:.7mm solid #000;font-weight:700;font-size:4.4mm;padding:2mm 3mm;margin-top:3mm}
.ossz{margin-top:5mm}.ossz td:nth-child(3){white-space:nowrap}.ossz td{height:10.5mm}.ossz th{height:7mm}.ossz td:nth-child(n+4),.ossz th:nth-child(n+4){text-align:center}.ossz .an{font-weight:700;font-size:3.9mm}.ossz .an small{display:block}.ossz .nagy{font-size:7mm;font-weight:700}.ossz u{width:5mm;height:5mm}
.ossz.s td{height:6.5mm}.ossz.s .nagy{font-size:5mm}.ossz.s small{display:inline;margin-left:2mm}.ec{font-size:4.2mm;margin:5mm 0 1.5mm}.elz td{height:7mm;font-size:3.8mm;border-top-color:#999;border-bottom-color:#999}.elz th{height:6mm}.elz tr:nth-child(2) td,.elz .uj td{border-top:.35mm solid #000}.elz tr:last-child td{border-bottom:.2mm solid #000}.elz td:first-child{font-weight:700}.elz .j{font-weight:700;width:24mm}.elz .n{text-align:right;font-weight:700;font-size:4.6mm;width:26mm}.elz .p,.elz th:last-child{text-align:center;width:22mm}.elz th:nth-child(4){text-align:right}
.jel{margin-top:6mm}.jel h4{font-size:3.8mm;margin-bottom:2mm}.jel dl{display:grid;grid-template-columns:26mm 1fr 26mm 1fr;gap:2mm 3mm;align-items:center}.jel p{margin-top:3mm}
.alair{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;margin-top:13mm}.alair div{border-top:.25mm solid #000;padding-top:1mm;text-align:center}
@media screen{body{background:#ddd}article{background:#fff;margin:6mm auto}}`
