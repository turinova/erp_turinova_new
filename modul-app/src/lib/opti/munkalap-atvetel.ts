/**
 * Vevői munkalap átvételi blokk: a cégadatok nyomtatott alakja.
 * A munkalap HTML kész szöveget kap, adatbázist nem olvas.
 */

import type { TenantCompanyRow, TenantOpeningHours } from '@/lib/company/queries'
import { groupWeek, type DayKey, type OpeningHours } from '@/lib/opening-hours'

export type MunkalapAtvetel = {
  nev?: string
  cim?: string
  nyitvatartas?: string
  nyitvatartasMegjegyzes?: string
  telefon?: string
  email?: string
  web?: string
}

const NAP_ROVID: Record<DayKey, string> = {
  mon: 'H',
  tue: 'K',
  wed: 'Sze',
  thu: 'Cs',
  fri: 'P',
  sat: 'Szo',
  sun: 'V'
}

function tiszta(value: string | null | undefined): string {
  return (value ?? '').trim()
}

/** `6000 Kecskemét, Mindszenti Krt. 10.` — a tárolt részek, átírás nélkül. */
export function munkalapCegCim(company: {
  postal_code?: string | null
  city?: string | null
  address?: string | null
}): string {
  const hely = [tiszta(company.postal_code), tiszta(company.city)]
    .filter(Boolean)
    .join(' ')
  const utca = tiszta(company.address)
  return [hely, utca].filter(Boolean).join(', ')
}

/** Nyomtatott web: `https://www.hirosablak.hu` → `hirosablak.hu`. */
export function munkalapWebFelirat(website: string | null | undefined): string {
  return tiszta(website)
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '')
}

function napFelirat(days: DayKey[]): string {
  const first = NAP_ROVID[days[0]!]
  const last = NAP_ROVID[days[days.length - 1]!]
  if (days.length === 1) return first
  if (days.length === 2) return `${first}, ${last}`
  return `${first}–${last}`
}

/** `H–P 8:00–17:00, Szo 8:00–12:00`. Zárt nap kimarad. */
export function munkalapNyitvatartasFelirat(
  hours: OpeningHours | null | undefined
): string {
  if (!hours) return ''
  return groupWeek(hours)
    .filter((row) => row.text !== 'Zárva')
    .map((row) => `${napFelirat(row.days)} ${row.text}`)
    .join(', ')
}

export function munkalapAtvetelFromCompany(
  company: Pick<
    TenantCompanyRow,
    | 'name'
    | 'postal_code'
    | 'city'
    | 'address'
    | 'phone_number'
    | 'email'
    | 'website'
  > | null,
  opening: Pick<TenantOpeningHours, 'hours' | 'note'> | null
): MunkalapAtvetel | undefined {
  if (!company) return undefined
  const atvetel: MunkalapAtvetel = {
    nev: tiszta(company.name) || undefined,
    cim: munkalapCegCim(company) || undefined,
    nyitvatartas: munkalapNyitvatartasFelirat(opening?.hours) || undefined,
    nyitvatartasMegjegyzes: tiszta(opening?.note) || undefined,
    telefon: tiszta(company.phone_number) || undefined,
    email: tiszta(company.email) || undefined,
    web: munkalapWebFelirat(company.website) || undefined
  }
  return Object.values(atvetel).some(Boolean) ? atvetel : undefined
}