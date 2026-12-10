import type { SupabaseClient } from '@supabase/supabase-js'

import type { SupplierColorKey } from '@/lib/suppliers/color'
import type { OrderChannelType } from '@/lib/suppliers/order-channels'
import type { SupplierCurrency } from '@/lib/suppliers/parse'

export type FreeSupplierSeed = {
  name: string
  email: string
  phone: string
  website: string
  taxNumber: string | null
  euVatNumber: string | null
  companyRegNumber: string | null
  iban: string
  bic: string
  accountHolder: string
  notes: string
  color: SupplierColorKey
  currency: SupplierCurrency
  paymentTermsDays: number
  emailPoIntroHtml: string
  addresses: Array<{
    label: string
    addressType: 'billing' | 'shipping' | 'other'
    country: string
    postalCode: string
    city: string
    street: string
    houseNumber: string
    isDefault: boolean
  }>
  contacts: Array<{
    name: string
    email: string
    phone: string
    isPrimary: boolean
    note: string | null
  }>
  orderChannels: Array<{
    channelType: OrderChannelType
    name: string | null
    urlTemplate: string | null
    description: string | null
    isDefault: boolean
  }>
}

/** Ingyenes alap beszállítók — játékos, komplett kitöltés (HU + EU + UK). */
export const FREE_DEFAULT_SUPPLIERS: readonly FreeSupplierSeed[] = [
  {
    name: 'Cölöp & Csavar Nagyker Kft.',
    email: 'rendeles@colopcsavar.example',
    phone: '+36 76 555 0101',
    website: 'https://colopcsavar.example',
    taxNumber: '24111222-2-03',
    euVatNumber: 'HU24111222',
    companyRegNumber: '03-09-555111',
    iban: 'HU42 1177 3016 1111 1018 0000 0001',
    bic: 'OTPVHUHB',
    accountHolder: 'Cölöp & Csavar Nagyker Kft.',
    notes: 'Barkács nagyker — másnapi Kecskemét környéki fuvar.',
    color: 'amber',
    currency: 'HUF',
    paymentTermsDays: 8,
    emailPoIntroHtml:
      '<p>Kedves Cölöp & Csavar csapat!</p><p>Kérjük az alábbi tételeket a következő szállítással.</p>',
    addresses: [
      {
        label: 'Számlázási',
        addressType: 'billing',
        country: 'HU',
        postalCode: '6000',
        city: 'Kecskemét',
        street: 'Ipari park',
        houseNumber: '4.',
        isDefault: true
      },
      {
        label: 'Telep',
        addressType: 'shipping',
        country: 'HU',
        postalCode: '6000',
        city: 'Kecskemét',
        street: 'Rakodó út',
        houseNumber: '2.',
        isDefault: false
      }
    ],
    contacts: [
      {
        name: 'Nagy Réka',
        email: 'reka@colopcsavar.example',
        phone: '+36 30 555 0101',
        isPrimary: true,
        note: 'Rendelésfelvétel'
      }
    ],
    orderChannels: [
      {
        channelType: 'email',
        name: 'Rendelés e-mail',
        urlTemplate: null,
        description: 'rendeles@colopcsavar.example',
        isDefault: true
      },
      {
        channelType: 'phone',
        name: 'Diszpécser',
        urlTemplate: null,
        description: '+36 76 555 0101',
        isDefault: false
      }
    ]
  },
  {
    name: 'Polcpartnerek Zrt.',
    email: 'vasarlas@polcpartnerek.example',
    phone: '+36 1 555 0202',
    website: 'https://polcpartnerek.example',
    taxNumber: '13222333-2-41',
    euVatNumber: 'HU13222333',
    companyRegNumber: '01-10-666222',
    iban: 'HU31 1030 0002 2222 0000 0000 0002',
    bic: 'MKKBHUHB',
    accountHolder: 'Polcpartnerek Zrt.',
    notes: 'Polc- és bútoralkatrész — hétfői gyűjtőfuvar.',
    color: 'teal',
    currency: 'HUF',
    paymentTermsDays: 15,
    emailPoIntroHtml:
      '<p>Kedves Polcpartnerek!</p><p>Kérjük az alábbi rendelés visszaigazolását.</p>',
    addresses: [
      {
        label: 'Székhely',
        addressType: 'billing',
        country: 'HU',
        postalCode: '1103',
        city: 'Budapest',
        street: 'Gyömrői út',
        houseNumber: '128.',
        isDefault: true
      }
    ],
    contacts: [
      {
        name: 'Kiss Márton',
        email: 'marton@polcpartnerek.example',
        phone: '+36 20 555 0202',
        isPrimary: true,
        note: 'Key account'
      }
    ],
    orderChannels: [
      {
        channelType: 'email',
        name: null,
        urlTemplate: null,
        description: null,
        isDefault: true
      },
      {
        channelType: 'internet',
        name: 'B2B webshop',
        urlTemplate: 'https://polcpartnerek.example/b2b?sku={sku}',
        description: 'Bejelentkezés után',
        isDefault: false
      }
    ]
  },
  {
    name: 'Alföldi Dobozdémon Bt.',
    email: 'hello@alfoldidoboz.example',
    phone: '+36 62 555 0303',
    website: 'https://alfoldidoboz.example',
    taxNumber: '25333444-1-06',
    euVatNumber: 'HU25333444',
    companyRegNumber: '06-06-777333',
    iban: 'HU91 1177 3400 3333 0000 0000 0003',
    bic: 'OTPVHUHB',
    accountHolder: 'Alföldi Dobozdémon Bt.',
    notes: 'Csomagolóanyag — készpénzes átvétel is OK.',
    color: 'orange',
    currency: 'HUF',
    paymentTermsDays: 0,
    emailPoIntroHtml:
      '<p>Szia Dobozdémon!</p><p>Kérjük ezeket a dobozokat / tekercseket.</p>',
    addresses: [
      {
        label: 'Telephely',
        addressType: 'billing',
        country: 'HU',
        postalCode: '6724',
        city: 'Szeged',
        street: 'Kossuth Lajos sgt.',
        houseNumber: '55.',
        isDefault: true
      }
    ],
    contacts: [
      {
        name: 'Szabó Luca',
        email: 'luca@alfoldidoboz.example',
        phone: '+36 70 555 0303',
        isPrimary: true,
        note: null
      }
    ],
    orderChannels: [
      {
        channelType: 'email',
        name: null,
        urlTemplate: null,
        description: null,
        isDefault: true
      },
      {
        channelType: 'in_person',
        name: 'Átvétel a telepen',
        urlTemplate: null,
        description: 'H–P 8–16',
        isDefault: false
      }
    ]
  },
  {
    name: 'Meterland Liefer GmbH',
    email: 'orders@meterland.example',
    phone: '+43 1 555 0404',
    website: 'https://meterland.example',
    taxNumber: null,
    euVatNumber: 'ATU12345678',
    companyRegNumber: 'FN 123456 a',
    iban: 'AT61 1904 3002 3457 3201',
    bic: 'BKAUATWW',
    accountHolder: 'Meterland Liefer GmbH',
    notes: 'Osztrák méteráru — EUR, 30 napos átutalás.',
    color: 'blue',
    currency: 'EUR',
    paymentTermsDays: 30,
    emailPoIntroHtml:
      '<p>Guten Tag Meterland,</p><p>bitte liefern Sie die folgenden Positionen.</p>',
    addresses: [
      {
        label: 'Rechnung',
        addressType: 'billing',
        country: 'AT',
        postalCode: '1030',
        city: 'Wien',
        street: 'Erdbergstraße',
        houseNumber: '90',
        isDefault: true
      },
      {
        label: 'Lager',
        addressType: 'shipping',
        country: 'AT',
        postalCode: '1230',
        city: 'Wien',
        street: 'Liesingtalstraße',
        houseNumber: '12',
        isDefault: false
      }
    ],
    contacts: [
      {
        name: 'Anna Huber',
        email: 'anna.huber@meterland.example',
        phone: '+43 664 555 0404',
        isPrimary: true,
        note: 'Export HU'
      }
    ],
    orderChannels: [
      {
        channelType: 'email',
        name: 'Export desk',
        urlTemplate: null,
        description: null,
        isDefault: true
      }
    ]
  },
  {
    name: 'Tablakrol Sp. z o.o.',
    email: 'zamowienia@tablakrol.example',
    phone: '+48 12 555 0505',
    website: 'https://tablakrol.example',
    taxNumber: null,
    euVatNumber: 'PL5250000001',
    companyRegNumber: 'KRS 0000555000',
    iban: 'PL61 1090 1014 0000 0712 1981 2874',
    bic: 'WBKPPLPP',
    accountHolder: 'Tablakrol Sp. z o.o.',
    notes: 'Lengyel tábla / panel — EUR, 21 nap.',
    color: 'violet',
    currency: 'EUR',
    paymentTermsDays: 21,
    emailPoIntroHtml:
      '<p>Dzień dobry Tablakrol,</p><p>prosimy o realizację poniższego zamówienia.</p>',
    addresses: [
      {
        label: 'Biuro',
        addressType: 'billing',
        country: 'PL',
        postalCode: '30-001',
        city: 'Kraków',
        street: 'ul. Długa',
        houseNumber: '15',
        isDefault: true
      }
    ],
    contacts: [
      {
        name: 'Piotr Nowak',
        email: 'piotr@tablakrol.example',
        phone: '+48 600 555 0505',
        isPrimary: true,
        note: 'B2B HU'
      }
    ],
    orderChannels: [
      {
        channelType: 'email',
        name: null,
        urlTemplate: null,
        description: null,
        isDefault: true
      },
      {
        channelType: 'internet',
        name: 'Panel shop',
        urlTemplate: 'https://tablakrol.example/shop?q={sku}',
        description: null,
        isDefault: false
      }
    ]
  },
  {
    name: 'Boxdemon Supplies Ltd.',
    email: 'procurement@boxdemon.example',
    phone: '+44 20 7946 0606',
    website: 'https://boxdemon.example',
    taxNumber: null,
    euVatNumber: 'GB123456789',
    companyRegNumber: '12345678',
    iban: 'GB29 NWBK 6016 1331 9268 19',
    bic: 'NWBKGB2L',
    accountHolder: 'Boxdemon Supplies Ltd.',
    notes: 'UK csomagolás-nagyker — EUR számlázás, EU raktár BE.',
    color: 'rose',
    currency: 'EUR',
    paymentTermsDays: 30,
    emailPoIntroHtml:
      '<p>Hello Boxdemon,</p><p>Please fulfil the purchase order below.</p>',
    addresses: [
      {
        label: 'Registered office',
        addressType: 'billing',
        country: 'GB',
        postalCode: 'EC2A 4BX',
        city: 'London',
        street: 'Scrutton Street',
        houseNumber: '14',
        isDefault: true
      },
      {
        label: 'EU warehouse',
        addressType: 'shipping',
        country: 'BE',
        postalCode: '2000',
        city: 'Antwerpen',
        street: 'Havenlaan',
        houseNumber: '86',
        isDefault: false
      }
    ],
    contacts: [
      {
        name: 'James Reed',
        email: 'james.reed@boxdemon.example',
        phone: '+44 7700 555606',
        isPrimary: true,
        note: 'EU sales'
      }
    ],
    orderChannels: [
      {
        channelType: 'email',
        name: 'Procurement',
        urlTemplate: null,
        description: null,
        isDefault: true
      },
      {
        channelType: 'phone',
        name: 'UK desk',
        urlTemplate: null,
        description: '+44 20 7946 0606',
        isDefault: false
      }
    ]
  }
] as const

