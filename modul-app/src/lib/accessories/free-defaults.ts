import { readFile, stat } from 'fs/promises'
import path from 'path'

import type { SupabaseClient } from '@supabase/supabase-js'

import { buildEan13 } from '@/lib/barcodes/ean13'
import { TENANT_MEDIA_BUCKET } from '@/lib/media/types'

const FREE_SEED_DIR = path.join(process.cwd(), 'public/images/free-seed')

/** Gyártói demó EAN — érvényes check digit; nem ütközik a régi 59901234560xx seeddel. */
function freeSupplierEan(n: number): string {
  return buildEan13(`5999888120${String(n).padStart(2, '0')}`)
}

/** Belső demó EAN (prefix 200) — érvényes; nem ütközik a régi 20000000000x seeddel. */
function freeInternalEan(n: number): string {
  return buildEan13(`2000000010${String(n).padStart(2, '0')}`)
}

export type FreeAccessorySeed = {
  name: string
  sku: string
  barcode: string
  barcodeInternal: string
  manufacturerName: string
  supplierName: string
  unitShortform: string
  priceNet: number
  priceGross: number
  purchasePriceNet: number
  marginFactor: number
  /** Fájl a `public/images/free-seed/` mappában. */
  imageFile: string
}

/**
 * Ingyenes alap termékek — játékos, komplett kitöltés
 * (gyártó + beszállító + egység + ÁFA 27% árak).
 * Vonalkódok: érvényes EAN-13 (címke + A4 előnézet).
 */
