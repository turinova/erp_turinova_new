/**
 * Kézi szerkesztés: hová tehető egy darab, hová tapad húzás közben, mi változik lerakáskor.
 * React nélkül fut, semmit nem módosít helyben. Minden méret mm, (0, 0) a tábla BAL ALSÓ sarka.
 * Csak olyan helyet ad vissza, ami vágható: ugyanaz a `tervHibak` dönt, ami a gépfájlnál.
 */
import { tervHibak, type Hatarok } from './ellenorzes'
import { elhelyez, tablaBeallitas, uresTablakLe, type AnyagTerv, type Beallitas, type Darab, type Maradek, type Tabla } from './szabasterkep'

export type Hely = {
  kulcs: string
  tabla: number
  /** szelet: egy oszlop tetejére. sav: egy sávba, két oszlop közé vagy a végére. ujsav: új sáv. */
  tipus: 'szelet' | 'sav' | 'ujsav'
  /** Ha a húzott darab közepe ide esik, ez a hely a jelölt. */
  zona: Maradek
  /** Ahová a darab kerül. Ezt rajzold szaggatott kerettel. */
  cel: Maradek
  /** A jelenlegi álláshoz képest elfordul. */
  fordul: boolean
  /** Más darabok is elcsúsznak. false: üres helyre kerül, semmi nem mozdul. */
  mozgat: boolean
  /** Üres: lerakható. Különben az okok, kiírható szöveggel. */
  tiltva: string[]
  /** A lerakott darabok helye egyenként. Egy darabnál egy elem, csoportnál mindegyik. */
  cellak: (Maradek & { id: string })[]
  ujTabla: Tabla
}

/**
 * Összetartozó darabok (pl. szálegybefutó fiókelők), együtt mozognak, és a táblán közvetlenül egymás mellett maradnak.
 * `darabok`: sorrendben, fekvő tábla szerinti méretekkel, ahogy a várakozóban állnak.
 * `irany`, fekvő táblán nézve: 'alatt' = egymás alatt, az 1. van felül. 'mellett' = egymás mellett, az 1. van balra.
 * Álló táblán az egész csoport a táblával együtt fordul, így a szál ugyanúgy fut végig rajta.
 */
export type Csoport = { id: string; darabok: Darab[]; irany: 'alatt' | 'mellett' }

const E = 0.06
const fordit = (d: Darab): Darab => ({ ...d, szel: d.mag, mag: d.szel })
const nelkule = (t: Tabla, id: string | string[]): Tabla => ({
  ...t,
  savok: t.savok.map((s) => ({ szeletek: s.szeletek.map((z) => ({ darabok: z.darabok.filter((d) => (Array.isArray(id) ? !id.includes(d.id) : d.id !== id)) })).filter((z) => z.darabok.length) })).filter((s) => s.szeletek.length)
})
const darabjai = (t: Tabla) => t.savok.flatMap((s) => s.szeletek.flatMap((z) => z.darabok))
/** Melyik táblán van a darab. -1: a várakozók között. */
export const holVan = (terv: AnyagTerv, id: string) => terv.tablak.findIndex((t) => darabjai(t).some((d) => d.id === id))
const keres = (terv: AnyagTerv, id: string) => {
  const d = [...terv.tablak.flatMap(darabjai), ...terv.varakozo].find((x) => x.id === id)
  if (!d) throw new Error(`Nincs ilyen darab: ${id}`)
  return d
}
const beszur = <T>(t: T[], i: number, x: T) => [...t.slice(0, i), x, ...t.slice(i)]
const benne = (m: Maradek, x: number, y: number, r = 0) => x >= m.x - r && x <= m.x + m.szel + r && y >= m.y - r && y <= m.y + m.mag + r
const tavolsag = (m: Maradek, x: number, y: number) => Math.hypot(Math.max(m.x - x, 0, x - m.x - m.szel), Math.max(m.y - y, 0, y - m.y - m.mag))
const okok = (t: Tabla, b: Beallitas, h?: Partial<Hatarok>) => (t.savok.length ? tervHibak([t], b, h).map((q) => q.szoveg).filter((s) => !s.startsWith('Egész tábla')) : [])

