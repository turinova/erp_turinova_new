import { describe, expect, it } from 'vitest'
import { normalizeOpeningHours } from '@/lib/opening-hours'
import {
  munkalapAtvetelFromCompany,
  munkalapCegCim,
  munkalapNyitvatartasFelirat,
  munkalapWebFelirat
} from './munkalap-atvetel'

const hours = normalizeOpeningHours({
  mon: [{ from: '08:00', to: '17:00' }],
  tue: [{ from: '08:00', to: '17:00' }],
  wed: [{ from: '08:00', to: '17:00' }],
  thu: [{ from: '08:00', to: '17:00' }],
  fri: [{ from: '08:00', to: '17:00' }],
  sat: [{ from: '08:00', to: '12:00' }],
  sun: []
})

describe('munkalap átvétel', () => {
  it('a cím a tárolt részekből áll', () => {
    expect(
      munkalapCegCim({
        postal_code: '6000',
        city: 'Kecskemét',
        address: 'Mindszenti Krt. 10.'
      })
    ).toBe('6000 Kecskemét, Mindszenti Krt. 10.')
  })

  it('a web nyomtatott alakja protokoll és www nélkül', () => {
    expect(munkalapWebFelirat('https://www.hirosablak.hu')).toBe('hirosablak.hu')
  })

  it('a nyitvatartás összevonja a azonos napokat, a zárt nap kimarad', () => {
    expect(munkalapNyitvatartasFelirat(hours)).toBe(
      'H–P 8:00–17:00, Szo 8:00–12:00'
    )
  })

  it('üres cégadatból nincs blokk', () => {
    expect(munkalapAtvetelFromCompany(null, null)).toBeUndefined()
  })

  it('a cégadat mezői a blokkba kerülnek', () => {
    expect(
      munkalapAtvetelFromCompany(
        {
          name: 'Hírös-Ablak Kft.',
          postal_code: '6000',
          city: 'Kecskemét',
          address: 'Mindszenti Krt. 10.',
          phone_number: '+36 30 999 2800',
          email: 'hirosablak@hirosablak.hu',
          website: 'https://www.hirosablak.hu'
        },
        { hours, note: null }
      )
    ).toEqual({
      nev: 'Hírös-Ablak Kft.',
      cim: '6000 Kecskemét, Mindszenti Krt. 10.',
      nyitvatartas: 'H–P 8:00–17:00, Szo 8:00–12:00',
      nyitvatartasMegjegyzes: undefined,
      telefon: '+36 30 999 2800',
      email: 'hirosablak@hirosablak.hu',
      web: 'hirosablak.hu'
    })
  })
})
