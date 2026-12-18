/**
 * quote_material_lines + quote_edge_lines — PDF élzáró összesítő forrás.
 */

import type { SupabaseClient } from '@supabase/supabase-js'

import type { MunkalapElzaroLineInput } from '@/lib/opti/munkalap-elzarok'

export async function loadQuoteEdgeLinesForMunkalap(
  supabase: SupabaseClient,
  quoteId: string
): Promise<MunkalapElzaroLineInput[]> {
  const { data, error } = await supabase
    .from('quote_material_lines')
    .select(
      `
      material_name,
      quote_edge_lines (
        edge_material_id,
        edge_name,
        length_m
      )
    `
    )
    .eq('quote_id', quoteId)

  if (error) {
    console.error('loadQuoteEdgeLinesForMunkalap', error.message)
    return []
  }

  return ((data ?? []) as Array<{
    material_name: string | null
    quote_edge_lines:
      | Array<{
          edge_material_id: string | null
          edge_name: string | null
          length_m: number | null
        }>
      | null
  }>).map((line) => ({
    material_name: line.material_name ?? '',
    edges: (line.quote_edge_lines ?? []).map((e) => ({
      edge_name: e.edge_name ?? '',
      length_m: Number(e.length_m) || 0,
      edge_material_id: e.edge_material_id
    }))
  }))
}
