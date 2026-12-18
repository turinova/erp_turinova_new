import { describe, expect, it } from 'vitest'

import type { Csoport } from '@/lib/opti/engine/szerkeszto'
import type { AnyagTerv, Darab, Tabla } from '@/lib/opti/engine/szabasterkep'
import { forditHelyben, varolistara } from '@/lib/opti/engine/szerkeszto'
import {
  anyagModosult,
  darabAlairas,
  tervAlairas,
  type TervAlairasAdat
} from '@/lib/opti/engine/terv-alairas'
import type { Hatarok } from '@/lib/opti/engine/ellenorzes'
import type { Beallitas } from '@/lib/opti/engine/szabasterkep'

const B: Beallitas = {
  hossz: 2800,
  szel: 2070,
  furesz: 4.4,
  szelezes: 20,
  hatsoSzelezes: 10,
  felsoSzelezes: 20,
  forgathato: true,
  vVagas: true
}

const H: Partial<Hatarok> = {
  maxSavMag: 900,
  maxProgramSor: 200,
  maxUjraVagas: 3,
  maxForgatas: 9
}

const d = (id: string, szel: number, mag: number): Darab => ({ id, szel, mag })

function cimke(
  id: string,
  over: Partial<TervAlairasAdat> = {}
): Record<string, TervAlairasAdat> {
  return {
    [id]: {
      hossz: over.hossz ?? 600,
      szel: over.szel ?? 400,
      el1: over.el1 ?? 'ABS',
      el1Nev: over.el1Nev ?? 'ABS 1',
      el2: over.el2 ?? '',
      el2Nev: over.el2Nev ?? '',
      megjegyzes: over.megjegyzes ?? ''
    }
  }
}

function tablaKetDarabbal(a: Darab, b: Darab): Tabla {
  return {
    savok: [
      {
        szeletek: [
          { darabok: [a] },
          { darabok: [b] }
        ]
      }
    ]
  }
}

function tervKetDarabbal(a: Darab, b: Darab): AnyagTerv {
  return { tablak: [tablaKetDarabbal(a, b)], varakozo: [] }
}

describe('tervAlairas', () => {
  it('darab kivétele: módosult; visszatéve ugyanoda: nem módosult', () => {
    const a = d('a', 600, 400)
    const b = d('b', 500, 300)
    const mentett = tervKetDarabbal(a, b)
    const adat = { ...cimke('a'), ...cimke('b', { hossz: 500, szel: 300 }) }

    const kivett = varolistara(structuredClone(mentett), 'a')
    expect(kivett.varakozo).toHaveLength(1)
    expect(
      anyagModosult({
        jelenlegi: kivett,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(true)

    // Ugyanoda: eredeti táblaszerkezet visszaállítva
    const vissza = structuredClone(mentett)
    expect(
      anyagModosult({
        jelenlegi: vissza,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(false)
  })

  it('két egyforma darab felcserélve: nem módosult', () => {
    const a = d('a', 600, 400)
    const b = d('b', 600, 400)
    const mentett = tervKetDarabbal(a, b)
    const adat = {
      ...cimke('a', { el1: 'ABS', megjegyzes: 'x' }),
      ...cimke('b', { el1: 'ABS', megjegyzes: 'x' })
    }
    const csere: AnyagTerv = {
      tablak: [tablaKetDarabbal(b, a)],
      varakozo: []
    }
    expect(tervAlairas(mentett.tablak, [], adat)).toBe(
      tervAlairas(csere.tablak, [], adat)
    )
    expect(
      anyagModosult({
        jelenlegi: csere,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(false)
  })

  it('két azonos méretű, de eltérő élzárású darab felcserélve: módosult', () => {
    const a = d('a', 600, 400)
    const b = d('b', 600, 400)
    const mentett = tervKetDarabbal(a, b)
    const adat = {
      ...cimke('a', { el1: 'ABS' }),
      ...cimke('b', { el1: 'PVC' })
    }
    const csere: AnyagTerv = {
      tablak: [tablaKetDarabbal(b, a)],
      varakozo: []
    }
    expect(tervAlairas(mentett.tablak, [], adat)).not.toBe(
      tervAlairas(csere.tablak, [], adat)
    )
    expect(
      anyagModosult({
        jelenlegi: csere,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(true)
  })

  it('darab másik sávba: módosult; Visszavonás után: nem módosult', () => {
    const a = d('a', 600, 400)
    const b = d('b', 500, 300)
    const mentett: AnyagTerv = {
      tablak: [
        {
          savok: [
            { szeletek: [{ darabok: [a] }] },
            { szeletek: [{ darabok: [b] }] }
          ]
        }
      ],
      varakozo: []
    }
    const adat = { ...cimke('a'), ...cimke('b', { hossz: 500, szel: 300 }) }
    const athelyezve: AnyagTerv = {
      tablak: [
        {
          savok: [
            {
              szeletek: [{ darabok: [a] }, { darabok: [b] }]
            }
          ]
        }
      ],
      varakozo: []
    }
    expect(
      anyagModosult({
        jelenlegi: athelyezve,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(true)

    // „Visszavonás”: vissza a mentett állapotra
    expect(
      anyagModosult({
        jelenlegi: mentett,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(false)
  })

  it('forgatás, majd visszaforgatás: nem módosult', () => {
    const a = d('a', 600, 400)
    const b = d('b', 500, 300)
    const mentett = tervKetDarabbal(a, b)
    const adat = { ...cimke('a'), ...cimke('b', { hossz: 500, szel: 300 }) }

    const f1 = forditHelyben(structuredClone(mentett), 'a', B, H)
    expect(typeof f1).not.toBe('string')
    const forgatott = f1 as AnyagTerv
    expect(
      anyagModosult({
        jelenlegi: forgatott,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(true)

    const f2 = forditHelyben(forgatott, 'a', B, H)
    expect(typeof f2).not.toBe('string')
    const vissza = f2 as AnyagTerv
    expect(
      anyagModosult({
        jelenlegi: vissza,
        mentett,
        csoportokJelen: [],
        csoportokMentett: [],
        adatJelen: adat,
        adatMentett: adat,
        beallitasJelen: B,
        beallitasMentett: B
      })
    ).toBe(false)
  })

  it('egyforma darabok csoportban felcserélve: nem módosult', () => {
    const a = d('a', 600, 400)
    const b = d('b', 600, 400)
    const mentett = tervKetDarabbal(a, b)
    const adat = {
      ...cimke('a', { el1: 'ABS' }),
      ...cimke('b', { el1: 'ABS' })
    }
    const g1: Csoport[] = [
      { id: 'g1', irany: 'mellett', darabok: [a, b] }
    ]
    const csere = tervKetDarabbal(b, a)
    const g2: Csoport[] = [
      { id: 'g1', irany: 'mellett', darabok: [b, a] }
    ]
    expect(tervAlairas(mentett.tablak, g1, adat)).toBe(
      tervAlairas(csere.tablak, g2, adat)
    )
  })

  it('darabAlairas id nélkül: két id ugyanazzal a tartalommal egyezik', () => {
    const adatA = cimke('x', { el1: 'ABS', megjegyzes: 'q' })
    const adatB = cimke('y', { el1: 'ABS', megjegyzes: 'q' })
    expect(darabAlairas(d('x', 600, 400), adatA)).toBe(
      darabAlairas(d('y', 600, 400), adatB)
    )
  })
})
