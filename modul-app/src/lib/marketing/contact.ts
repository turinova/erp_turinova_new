import {
  SUPPORT_EMAIL,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_E164
} from '@/lib/marketing/pricing'

/**
 * Platform szolgáltató (SaaS) — Mező Dávid EV.
 * Teljes jogi adat: `/impresszum`. Adószám / nyilvántartási szám pótlásig null.
 * Tenant (pl. Hírös-Ablak) ≠ szolgáltató.
 */
export const COMPANY_LEGAL = {
  name: 'Mező Dávid egyéni vállalkozó',
  shortName: 'Mező Dávid EV',
  /** Üzleti / levelezési cím — EV székhely; adószám külön. */
  address: '6000 Kecskemét, Mindszenti krt. 10.',
  /** EV adószám — pótlás szükséges (ne a Kft. 11421386). */
  taxNumber: null as string | null,
  /** EV nyilvántartási szám (ha van); Kft. cégjegyzék nem. */
  registrationNumber: null as string | null,
  web: 'https://turinova.hu'
} as const

export const SALES_CONTACT = {
  name: 'Mező Dávid',
  phoneDisplay: SUPPORT_PHONE_DISPLAY,
  phoneE164: SUPPORT_PHONE_E164,
  email: SUPPORT_EMAIL
} as const
