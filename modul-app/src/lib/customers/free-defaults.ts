import type { SupabaseClient } from '@supabase/supabase-js'

export type FreeCustomerSeed = {
  name: string
  email: string
  mobile: string
  billingName: string
  billingCountry: string
  billingCity: string
  billingPostalCode: string
  billingStreet: string
  billingHouseNumber: string
  billingTaxNumber: string | null
  billingCompanyRegNumber: string | null
  isFavorite: boolean
}

/** Ingyenes alap ügyfelek — játékos, kitöltött számlázás. SMS / review default off. */
export const FREE_DEFAULT_CUSTOMERS: readonly FreeCustomerSeed[] = [
  {
    name: 'Kovács Éva',
    email: 'eva.kovacs@example.hu',
    mobile: '+36 30 555 1001',
    billingName: 'Kovács Éva',
    billingCountry: 'Magyarország',
    billingCity: 'Kecskemét',
    billingPostalCode: '6000',
    billingStreet: 'Szabadság tér',
    billingHouseNumber: '3.',
    billingTaxNumber: null,
    billingCompanyRegNumber: null,
    isFavorite: true
  },
  {
    name: 'Asztalos Műhely Bt.',
    email: 'info@asztalosmuhely.example',
    mobile: '+36 20 555 1002',
    billingName: 'Asztalos Műhely Bt.',
    billingCountry: 'Magyarország',
    billingCity: 'Budapest',
    billingPostalCode: '1117',
    billingStreet: 'Budafoki út',
    billingHouseNumber: '12.',
    billingTaxNumber: '12345678-2-43',
    billingCompanyRegNumber: '01-06-555111',
    isFavorite: false
  },
  {
    name: 'Nagy Péter',
    email: 'nagy.peter@example.hu',
    mobile: '+36 70 555 1003',
    billingName: 'Nagy Péter',
    billingCountry: 'Magyarország',
    billingCity: 'Szeged',
    billingPostalCode: '6720',
    billingStreet: 'Kárász utca',
    billingHouseNumber: '5.',
    billingTaxNumber: null,
    billingCompanyRegNumber: null,
    isFavorite: false
  },
  {
    name: 'Bútorvarázs Kft.',
    email: 'rendeles@butorvarazs.example',
    mobile: '+36 30 555 1004',
    billingName: 'Bútorvarázs Kft.',
    billingCountry: 'Magyarország',
    billingCity: 'Debrecen',
    billingPostalCode: '4025',
    billingStreet: 'Piac utca',
    billingHouseNumber: '18.',
    billingTaxNumber: '24111222-2-09',
    billingCompanyRegNumber: '09-09-555222',
    isFavorite: true
  },
  {
    name: 'Szabó Kata',
    email: 'kata.szabo@example.hu',
    mobile: '+36 20 555 1005',
    billingName: 'Szabó Kata',
    billingCountry: 'Magyarország',
    billingCity: 'Kecskemét',
    billingPostalCode: '6000',
    billingStreet: 'Forrás utca',
    billingHouseNumber: '8.',
    billingTaxNumber: null,
    billingCompanyRegNumber: null,
    isFavorite: false
  },
  {
    name: 'Fiókkirály Bt.',
    email: 'hello@fiokkiraly.example',
    mobile: '+36 70 555 1006',
    billingName: 'Fiókkirály Bt.',
    billingCountry: 'Magyarország',
    billingCity: 'Győr',
    billingPostalCode: '9021',
    billingStreet: 'Baross Gábor út',
    billingHouseNumber: '21.',
    billingTaxNumber: '13579135-1-08',
    billingCompanyRegNumber: '08-06-555333',
    isFavorite: false
  }
] as const

/** Ingyenes tenant ügyfél seed (service role). */
export async function seedFreeCustomers(
  admin: SupabaseClient,
  tenantId: string
): Promise<void> {
  for (const c of FREE_DEFAULT_CUSTOMERS) {
    const { data: existing } = await admin
      .from('customers')
      .select('id')
      .eq('tenant_id', tenantId)
      .ilike('name', c.name)
      .is('deleted_at', null)
      .maybeSingle()
    if (existing) continue

    const { error } = await admin.from('customers').insert({
      tenant_id: tenantId,
      name: c.name,
      email: c.email,
      mobile: c.mobile,
      sms_notification: false,
      review_sms_consent: false,
      review_sms_consent_at: null,
      is_favorite: c.isFavorite,
      billing_name: c.billingName,
      billing_country: c.billingCountry,
      billing_city: c.billingCity,
      billing_postal_code: c.billingPostalCode,
      billing_street: c.billingStreet,
      billing_house_number: c.billingHouseNumber,
      billing_tax_number: c.billingTaxNumber,
      billing_company_reg_number: c.billingCompanyRegNumber
    })

    if (error) {
      throw new Error(error.message ?? `Ügyfél seed sikertelen: ${c.name}`)
    }
  }
}
