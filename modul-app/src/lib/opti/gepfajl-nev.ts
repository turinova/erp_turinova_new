/**
 * Gépfájl / ZIP alaprész — közös mindkét gép `munka.nev`-jéhez.
 * Forma: {vevo}_{HHNN}_{rendeles}_{anyag}[r{valtozat}]
 */

import { safeFilename, safeFilenameAlnum } from '@/lib/safe-filename'

export type GepfajlNevInput = {
  vevo: string
  /** Rendelés production_date (YYYY-MM-DD). Ha nincs: ma. */
  productionDate: string | null | undefined
  /** pl. O-2026-716 */
  orderNumber: string | null | undefined
  /** pl. Q-2026-798 — ha nincs rendelésszám */
  quoteNumber: string
  /** pl. 351-FS08-18 */
  anyagKod: string
  vastagsagMm: number
  /**
   * Azonos anyag-slug ütközés a rendelésen belül: 0 = semmi, 1 = „b”, 2 = „c”…
   */
  anyagAzonositoIndex?: number
  /** 1 vagy hiány: nincs r; 2 → r2, 3 → r3… */
  valtozat?: number
  /** Táblák száma — a _01 / _001 helyfoglaláshoz. */
  tablaDb?: number
  /** Teszt: „ma” felülírása, ha nincs productionDate. */
  ma?: Date
}

const MAX_TELJES = 49
const EXT_XPRG = '.xPrg'

export type GepfajlNevReszek = {
  vevo: string
  hhnn: string
  rendeles: string
}

/** A gépfájl / munkalap közös három része (anyag nélkül). */
export function gepfajlNevReszek(
  input: Pick<
    GepfajlNevInput,
    'vevo' | 'productionDate' | 'orderNumber' | 'quoteNumber' | 'ma'
  >
): GepfajlNevReszek {
  return {
    vevo: safeFilenameAlnum(input.vevo.trim() || 'vevo', 18),
    hhnn: gepfajlHhnn(input.productionDate, input.ma ?? new Date()),
    rendeles: gepfajlRendeles(input.orderNumber, input.quoteNumber)
  }
}

/** Munkalap nyomtatás / mentés: munkalap_{vevo}_{HHNN}_{rendeles} */
export function munkalapFajlnev(
  input: Pick<
    GepfajlNevInput,
    'vevo' | 'productionDate' | 'orderNumber' | 'quoteNumber' | 'ma'
  >
): string {
  const { vevo, hhnn, rendeles } = gepfajlNevReszek(input)
  return `munkalap_${vevo}_${hhnn}_${rendeles}`
}