/**
 * Egy tábla összes helye a darabnak, a tiltottak is (az okkal). Húzás kezdetén, táblánként egyszer számold ki.
 * A zónák a darab NÉLKÜLI táblához tartoznak: húzás közben azt rajzold (`nelkul`).
 */
export function helyek(terv: AnyagTerv, ti: number, mit: string | Csoport, b: Beallitas, h?: Partial<Hatarok>, csoportok: Csoport[] = []): Hely[] {
  const eredeti = terv.tablak[ti]
  const idk = typeof mit === 'string' ? [mit] : mit.darabok.map((d) => d.id)
  const t = nelkule(eredeti, idk)
  const tb = tablaBeallitas(t, b)
  const K = b.furesz
  // Az oszlopok, amiket be kell tenni, fekvő táblán és elfordítva. Az oszlopban alulról felfelé, a sorban balról jobbra.
  const blokk = (fordul: boolean): Darab[][] => {
    if (typeof mit === 'string') {
      const honnan = holVan(terv, mit)
      // Fekvő és álló tábla között átfordul, hogy a szál a tábla hosszával maradjon. A várakozók fekvő tábla szerint állnak.
      const mas = (honnan >= 0 && !!terv.tablak[honnan].allo) !== !!t.allo
      const d = keres(terv, mit)
      return [[mas !== fordul ? fordit(d) : d]]
    }
    const f = !!t.allo !== fordul
    const d = mit.darabok.map((q) => (f ? fordit(q) : q))
    if (!f) return mit.irany === 'alatt' ? [[...d].reverse()] : d.map((q) => [q])
    return mit.irany === 'alatt' ? d.map((q) => [q]) : [d]
  }
  const allasok = [blokk(false)]
  if (b.forgathato && (idk.length > 1 || Math.abs(allasok[0][0][0].szel - allasok[0][0][0].mag) > E)) allasok.push(blokk(true))
  const regi = new Map(elhelyez(t, b).darabok.map((d) => [d.id, d]))
  const korabbi = new Set(okok(eredeti, b, h)) // ami már előtte is fennállt, azért nem tiltunk
  const ki: Hely[] = []
  const masol = (o: Darab[][]) => o.map((darabok) => ({ darabok: darabok.map((d) => ({ ...d })) }))
  const add = (kulcs: string, tipus: Hely['tipus'], zona: Maradek, epit: (o: { darabok: Darab[] }[]) => Tabla, szelesebb = Infinity, ok?: string) => {
    if (zona.szel <= 0 || zona.mag <= 0) return
    allasok.forEach((o, i) => {
      // Meglévő oszlop tetejére csak egyetlen oszlop kerülhet, és nem lehet nála szélesebb.
      if (tipus === 'szelet' && (o.length > 1 || o[0].some((d) => d.szel > szelesebb + E))) return
      const ujTabla = epit(masol(o))
      const rajz = elhelyez(ujTabla, b).darabok
      const cellak = idk.map((id) => rajz.find((q) => q.id === id)!).map((q) => ({ id: q.id, x: q.x, y: q.y, szel: q.szel, mag: q.mag }))
      const x = Math.min(...cellak.map((q) => q.x))
      const y = Math.min(...cellak.map((q) => q.y))
      ki.push({
        kulcs: `${ti}:${kulcs}:${i}`,
        tabla: ti,
        tipus,
        zona,
        cel: { x, y, szel: Math.max(...cellak.map((q) => q.x + q.szel)) - x, mag: Math.max(...cellak.map((q) => q.y + q.mag)) - y },
        cellak,
        fordul: i === 1,
        mozgat: rajz.some((q) => !idk.includes(q.id) && (Math.abs(q.x - regi.get(q.id)!.x) > E || Math.abs(q.y - regi.get(q.id)!.y) > E)),
        tiltva: [...(ok ? [ok] : []), ...okok(ujTabla, b, h).filter((s) => !korabbi.has(s))],
        ujTabla
      })
    })
  }
  const kettevag = (s: Tabla['savok'][number], ci: number) =>
    ci > 0 && csoportok.some((c) => [ci - 1, ci].every((i) => s.szeletek[i].darabok.some((d) => c.darabok.some((q) => q.id === d.id))))
  let y = b.szelezes
  t.savok.forEach((s, si) => {
    const savba = (szeletek: typeof s.szeletek): Tabla => ({ ...t, savok: t.savok.map((q, i) => (i === si ? { szeletek } : q)) })
    const magak = s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + K, -K))
    const H = Math.max(...magak)
    let x = b.szelezes
    let bal = 0
    s.szeletek.forEach((z, ci) => {
      const w = Math.max(...z.darabok.map((d) => d.szel))
      add(`o${si}.${ci}`, 'szelet', { x, y: y + magak[ci], szel: w, mag: H - magak[ci] }, (d) => savba(s.szeletek.map((q, i) => (i === ci ? { darabok: [...q.darabok, ...d[0].darabok] } : q))), w)
      add(`s${si}.${ci}`, 'sav', { x: bal, y, szel: x + w / 2 - bal, mag: H }, (d) => savba([...s.szeletek.slice(0, ci), ...d, ...s.szeletek.slice(ci)]), Infinity, kettevag(s, ci) ? 'Összetartozó darabok közé nem rakható' : undefined)
      bal = x + w / 2
      x += w + K
    })
    add(`s${si}.${s.szeletek.length}`, 'sav', { x: bal, y, szel: tb.hossz - bal, mag: H }, (d) => savba([...s.szeletek, ...d]))
    // Két sáv közé vagy az első alá: vékony zóna a sáv alsó szélén.
    add(`u${si}`, 'ujsav', { x: 0, y: y - 30, szel: tb.hossz, mag: 60 }, (d) => ({ ...t, savok: beszur(t.savok, si, { szeletek: d }) }))
    y += H + K
  })
  if (tb.szel - y > 0) add(`u${t.savok.length}`, 'ujsav', { x: 0, y, szel: tb.hossz, mag: tb.szel - y }, (d) => ({ ...t, savok: [...t.savok, { szeletek: d }] }))
  return ki
}

