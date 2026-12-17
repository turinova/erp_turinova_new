/**
 * Keskeny darabok előkészítése, az optimalizálás ELŐTT. A műhely szabálya, a régi gépfájlokkal egyeztetve:
 *   - az élzáró legalább 130 mm hosszú oldalt tud zárni: ha egy oldal élzárt, és rövidebb, a darab ekkorára készül,
 *   - különben legalább 60 mm.
 * Ami ennél keskenyebb, abból kettőt egyben vágunk, és a kezelő utólag hasítja szét: "szétv 2db 50".
 * Pár nélkül maradt darab a legkisebb szélességgel készül, és utólag vágják vissza: "visszav 50".
 * Ha a másik oldala is túl kicsi, nincs párosítás: mindkét irányban ráhagyással készül, "visszav 110x110".
 * A rendelés és az ár nem változik, ez csak a gyártási tervre vonatkozik.
 */
export type CsikSor = {
  id: string
  hossz: number
  szel: number
  db: number
  el1?: string // "hossz-szel" darabszám, pl. "1-2"
  el2?: string
  megjegyzes?: string
}
export type CsikBeallitas = {
  minElzart: number
  minNyers: number
  hasitas: number
  /** A szabályok kapcsolói. Ha hiányzik: be. */
  elzartRahagyas?: boolean
  nyersRahagyas?: boolean
  osszevonas?: boolean
  /** Rendelési sorok azonosítói, amelyeken a kezelő kikapcsolta a szabályokat. */
  kihagy?: string[]
}
export const CSIK_ALAP: CsikBeallitas = { minElzart: 130, minNyers: 60, hasitas: 10 }

const E = 0.01
const elek = (s?: string): [number, number] => {
  const m = /^(\d)-(\d)$/.exec((s ?? '').trim())
  return m ? [Number(m[1]), Number(m[2])] : [0, 0]
}

/** A darab legkisebb megengedett szélessége. A keskeny oldal élzárása számít, a hosszúé nem. */
export function minSzelesseg(p: CsikSor, b: CsikBeallitas = CSIK_ALAP): number {
  const [h1, s1] = elek(p.el1)
  const [h2, s2] = elek(p.el2)
  // A `hossz` oldalak a hossz irányában futnak: ha a szel a kisebb méret, a rövid oldal a `szel`.
  const rovid = p.szel <= p.hossz ? s1 + s2 : h1 + h2
  return legkisebb(rovid > 0, b)
}
const legkisebb = (elzart: boolean, b: CsikBeallitas) => Math.max(elzart && b.elzartRahagyas !== false ? b.minElzart : 0, b.nyersRahagyas !== false ? b.minNyers : 0)

/** Új sorokat ad, az eredetit nem módosítja. Az összevont sorok azonosítója "id~2" vagy "id~1". */
export function keskenyekElokeszitese<T extends CsikSor>(sorok: T[], b: CsikBeallitas = CSIK_ALAP): T[] {
  return sorok.flatMap((p) => {
    const keskenySzel = p.szel <= p.hossz
    const w = keskenySzel ? p.szel : p.hossz
    if (b.kihagy?.includes(p.id)) return [p]
    const min = minSzelesseg(p, b)
    const [h1, s1] = elek(p.el1)
    const [h2, s2] = elek(p.el2)
    const hosszu = keskenySzel ? p.hossz : p.szel
    const minHosszu = legkisebb((keskenySzel ? h1 + h2 : s1 + s2) > 0, b)
    if (hosszu < minHosszu - E) {
      // A hosszabb oldal is rövid: nincs párosítás, mindkét irányban ráhagyás, oldalanként a saját határáig.
      const alap = (p.megjegyzes ?? '').trim().replace(/^-$/, '')
      const [uh, us] = keskenySzel ? [Math.max(hosszu, minHosszu), Math.max(w, min)] : [Math.max(w, min), Math.max(hosszu, minHosszu)]
      return [{ ...p, id: `${p.id}~1`, hossz: uh, szel: us, megjegyzes: [alap, `visszav ${p.hossz}x${p.szel}`].filter(Boolean).join(', ') }]
    }
    const jel = /sz[eé]tv\w*\s*(\d+)\s*db\s*(\d+)/i.exec(p.megjegyzes ?? '')
    const jelzett = b.osszevonas !== false && jel !== null && Math.abs(Number(jel[2]) - w) < E && Number(jel[1]) > 1
    // Ha már az összevont méret szerepel a rendelésben, vagy elég széles: marad.
    if (!jelzett && w >= min - E) return [p]

    const n = jelzett ? Number(jel[1]) : b.osszevonas === false ? Infinity : 2
    const alap = (p.megjegyzes ?? '').replace(/sz[eé]tv\w*\s*\d+\s*db\s*\d+/i, '').trim().replace(/^-$/, '')
    const uj = (veg: string, darab: number, meret: number, jegyzet: string): T => ({
      ...p,
      id: `${p.id}~${veg}`,
      db: darab,
      [keskenySzel ? 'szel' : 'hossz']: meret,
      megjegyzes: [alap, jegyzet].filter(Boolean).join(', ')
    })
    const ki: T[] = []
    const csoport = Math.floor(p.db / n)
    const marad = Number.isFinite(n) ? p.db % n : p.db
    if (csoport) ki.push(uj(String(n), csoport, Math.max(min, n * w + (n - 1) * b.hasitas), `szétv ${n}db ${w}`))
    if (marad) ki.push(w >= min - E ? uj('1', marad, w, '') : uj('1', marad, min, `visszav ${w}`))
    if (jelzett || ki.every((q) => Math.min(q.hossz, q.szel) >= minSzelesseg(q, b) - E)) return ki
    // A másik oldal is túl kicsi: párosítás helyett mindkét irányban ráhagyás.
    const m = [...elek(p.el1), ...elek(p.el2)].some((n) => n > 0) ? b.minElzart : b.minNyers
    return [{ ...p, id: `${p.id}~1`, hossz: Math.max(p.hossz, m), szel: Math.max(p.szel, m), megjegyzes: [alap, `visszav ${p.hossz}x${p.szel}`].filter(Boolean).join(', ') }]
  })
}