/** HHNN: hónap+nap a production_date-ből (vagy ma). */
export function gepfajlHhnn(
  productionDate: string | null | undefined,
  ma: Date = new Date()
): string {
  let d = ma
  if (productionDate) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(productionDate.trim())
    if (m) {
      d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    }
  }
  return `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

/** O-2026-716 → 716; ha nincs: q + ajánlat utolsó része. */
export function gepfajlRendeles(
  orderNumber: string | null | undefined,
  quoteNumber: string
): string {
  const o = orderNumber?.trim()
  if (o) {
    const parts = o.split('-').filter(Boolean)
    const last = parts[parts.length - 1] ?? o
    const slug = safeFilename(last, 24)
    return slug === 'dokumentum' ? '0' : slug
  }
  const parts = quoteNumber.trim().split('-').filter(Boolean)
  const last = parts[parts.length - 1] ?? quoteNumber
  const slug = safeFilename(last, 22)
  return `q${slug === 'dokumentum' ? '0' : slug}`
}

/**
 * Anyag kód vastagság nélkül, max 12; vastagság v16 a végén (kivéve 18 mm és 3 mm HDF).
 * Ütközésnél b/c/… suffix.
 */
export function gepfajlAnyag(
  anyagKod: string,
  vastagsagMm: number,
  azonositoIndex = 0
): string {
  const v = Math.round(Number(vastagsagMm))
  let raw = anyagKod.trim()
  const thick = new RegExp(`[-_]?${v}(?:\\.0+)?$`, 'i')
  raw = raw.replace(thick, '')
  let kod = safeFilename(raw || 'anyag', 12)
  const isHdf = kod.startsWith('hdf')
  if (v !== 18 && !(v === 3 && isHdf)) {
    kod = `${kod}v${v}`
  }
  if (azonositoIndex > 0) {
    const betu = String.fromCharCode(97 + azonositoIndex) // 1→b, 2→c
    kod = `${kod}${betu}`
  }
  return kod
}

/** Tábla sorszám: legalább 2 jegy, 100+ táblánál 3. */
export function tablaSorszam(index1Based: number, tablaDb: number): string {
  const dig = tablaDb >= 100 ? 3 : 2
  return String(index1Based).padStart(dig, '0')
}

function padLen(tablaDb: number): number {
  return tablaDb >= 100 ? 3 : 2
}

/**
 * munka.nev mindkét géphez.
 * A teljes programfájl (`{nev}_{01}.xPrg`) ≤ 49 karakter — ha kell, a vevő rövidül.
 */
export function gepfajlNev(input: GepfajlNevInput): string {
  const { vevo: vevoTeljes, hhnn, rendeles } = gepfajlNevReszek(input)
  const anyag = gepfajlAnyag(
    input.anyagKod,
    input.vastagsagMm,
    input.anyagAzonositoIndex ?? 0
  )
  const v = input.valtozat && input.valtozat >= 2 ? `r${input.valtozat}` : ''
  const anyagResz = `${anyag}${v}`
  const tablaDb = Math.max(1, input.tablaDb ?? 1)
  const suffixLen = 1 + padLen(tablaDb) + EXT_XPRG.length // _01.xPrg

  let vevo = vevoTeljes || 'vevo'
  const rest = `${hhnn}_${rendeles}_${anyagResz}`
  while (vevo.length > 1 && vevo.length + 1 + rest.length + suffixLen > MAX_TELJES) {
    vevo = vevo.slice(0, -1).replace(/_+$/g, '') || 'v'
  }
  // Ha még mindig hosszú (extrém), vágjuk tovább a vevőt 1-re.
  if (vevo.length + 1 + rest.length + suffixLen > MAX_TELJES) {
    vevo = vevo.slice(0, 1) || 'v'
  }
  return `${vevo}_${rest}`
}

/** ZIP: {vevo}_{HHNN}_{rendeles}_{sigma|gabbiani} */
export function gepfajlZipNev(
  munkaNev: string,
  format: 'sigma' | 'gabbiani'
): string {
  // vevo csak a-z0-9 (ladanyisanyi); HHNN mindig 4 számjegy.
  const m = /^(.*)_(\d{4})_([a-z0-9]+)(?:_|$)/.exec(munkaNev)
  if (m) return `${m[1]}_${m[2]}_${m[3]}_${format}`
  const slug = safeFilename(munkaNev, 32)
  return `${slug}_${format}`
}

/** Terv ujjlenyomat a változat (r2…) döntéshez. */
export function gepfajlUjjlenyomat(terv: unknown, beallitas: unknown): string {
  const s = JSON.stringify({ terv, beallitas })
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `${s.length}:${(h >>> 0).toString(16)}`
}

export type GepfajlMeta = {
  /** Első letöltéskori alapnév (r nélkül). */
  alapNev: string
  /** 1 = nincs r; 2 = r2 … */
  valtozat: number
  /** Utolsó letöltéskori terv ujjlenyomat. */
  ujjlenyomat: string
}

/** r2… hozzáadása; ha a teljes fájlnév > 49, a vevő rövidül (alapNev érintetlen). */
function nevValtozattal(
  alapNev: string,
  valtozat: number,
  tablaDb = 1
): string {
  if (valtozat < 2) return alapNev
  const suffix = `r${valtozat}`
  const maxBase = MAX_TELJES - 1 - padLen(tablaDb) - EXT_XPRG.length
  const i = alapNev.indexOf('_')
  let vevo = i >= 0 ? alapNev.slice(0, i) : alapNev
  const rest = i >= 0 ? alapNev.slice(i + 1) : ''
  let out = rest ? `${vevo}_${rest}${suffix}` : `${vevo}${suffix}`
  while (out.length > maxBase && vevo.length > 1) {
    vevo = vevo.slice(0, -1)
    out = rest ? `${vevo}_${rest}${suffix}` : `${vevo}${suffix}`
  }
  return out
}

/**
 * Mentett meta + aktuális terv → munka.nev és frissítendő meta.
 * @deprecated A kiadás után használd a `resolveGepfajlNevForKiadas`-t (rN = kiadas).
 * Átütemezés nem változtatja az alapNev-et.
 */
export function resolveGepfajlExport(
  meta: GepfajlMeta | null | undefined,
  ujjlenyomat: string,
  ujAlapNev: () => string,
  tablaDb = 1
): { nev: string; meta: GepfajlMeta } {
  if (!meta?.alapNev) {
    const alapNev = ujAlapNev()
    return {
      nev: alapNev,
      meta: { alapNev, valtozat: 1, ujjlenyomat }
    }
  }
  if (meta.ujjlenyomat === ujjlenyomat) {
    return {
      nev: nevValtozattal(meta.alapNev, meta.valtozat, tablaDb),
      meta
    }
  }
  const valtozat = Math.max(2, (meta.valtozat ?? 1) + 1)
  return {
    nev: nevValtozattal(meta.alapNev, valtozat, tablaDb),
    meta: { alapNev: meta.alapNev, valtozat, ujjlenyomat }
  }
}

/**
 * Gépfájl név a kiadásszámból: 1 → jel nélkül, 2 → r2, 3 → r3.
 * Az alapNev az 1. kiadáskor rögzül; átütemezés nem változtatja.
 */
export function resolveGepfajlNevForKiadas(
  meta: GepfajlMeta | null | undefined,
  kiadas: number,
  ujAlapNev: () => string,
  tablaDb = 1
): { nev: string; meta: GepfajlMeta } {
  const n = Math.max(1, Math.floor(kiadas) || 1)
  const alapNev = meta?.alapNev?.trim() || ujAlapNev()
  return {
    nev: nevValtozattal(alapNev, n, tablaDb),
    meta: {
      alapNev,
      valtozat: n,
      ujjlenyomat: meta?.ujjlenyomat ?? `kiadas:${n}`
    }
  }
}
