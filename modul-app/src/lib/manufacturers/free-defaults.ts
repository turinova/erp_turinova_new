export type FreeManufacturerSeed = {
  name: string
  legalName: string
  postalAddress: string
  email: string
  website: string
  /** EU-n kívüli gyártónál kötelező GPSR felelős. */
  euRepName?: string
  euRepAddress?: string
  euRepEmail?: string
}

/**
 * Ingyenes alap gyártók — játékos placeholder márkák, kitöltött GPSR.
 * Mix: belföldi HU + EU külföldi + EU-n kívüli (EU felelőssel).
 */
export const FREE_DEFAULT_MANUFACTURERS: readonly FreeManufacturerSeed[] = [
  {
    name: 'Varázsgyár',
    legalName: 'Varázsgyár Kereskedelmi Kft.',
    postalAddress: '6000 Kecskemét, Forrás utca 12.',
    email: 'hello@varazsgyar.example',
    website: 'https://varazsgyar.example'
  },
  {
    name: 'Csavarkirály',
    legalName: 'Csavarkirály Zrt.',
    postalAddress: '1103 Budapest, Gyömrői út 48.',
    email: 'ugyfel@csavarkiraly.example',
    website: 'https://csavarkiraly.example'
  },
  {
    name: 'Polcmester',
    legalName: 'Polcmester Bt.',
    postalAddress: '6722 Szeged, Tisza Lajos krt. 21.',
    email: 'info@polcmester.example',
    website: 'https://polcmester.example'
  },
  {
    name: 'Méterország',
    legalName: 'Meterland GmbH',
    postalAddress: '1030 Wien, Erdbergstraße 90, Österreich',
    email: 'office@meterland.example',
    website: 'https://meterland.example'
  },
  {
    name: 'Táblakirály',
    legalName: 'Tablakrol Sp. z o.o.',
    postalAddress: '30-001 Kraków, ul. Długa 15, Polska',
    email: 'kontakt@tablakrol.example',
    website: 'https://tablakrol.example'
  },
  {
    name: 'Dobozdémon',
    legalName: 'Boxdemon Ltd.',
    postalAddress: 'EC2A 4BX London, 14 Scrutton Street, United Kingdom',
    email: 'sales@boxdemon.example',
    website: 'https://boxdemon.example',
    euRepName: 'EU Felelős Hungary Kft.',
    euRepAddress: '1051 Budapest, József nádor tér 5.',
    euRepEmail: 'eu-rep@boxdemon.example'
  },
  {
    name: 'Szögdragon',
    legalName: 'Nail Dragon Co., Ltd.',
    postalAddress: 'Ningbo, Yinzhou District, No. 88 Workshop Rd, China',
    email: 'export@naildragon.example',
    website: 'https://naildragon.example',
    euRepName: 'EU Felelős Hungary Kft.',
    euRepAddress: '1051 Budapest, József nádor tér 5.',
    euRepEmail: 'eu-rep@naildragon.example'
  }
] as const
