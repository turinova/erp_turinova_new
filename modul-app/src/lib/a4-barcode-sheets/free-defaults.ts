import type { SupabaseClient } from '@supabase/supabase-js'

const DEMO_SKUS = [
  'VZ-LED-01',
  'ZS-POLC-02',
  'HT-30-03',
  'CS-HEX-04',
  'MO-MER-05',
  'TK-EL-06'
] as const

/** Ingyenes demó A4 vonalkód lap (3×8, első sor 6 seed termék). */
export async function seedFreeA4BarcodeSheet(
  admin: SupabaseClient,
  tenantId: string
): Promise<void> {
  const { data: existingSheets } = await admin
    .from('a4_barcode_sheets')
    .select('id')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .limit(5)

  // Már van lap: cellák barcode snapshotját igazítsd a termék érvényes belső EAN-jéhez
  if (existingSheets && existingSheets.length > 0) {
    const { data: accs } = await admin
      .from('accessories')
      .select('id, barcode_internal')
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .in('sku', [...DEMO_SKUS])
    for (const a of accs ?? []) {
      const code = (a.barcode_internal as string | null)?.trim()
      if (!code) continue
      await admin
        .from('a4_barcode_sheet_cells')
        .update({
          barcode_value: code,
          barcode_source: 'internal',
          updated_at: new Date().toISOString()
        })
        .eq('tenant_id', tenantId)
        .eq('accessory_id', a.id)
    }
    return
  }

  const { data: accessories, error: accErr } = await admin
    .from('accessories')
    .select('id, name, sku, barcode, barcode_internal, price_gross, unit_id')
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .in('sku', [...DEMO_SKUS])

  if (accErr) throw new Error(accErr.message)
  if (!accessories?.length) return

  const unitIds = [
    ...new Set(
      accessories
        .map((a) => a.unit_id as string | null)
        .filter((id): id is string => Boolean(id))
    )
  ]
  const unitById = new Map<string, string>()
  if (unitIds.length > 0) {
    const { data: units } = await admin
      .from('units')
      .select('id, shortform')
      .in('id', unitIds)
    for (const u of units ?? []) {
      unitById.set(u.id as string, (u.shortform as string) || 'db')
    }
  }

  const bySku = new Map(
    accessories.map((a) => [a.sku as string, a] as const)
  )
  const ordered = DEMO_SKUS.map((sku) => bySku.get(sku)).filter(
    (a): a is NonNullable<typeof a> => Boolean(a)
  )

  const { data: sheet, error: sheetErr } = await admin
    .from('a4_barcode_sheets')
    .insert({
      tenant_id: tenantId,
      name: 'Demó vonalkód lap',
      cols: 3,
      rows: 8,
      margin_mm: 5,
      show_name: true,
      show_sku: false,
      show_price: true
    })
    .select('id')
    .single()

  if (sheetErr || !sheet) {
    throw new Error(sheetErr?.message ?? 'Vonalkód lap seed sikertelen.')
  }

  const sheetCols = 3
  const cells = ordered
    .map((a, i) => {
      const internal = (a.barcode_internal as string | null)?.trim()
      const supplier = (a.barcode as string | null)?.trim()
      const barcodeValue = internal || supplier
      if (!barcodeValue) return null
      return {
        tenant_id: tenantId,
        sheet_id: sheet.id,
        row_i: Math.floor(i / sheetCols),
        col_i: i % sheetCols,
        accessory_id: a.id,
        barcode_value: barcodeValue,
        barcode_source: internal ? 'internal' : 'supplier',
        name_snap: a.name,
        sku_snap: a.sku,
        price_snap: a.price_gross,
        unit_snap: a.unit_id
          ? (unitById.get(a.unit_id as string) ?? 'db')
          : 'db',
        show_name: true,
        show_sku: false,
        show_price: true,
        show_barcode: true
      }
    })
    .filter((c): c is NonNullable<typeof c> => Boolean(c))

  if (cells.length === 0) return

  const { error: cellsErr } = await admin
    .from('a4_barcode_sheet_cells')
    .insert(cells)
  if (cellsErr) throw new Error(cellsErr.message)
}
