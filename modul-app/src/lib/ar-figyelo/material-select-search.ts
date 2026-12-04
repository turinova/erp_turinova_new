import type { SupabaseClient } from '@supabase/supabase-js'

export type ArFigyeloMaterialSelectRow = {
  id: string
  name: string
  hint: string
  group: string
}

/**
 * Termék typeahead — `search_accessories_page` (token-AND), ne full-string ILIKE
 * (60k soron timeout). Üres q: első N aktív név szerint.
 */
export async function searchAccessoriesForSelect(
  supabase: SupabaseClient,
  tenantId: string,
  q: string,
  limit = 40
): Promise<ArFigyeloMaterialSelectRow[]> {
  const cap = Math.min(80, Math.max(1, limit))
  const term = q
    .trim()
    .replace(/[%_,()"\\*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (!term) {
    const { data, error } = await supabase
      .from('accessories')
      .select(
        `
        id,
        name,
        sku,
        barcode,
        manufacturers ( name )
      `
      )
      .eq('tenant_id', tenantId)
      .eq('active', true)
      .is('deleted_at', null)
      .order('name', { ascending: true })
      .limit(cap)
    if (error) {
      console.error('searchAccessoriesForSelect empty', error.message)
      throw new Error('Nem sikerült keresni a termékeket.')
    }
    return mapAccessorySelectRows(data ?? [])
  }

  const { data, error } = await supabase.rpc('search_accessories_page', {
    p_tenant_id: tenantId,
    p_q: term,
    p_limit: cap,
    p_offset: 0
  })

  if (error) {
    console.error('searchAccessoriesForSelect rpc', error.message)
    throw new Error(
      /Could not find the function|PGRST202/i.test(error.message)
        ? 'A termékkereső RPC nincs telepítve (search_accessories_page).'
        : /timeout|canceling statement/i.test(error.message)
          ? 'A keresés időtúllépés miatt megszakadt. Próbáld rövidebb kifejezéssel.'
          : 'Nem sikerült keresni a termékeket.'
    )
  }

  const rows = ((data ?? []) as Record<string, unknown>[]).filter(
    (r) => r.active !== false
  )
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ''),
    hint: [String(r.sku ?? '').trim() || null, String(r.barcode ?? '').trim() || null]
      .filter(Boolean)
      .join(' · '),
    group: String(r.manufacturer_name ?? 'Ismeretlen')
  }))
}

function mapAccessorySelectRows(
  data: Array<Record<string, unknown>>
): ArFigyeloMaterialSelectRow[] {
  return data.map((row) => {
    const manufacturers = row.manufacturers as
      | { name: string }
      | { name: string }[]
      | null
    const manufacturer = Array.isArray(manufacturers)
      ? manufacturers[0]
      : manufacturers
    const sku = String(row.sku ?? '').trim()
    const barcode = String(row.barcode ?? '').trim()
    return {
      id: row.id as string,
      name: String(row.name),
      hint: [sku || null, barcode || null].filter(Boolean).join(' · '),
      group: manufacturer?.name || 'Ismeretlen'
    }
  })
}

/** Szálas typeahead — üres q: első N aktív név szerint. */
export async function searchLinearMaterialsForSelect(
  supabase: SupabaseClient,
  tenantId: string,
  q: string,
  limit = 40
): Promise<ArFigyeloMaterialSelectRow[]> {
  const cap = Math.min(80, Math.max(1, limit))
  const term = q.trim().replace(/[%_,]/g, '')

  let query = supabase
    .from('linear_materials')
    .select(
      `
      id,
      name,
      length_mm,
      stock_unit,
      manufacturers ( name )
    `
    )
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)
    .order('name', { ascending: true })
    .limit(cap)

  if (term) {
    const { data: manufacturerMatches } = await supabase
      .from('manufacturers')
      .select('id')
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .ilike('name', `%${term}%`)
      .limit(40)
    const mIds = (manufacturerMatches ?? []).map((m) => m.id as string)
    const orParts = [`name.ilike.%${term}%`]
    if (mIds.length) orParts.push(`manufacturer_id.in.(${mIds.join(',')})`)
    query = query.or(orParts.join(','))
  }

  const { data, error } = await query
  if (error) {
    console.error('searchLinearMaterialsForSelect', error.message)
    throw new Error('Nem sikerült keresni a szálas anyagokat.')
  }

  return (data ?? []).map((row) => {
    const manufacturers = row.manufacturers as
      | { name: string }
      | { name: string }[]
      | null
    const manufacturer = Array.isArray(manufacturers)
      ? manufacturers[0]
      : manufacturers
    const stock = (row.stock_unit as string) || 'fm'
    return {
      id: row.id as string,
      name: String(row.name),
      hint: `${row.length_mm} mm · ${stock}`,
      group: manufacturer?.name || 'Ismeretlen'
    }
  })
}