export const FREE_DEFAULT_ACCESSORIES: readonly FreeAccessorySeed[] = [
  {
    name: 'Varázspálca LED fogantyú',
    sku: 'VZ-LED-01',
    barcode: freeSupplierEan(1),
    barcodeInternal: freeInternalEan(1),
    manufacturerName: 'Varázsgyár',
    supplierName: 'Cölöp & Csavar Nagyker Kft.',
    unitShortform: 'db',
    priceNet: 4500,
    priceGross: 5715,
    purchasePriceNet: 3000,
    marginFactor: 1.5,
    imageFile: 'vz-led-01.jpg'
  },
  {
    name: 'Zseblámpa polc-lámpa',
    sku: 'ZS-POLC-02',
    barcode: freeSupplierEan(2),
    barcodeInternal: freeInternalEan(2),
    manufacturerName: 'Polcmester',
    supplierName: 'Cölöp & Csavar Nagyker Kft.',
    unitShortform: 'db',
    priceNet: 5400,
    priceGross: 6858,
    purchasePriceNet: 4500,
    marginFactor: 1.2,
    imageFile: 'zs-polc-02.jpg'
  },
  {
    name: 'Hulladéktároló 30L (varázs)',
    sku: 'HT-30-03',
    barcode: freeSupplierEan(3),
    barcodeInternal: freeInternalEan(3),
    manufacturerName: 'Dobozdémon',
    supplierName: 'Boxdemon Supplies Ltd.',
    unitShortform: 'db',
    priceNet: 15000,
    priceGross: 19050,
    purchasePriceNet: 12500,
    marginFactor: 1.2,
    imageFile: 'ht-30-03.jpg'
  },
  {
    name: 'Csavarkirály hex készlet',
    sku: 'CS-HEX-04',
    barcode: freeSupplierEan(4),
    barcodeInternal: freeInternalEan(4),
    manufacturerName: 'Csavarkirály',
    supplierName: 'Cölöp & Csavar Nagyker Kft.',
    unitShortform: 'csom',
    priceNet: 2200,
    priceGross: 2794,
    purchasePriceNet: 1600,
    marginFactor: 1.375,
    imageFile: 'cs-hex-04.jpg'
  },
  {
    name: 'Méterország mérőszalag 5m',
    sku: 'MO-MER-05',
    barcode: freeSupplierEan(5),
    barcodeInternal: freeInternalEan(5),
    manufacturerName: 'Méterország',
    supplierName: 'Meterland Liefer GmbH',
    unitShortform: 'db',
    priceNet: 1890,
    priceGross: 2400,
    purchasePriceNet: 1350,
    marginFactor: 1.4,
    imageFile: 'mo-mer-05.jpg'
  },
  {
    name: 'Táblakirály élfólia mintacsomag',
    sku: 'TK-EL-06',
    barcode: freeSupplierEan(6),
    barcodeInternal: freeInternalEan(6),
    manufacturerName: 'Táblakirály',
    supplierName: 'Tablakrol Sp. z o.o.',
    unitShortform: 'csom',
    priceNet: 3200,
    priceGross: 4064,
    purchasePriceNet: 2400,
    marginFactor: 1.333,
    imageFile: 'tk-el-06.jpg'
  },
  {
    name: 'Szögdragon gombfejű szög',
    sku: 'SZ-GOMB-07',
    barcode: freeSupplierEan(7),
    barcodeInternal: freeInternalEan(7),
    manufacturerName: 'Szögdragon',
    supplierName: 'Cölöp & Csavar Nagyker Kft.',
    unitShortform: 'dob',
    priceNet: 980,
    priceGross: 1245,
    purchasePriceNet: 720,
    marginFactor: 1.36,
    imageFile: 'sz-gomb-07.jpg'
  },
  {
    name: 'Polcmester L-konzol pár',
    sku: 'PM-LK-08',
    barcode: freeSupplierEan(8),
    barcodeInternal: freeInternalEan(8),
    manufacturerName: 'Polcmester',
    supplierName: 'Polcpartnerek Zrt.',
    unitShortform: 'pár',
    priceNet: 1450,
    priceGross: 1842,
    purchasePriceNet: 1050,
    marginFactor: 1.38,
    imageFile: 'pm-lk-08.jpg'
  },
  {
    name: 'Varázsgyár soft-close pánt',
    sku: 'VZ-PANT-09',
    barcode: freeSupplierEan(9),
    barcodeInternal: freeInternalEan(9),
    manufacturerName: 'Varázsgyár',
    supplierName: 'Polcpartnerek Zrt.',
    unitShortform: 'garn',
    priceNet: 6800,
    priceGross: 8636,
    purchasePriceNet: 5200,
    marginFactor: 1.308,
    imageFile: 'vz-pant-09.jpg'
  },
  {
    name: 'Dobozdémon fióksín 450',
    sku: 'DD-SIN-10',
    barcode: freeSupplierEan(10),
    barcodeInternal: freeInternalEan(10),
    manufacturerName: 'Dobozdémon',
    supplierName: 'Alföldi Dobozdémon Bt.',
    unitShortform: 'pár',
    priceNet: 4100,
    priceGross: 5207,
    purchasePriceNet: 3100,
    marginFactor: 1.323,
    imageFile: 'dd-sin-10.jpg'
  },
  {
    name: 'Csavarkirály bútorcsavar M4',
    sku: 'CS-M4-11',
    barcode: freeSupplierEan(11),
    barcodeInternal: freeInternalEan(11),
    manufacturerName: 'Csavarkirály',
    supplierName: 'Cölöp & Csavar Nagyker Kft.',
    unitShortform: 'csom',
    priceNet: 650,
    priceGross: 826,
    purchasePriceNet: 480,
    marginFactor: 1.35,
    imageFile: 'cs-m4-11.jpg'
  },
  {
    name: 'Méterország derékszög alumínium',
    sku: 'MO-DER-12',
    barcode: freeSupplierEan(12),
    barcodeInternal: freeInternalEan(12),
    manufacturerName: 'Méterország',
    supplierName: 'Meterland Liefer GmbH',
    unitShortform: 'db',
    priceNet: 2750,
    priceGross: 3493,
    purchasePriceNet: 2000,
    marginFactor: 1.375,
    imageFile: 'mo-der-12.jpg'
  }
] as const

async function uploadFreeProductImage(
  admin: SupabaseClient,
  tenantId: string,
  localFile: string
): Promise<string | null> {
  try {
    const localPath = path.join(FREE_SEED_DIR, localFile)
    const buffer = await readFile(localPath)
    const fileStat = await stat(localPath)
    const storagePath = `${tenantId}/free-${localFile}`
    const { error } = await admin.storage
      .from(TENANT_MEDIA_BUCKET)
      .upload(storagePath, buffer, {
        contentType: 'image/jpeg',
        upsert: true,
        cacheControl: '3600'
      })
    if (error) {
      console.error('free accessory image upload', localFile, error.message)
      return null
    }
    const { data } = admin.storage
      .from(TENANT_MEDIA_BUCKET)
      .getPublicUrl(storagePath)
    const publicUrl = `${data.publicUrl}?v=${Date.now()}`

    const { data: existingMedia } = await admin
      .from('media_files')
      .select('id')
      .eq('tenant_id', tenantId)
      .ilike('original_filename', localFile)
      .maybeSingle()

    if (!existingMedia) {
      const { error: mediaErr } = await admin.from('media_files').insert({
        tenant_id: tenantId,
        original_filename: localFile,
        stored_filename: `free-${localFile}`,
        storage_path: storagePath,
        public_url: publicUrl.split('?')[0],
        size_bytes: fileStat.size,
        mime_type: 'image/jpeg'
      })
      if (mediaErr) {
        console.error('free accessory media_files', localFile, mediaErr.message)
      }
    }

    return publicUrl
  } catch (err) {
    console.error('free accessory image read', localFile, err)
    return null
  }
}