/** A tábla a húzott darab nélkül. Húzás közben ezt rajzold, a darab régi helyét halvány kerettel. */
export const nelkul = (terv: AnyagTerv, ti: number, id: string | string[]): Tabla => nelkule(terv.tablak[ti], id)

/**
 * Hová tapad a darab. (kx, ky): a húzott darab KÖZEPE a táblán, mm-ben. `elozo`: az előző válasz, ettől nem ugrál.
 * `kozel`: ennyi mm-ről is odahúz (kb. 40 képpont mm-ben). null: itt nincs lerakható hely.
 */
export function tapad(lista: Hely[], kx: number, ky: number, elozo: Hely | null = null, kozel = 120, fordulva = false): Hely | null {
  const jo = lista.filter((q) => !q.tiltva.length)
  // Sorrend: üres hely, semmi nem mozdul → kis zóna → a felhasználó választotta állás.
  const rang = (q: Hely) => (q.mozgat ? 1e9 : 0) + (q.zona.szel * q.zona.mag) / 100 + (q.fordul !== fordulva ? 1 : 0)
  if (elozo && elozo.fordul === fordulva && !elozo.mozgat && jo.includes(elozo) && benne(elozo.zona, kx, ky, kozel / 4)) return elozo
  const itt = jo.filter((q) => benne(q.zona, kx, ky)).sort((p, q) => rang(p) - rang(q))
  if (itt.length) return itt[0]
  return jo.filter((q) => tavolsag(q.zona, kx, ky) <= kozel).sort((p, q) => tavolsag(p.zona, kx, ky) - tavolsag(q.zona, kx, ky) || rang(p) - rang(q))[0] ?? null
}

/** Ha a `tapad` null: miért nem rakható ide. Ezt írd ki a húzott darab mellé. */
export function miertNem(lista: Hely[], kx: number, ky: number): string {
  const itt = lista.filter((q) => q.tiltva.length && benne(q.zona, kx, ky)).sort((p, q) => p.tiltva.length - q.tiltva.length || p.zona.szel * p.zona.mag - q.zona.szel * q.zona.mag)
  return itt[0]?.tiltva[0] ?? 'Ide nem fér'
}

