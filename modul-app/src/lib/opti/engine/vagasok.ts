/**
 * A terv vágásai sorrendben, kirajzoláshoz. Nincs függősége, React nélkül fut. Minden méret mm.
 * Koordináta: (0, 0) a tábla BAL ALSÓ sarka. SVG-ben: svgY = beallitas.szel - y.
 * Sorrend: előbb minden sáv, aztán a szeletek, a sorok, végül a darabok. Ez a program logikája;
 * a gép a munkát ezen belül maga szervezi (pl. több sávot egyszerre vághat).
 */
import { tablaBeallitas, type Beallitas, type Darab, type Sav, type Szelet, type Tabla } from './szabasterkep'

export type Szint = 1 | 2 | 3 | 4 // 1: sáv (Y), 2: szelet (X), 3: sor (U), 4: darab (V)
export type Teglalap = { x: number; y: number; szel: number; mag: number }
export type Vagas = {
  sorszam: number // 1-től
  szint: Szint
  szelezes: boolean
  x1: number
  y1: number
  x2: number
  y2: number
  hosszMm: number
  munkadarab: Teglalap // amit a gép épp vág: a vonal pontosan ennek a két széle között fut
  felirat: string
}
export type VagasiSor = {
  vagasok: Vagas[]
  /** darab id → annak a vágásnak a sorszáma, amelyikkel a darab elkészül */
  kesz: Record<string, number>
  /** hány darabot kell elfordítva újra beadni (3. és 4. szint) */
  ujraBeadas: number
}

const TURES = 0.05
const mm = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
const szeletSzel = (s: Szelet) => Math.max(...s.darabok.map((d) => d.szel))
const szeletMag = (s: Szelet, f: number) => s.darabok.reduce((a, d) => a + d.mag + f, -f)
const savMag = (s: Sav, f: number) => Math.max(...s.szeletek.map((z) => szeletMag(z, f)))

export function vagasiSor(t: Tabla, anyag: Beallitas): VagasiSor {
  const b = tablaBeallitas(t, anyag)
  const f = b.furesz
  type Nyers = Omit<Vagas, 'sorszam'>
  const szintek: Record<Szint, Nyers[]> = { 1: [], 2: [], 3: [], 4: [] }
  const helyek: { d: Darab; x: number; y: number }[] = []

  const vizszintes = (szint: Szint, m: Teglalap, y: number, felirat: string, szelezes = false) =>
    szintek[szint].push({ szint, szelezes, x1: m.x, x2: m.x + m.szel, y1: y, y2: y, hosszMm: m.szel, munkadarab: m, felirat })
  const fuggoleges = (szint: Szint, m: Teglalap, x: number, felirat: string, szelezes = false) =>
    szintek[szint].push({ szint, szelezes, x1: x, x2: x, y1: m.y, y2: m.y + m.mag, hosszMm: m.mag, munkadarab: m, felirat })
  // A vonal a fűrészrés közepén fut, de a tábláról nem lóghat ki.
  const fent = (y: number) => Math.min(y + f / 2, b.szel)
  const jobbra = (x: number) => Math.min(x + f / 2, b.hossz)

  if (t.savok.length && b.szelezes > 0) {
    vizszintes(1, { x: 0, y: 0, szel: b.hossz, mag: b.szel }, b.szelezes - f / 2, `Szélezés alul, ${mm(b.szelezes)} mm`, true)
  }
  let y = b.szelezes
  t.savok.forEach((sav, si) => {
    const h = savMag(sav, f)
    const nev = `${si + 1}. sáv`
    if (y + h < b.szel - TURES) vizszintes(1, { x: 0, y, szel: b.hossz, mag: b.szel - y }, fent(y + h), `${nev}: ${mm(h)} mm`)
    if (b.szelezes > 0) fuggoleges(2, { x: 0, y, szel: b.hossz, mag: h }, b.szelezes - f / 2, `${nev} szélezése, ${mm(b.szelezes)} mm`, true)
    let x = b.szelezes
    sav.szeletek.forEach((szelet, ci) => {
      const w = szeletSzel(szelet)
      const szNev = `${nev}, ${ci + 1}. szelet`
      if (x + w < b.hossz - TURES) fuggoleges(2, { x, y, szel: b.hossz - x, mag: h }, jobbra(x + w), `${szNev}: ${mm(w)} mm`)
      let v = y
      szelet.darabok.forEach((d, di) => {
        helyek.push({ d, x, y: v })
        if (v + d.mag < y + h - TURES) {
          vizszintes(3, { x, y: v, szel: w, mag: y + h - v }, Math.min(v + d.mag + f / 2, y + h), `${szNev}, ${di + 1}. sor: ${mm(d.mag)} mm`)
        }
        if (d.szel < w - TURES) {
          fuggoleges(4, { x, y: v, szel: w, mag: d.mag }, Math.min(x + d.szel + f / 2, x + w), `${szNev}, ${di + 1}. sor, darab: ${mm(d.szel)} mm`)
        }
        v += d.mag + f
      })
      x += w + f
    })
    y += h + f
  })

  const vagasok = ([1, 2, 3, 4] as const).flatMap((s) => szintek[s]).map((q, i) => ({ ...q, sorszam: i + 1 }))
  // Egy darab azzal az utolsó vágással készül el, amelyiknek a munkadarabjában még benne van.
  const kesz: Record<string, number> = {}
  for (const { d, x, y: dy } of helyek) {
    for (const q of vagasok) {
      const m = q.munkadarab
      if (x > m.x - TURES && dy > m.y - TURES && x + d.szel < m.x + m.szel + TURES && dy + d.mag < m.y + m.mag + TURES) kesz[d.id] = q.sorszam
    }
  }
  const beadas = new Set(vagasok.filter((q) => q.szint > 2).map((q) => `${q.szint}:${q.munkadarab.x}:${q.szint === 4 ? q.munkadarab.y : savAlja(q.munkadarab.y, t, b)}`))
  return { vagasok, kesz, ujraBeadas: beadas.size }
}

/** Melyik sávban van ez az y: egy szelet sorai egyetlen beadásnak számítanak. */
function savAlja(y: number, t: Tabla, b: Beallitas): number {
  let alja = b.szelezes
  for (const s of t.savok) {
    const teteje = alja + savMag(s, b.furesz)
    if (y < teteje + TURES) return alja
    alja = teteje + b.furesz
  }
  return alja
}
