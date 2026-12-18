/**
 * Tartalom-alapú tervaláírás — azonosító nélkül.
 * Két egyforma darab felcserélése ugyanazt adja; élzárás / hely / forgatás eltérését nem.
 */

import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { AnyagTerv, Beallitas, Darab, Tabla } from '@/lib/opti/engine/szabasterkep'
import type { DarabAdat } from '@/lib/opti/engine/savos-kimenet'
import type { SavosPlanMaterialOverride } from '@/lib/opti/build-optimize-request'
import { stableStringify } from '@/lib/opti/cutting-plan-hash'

/** Címkemezők az aláíráshoz (id nélkül). */
export type TervAlairasAdat = Pick<
  DarabAdat,
  'hossz' | 'szel' | 'el1' | 'el1Nev' | 'el2' | 'el2Nev' | 'megjegyzes'
>

/** 0,1 mm-re kerekít. */
export function kerekit01(n: number): number {
  return Math.round(n * 10) / 10
}

function cimkeResz(a: TervAlairasAdat | DarabAdat | undefined): string {
  if (!a) return ',,,,,,,'
  return [
    kerekit01(Number(a.hossz) || 0),
    kerekit01(Number(a.szel) || 0),
    a.el1 ?? '',
    a.el1Nev ?? '',
    a.el2 ?? '',
    a.el2Nev ?? '',
    a.megjegyzes ?? ''
  ].join(',')
}

/** Egy darab tartalma: méret a rajzon + címkeadat. Azonosító nélkül. */
export function darabAlairas(
  d: Pick<Darab, 'szel' | 'mag' | 'id'>,
  adat?: Record<string, TervAlairasAdat | DarabAdat>
): string {
  return `${kerekit01(d.szel)}x${kerekit01(d.mag)}:${cimkeResz(adat?.[d.id])}`
}

function tablaUres(t: Tabla): boolean {
  return !t.savok.some((s) =>
    s.szeletek.some((z) => z.darabok.length > 0)
  )
}

function darabHelye(
  tablak: Tabla[],
  id: string
): { tabla: number; sav: number; szelet: number; darab: number } | null {
  for (let ti = 0; ti < tablak.length; ti++) {
    const t = tablak[ti]!
    for (let si = 0; si < t.savok.length; si++) {
      const sav = t.savok[si]!
      for (let zi = 0; zi < sav.szeletek.length; zi++) {
        const z = sav.szeletek[zi]!
        for (let di = 0; di < z.darabok.length; di++) {
          if (z.darabok[di]!.id === id) {
            return { tabla: ti, sav: si, szelet: zi, darab: di }
          }
        }
      }
    }
  }
  return null
}

/**
 * Tervaláírás: táblánként allo + sávok → oszlopok → darabok (méret+címke),
 * üres táblák nélkül; csoportok: irány + tagok helye tartalommal, id nélkül.
 */
export function tervAlairas(
  tablak: Tabla[],
  csoportok: Csoport[],
  adat?: Record<string, TervAlairasAdat | DarabAdat>
): string {
  const boardParts: string[] = []
  for (const t of tablak) {
    if (tablaUres(t)) continue
    const savok = t.savok
      .map((s) =>
        s.szeletek
          .map((z) => z.darabok.map((d) => darabAlairas(d, adat)).join(','))
          .join(';')
      )
      .join('/')
    boardParts.push(`${t.allo ? 'A' : 'F'}:${savok}`)
  }

  const csoportParts = csoportok
    .map((c) => {
      const tags = c.darabok
        .map((d) => {
          const hely = darabHelye(tablak, d.id)
          const tartalom = darabAlairas(d, adat)
          if (!hely) return `W:${tartalom}`
          return `${hely.tabla}.${hely.sav}.${hely.szelet}.${hely.darab}:${tartalom}`
        })
        .sort()
      return `${c.irany}|${tags.join('+')}`
    })
    .sort()

  return `${boardParts.join('#')}||${csoportParts.join('&')}`
}

export type AnyagModosultInput = {
  jelenlegi: AnyagTerv
  mentett: AnyagTerv
  csoportokJelen: Csoport[]
  csoportokMentett: Csoport[]
  adatJelen?: Record<string, TervAlairasAdat | DarabAdat>
  adatMentett?: Record<string, TervAlairasAdat | DarabAdat>
  savosJelen?: SavosPlanMaterialOverride | null
  savosMentett?: SavosPlanMaterialOverride | null
  /** Táblaméret + szálirány (forgathato === false → szálas). */
  beallitasJelen: Pick<Beallitas, 'hossz' | 'szel' | 'forgathato'>
  beallitasMentett: Pick<Beallitas, 'hossz' | 'szel' | 'forgathato'>
}

/** Anyagonként: várakozó / terv / savos / méret / szál eltér-e a mentettől. */
export function anyagModosult(input: AnyagModosultInput): boolean {
  if (input.jelenlegi.varakozo.length > 0) return true
  if (
    tervAlairas(
      input.jelenlegi.tablak,
      input.csoportokJelen,
      input.adatJelen
    ) !==
    tervAlairas(
      input.mentett.tablak,
      input.csoportokMentett,
      input.adatMentett
    )
  ) {
    return true
  }
  if (
    stableStringify(input.savosJelen ?? null) !==
    stableStringify(input.savosMentett ?? null)
  ) {
    return true
  }
  const bj = input.beallitasJelen
  const bm = input.beallitasMentett
  if (
    kerekit01(bj.hossz) !== kerekit01(bm.hossz) ||
    kerekit01(bj.szel) !== kerekit01(bm.szel) ||
    Boolean(bj.forgathato) !== Boolean(bm.forgathato)
  ) {
    return true
  }
  return false
}

/** Kihagy lista összehasonlítás (sorrend független). */
export function kihagyModosult(
  jelen: string[] | undefined,
  mentett: string[] | undefined
): boolean {
  const a = [...(jelen ?? [])].sort().join('\0')
  const b = [...(mentett ?? [])].sort().join('\0')
  return a !== b
}