/** Lerakás. A darab a régi helyéről kikerül, az ottani oszlopok és sávok összezárnak. */
export function lerak(terv: AnyagTerv, hely: Hely): AnyagTerv {
  if (hely.tiltva.length) throw new Error(hely.tiltva[0])
  const idk = hely.cellak.map((q) => q.id)
  return uresTablakLe({
    tablak: terv.tablak.map((t, i) => (i === hely.tabla ? hely.ujTabla : nelkule(t, idk))),
    varakozo: terv.varakozo.filter((d) => !idk.includes(d.id))
  })
}

/** A várakozók közé. Ott minden darab fekvő tábla szerint áll. */
export function varolistara(terv: AnyagTerv, id: string): AnyagTerv {
  const ti = holVan(terv, id)
  if (ti < 0) return terv
  const d = keres(terv, id)
  return { tablak: terv.tablak.map((t, i) => (i === ti ? nelkule(t, id) : t)), varakozo: [...terv.varakozo, terv.tablak[ti].allo ? fordit(d) : { ...d }] }
}

/** Kattintásra: a legszűkebb üres hely, ahová befér. Ha ilyen nincs, olyan, ahol más is mozdul. null: sehol. `csakTabla`: csak erre a táblára. */
export function legjobbHely(terv: AnyagTerv, mit: string | Csoport, b: Beallitas, h?: Partial<Hatarok>, csakTabla?: number, csoportok: Csoport[] = []): Hely | null {
  const mind = terv.tablak.flatMap((_, ti) => (csakTabla === undefined || csakTabla === ti ? helyek(terv, ti, mit, b, h, csoportok) : [])).filter((q) => !q.tiltva.length)
  return mind.sort((p, q) => Number(p.mozgat) - Number(q.mozgat) || p.zona.szel * p.zona.mag - q.zona.szel * q.zona.mag || Number(p.fordul) - Number(q.fordul))[0] ?? null
}

/** Elfordítás helyben. Szöveg: miért nem lehet. */
export function forditHelyben(terv: AnyagTerv, id: string, b: Beallitas, h?: Partial<Hatarok>): AnyagTerv | string {
  if (!b.forgathato) return 'Szálirányos anyag, nem forgatható'
  const csere = (d: Darab) => (d.id === id ? fordit(d) : d)
  const ti = holVan(terv, id)
  if (ti < 0) return { ...terv, varakozo: terv.varakozo.map(csere) }
  const t = terv.tablak[ti]
  const uj: Tabla = { ...t, savok: t.savok.map((s) => ({ szeletek: s.szeletek.map((z) => ({ darabok: z.darabok.map(csere) })) })) }
  const elotte = new Set(okok(t, b, h))
  const baj = okok(uj, b, h).filter((s) => !elotte.has(s))
  return baj[0] ?? { ...terv, tablak: terv.tablak.map((q, i) => (i === ti ? uj : q)) }
}

/** Új üres tábla a végére. */
export const ujTabla = (terv: AnyagTerv, allo = false): AnyagTerv => ({ ...terv, tablak: [...terv.tablak, allo ? { savok: [], allo: true } : { savok: [] }] })

/**
 * Csoport a várakozó darabokból, a kijelölés sorrendjében. Szöveg: miért nem lehet.
 * Nem egyforma méret is lehet, de a szál akkor fut végig szépen, ha a közös oldaluk egyforma: ezt a `csoportEgyezik` mondja meg.
 */
export function ujCsoport(terv: AnyagTerv, id: string, darabIdk: string[], irany: Csoport['irany']): Csoport | string {
  if (new Set(darabIdk).size < 2) return 'Legalább két darabot jelölj ki'
  const darabok = darabIdk.map((q) => terv.varakozo.find((d) => d.id === q))
  if (darabok.some((d) => !d)) return 'Csak a várakozó listából lehet csoportot készíteni'
  return { id, irany, darabok: darabok.map((d) => ({ ...d! })) }
}
export const csoportEgyezik = (c: Csoport) => {
  const m = c.darabok.map((d) => (c.irany === 'alatt' ? d.szel : d.mag))
  return Math.max(...m) - Math.min(...m) < E
}