/** Ingyenes tenant beszállító seed (service role). */
export async function seedFreeSuppliers(
  admin: SupabaseClient,
  tenantId: string,
  taxRateId: string,
  paymentMethodId: string | null
): Promise<void> {
  for (const s of FREE_DEFAULT_SUPPLIERS) {
    const { data: existing } = await admin
      .from('suppliers')
      .select('id')
      .eq('tenant_id', tenantId)
      .ilike('name', s.name)
      .is('deleted_at', null)
      .maybeSingle()
    if (existing) continue

    const { data: row, error } = await admin
      .from('suppliers')
      .insert({
        tenant_id: tenantId,
        name: s.name,
        email: s.email,
        phone: s.phone,
        website: s.website,
        tax_number: s.taxNumber,
        eu_vat_number: s.euVatNumber,
        company_reg_number: s.companyRegNumber,
        iban: s.iban,
        bic: s.bic,
        account_holder: s.accountHolder,
        notes: s.notes,
        color: s.color,
        email_po_intro_html: s.emailPoIntroHtml,
        status: 'active',
        price_watch: false,
        default_currency: s.currency,
        default_tax_rate_id: taxRateId,
        default_payment_method_id: paymentMethodId,
        default_payment_terms_days: s.paymentTermsDays
      })
      .select('id')
      .single()

    if (error || !row) {
      throw new Error(error?.message ?? `Beszállító seed sikertelen: ${s.name}`)
    }

    const { error: addrErr } = await admin.from('supplier_addresses').insert(
      s.addresses.map((a) => ({
        tenant_id: tenantId,
        supplier_id: row.id,
        label: a.label,
        address_type: a.addressType,
        country: a.country,
        postal_code: a.postalCode,
        city: a.city,
        street: a.street,
        house_number: a.houseNumber,
        is_default: a.isDefault
      }))
    )
    if (addrErr) throw new Error(addrErr.message)

    const { error: contactErr } = await admin.from('supplier_contacts').insert(
      s.contacts.map((c) => ({
        tenant_id: tenantId,
        supplier_id: row.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        is_primary: c.isPrimary,
        note: c.note
      }))
    )
    if (contactErr) throw new Error(contactErr.message)

    const { error: chErr } = await admin.from('supplier_order_channels').insert(
      s.orderChannels.map((c) => ({
        tenant_id: tenantId,
        supplier_id: row.id,
        channel_type: c.channelType,
        name: c.name,
        url_template: c.urlTemplate,
        description: c.description,
        is_default: c.isDefault
      }))
    )
    if (chErr) throw new Error(chErr.message)
  }
}