/** Ingyenes tenant termék seed (service role) — gyártó/beszállító/egység név szerint. */
export async function seedFreeAccessories(
  admin: SupabaseClient,
  tenantId: string,
  taxRateId: string
): Promise<void> {
  const [{ data: manufacturers }, { data: units }, { data: suppliers }] =
    await Promise.all([
      admin
        .from('manufacturers')
        .select('id, name')
        .eq('tenant_id', tenantId)
        .is('deleted_at', null),
      admin
        .from('units')
        .select('id, shortform')
        .eq('tenant_id', tenantId)
        .is('deleted_at', null),
      admin
        .from('suppliers')
        .select('id, name')
        .eq('tenant_id', tenantId)
        .is('deleted_at', null)
    ])

  const mfrByName = new Map(
    (manufacturers ?? []).map((m) => [m.name.toLowerCase(), m.id as string])
  )
  const unitByShort = new Map(
    (units ?? []).map((u) => [
      (u.shortform as string).toLowerCase(),
      u.id as string
    ])
  )
  const supplierByName = new Map(
    (suppliers ?? []).map((s) => [s.name.toLowerCase(), s.id as string])
  )

  for (const a of FREE_DEFAULT_ACCESSORIES) {
    const { data: existing } = await admin
      .from('accessories')
      .select('id, barcode, barcode_internal')
      .eq('tenant_id', tenantId)
      .eq('sku', a.sku)
      .is('deleted_at', null)
      .maybeSingle()
    if (existing) {
      // Régi seed hibás check digittel — frissítsd címkéhez / A4-hez
      if (
        existing.barcode !== a.barcode ||
        existing.barcode_internal !== a.barcodeInternal
      ) {
        await admin
          .from('accessories')
          .update({
            barcode: a.barcode,
            barcode_internal: a.barcodeInternal,
            updated_at: new Date().toISOString()
          })
          .eq('id', existing.id)
      }
      continue
    }

    const manufacturerId = mfrByName.get(a.manufacturerName.toLowerCase())
    const unitId = unitByShort.get(a.unitShortform.toLowerCase())
    const supplierId = supplierByName.get(a.supplierName.toLowerCase())

    if (!manufacturerId || !unitId || !supplierId) {
      throw new Error(
        `Termék seed hiányos ref: ${a.sku} (mfr=${!!manufacturerId}, unit=${!!unitId}, supplier=${!!supplierId})`
      )
    }

    const imageUrl = await uploadFreeProductImage(admin, tenantId, a.imageFile)

    const { data: row, error } = await admin
      .from('accessories')
      .insert({
        tenant_id: tenantId,
        manufacturer_id: manufacturerId,
        tax_rate_id: taxRateId,
        unit_id: unitId,
        name: a.name,
        sku: a.sku,
        barcode: a.barcode,
        barcode_internal: a.barcodeInternal,
        price_net: a.priceNet,
        price_gross: a.priceGross,
        purchase_price_net: a.purchasePriceNet,
        margin_factor: a.marginFactor,
        image_url: imageUrl,
        active: true,
        sellable_pos: true
      })
      .select('id')
      .single()

    if (error || !row) {
      throw new Error(error?.message ?? `Termék seed sikertelen: ${a.sku}`)
    }

    const { error: linkErr } = await admin.from('accessory_suppliers').insert({
      tenant_id: tenantId,
      accessory_id: row.id,
      supplier_id: supplierId,
      is_primary: true,
      sort_order: 0
    })
    if (linkErr) throw new Error(linkErr.message)
  }
}
