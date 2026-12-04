import type { SupabaseClient } from '@supabase/supabase-js'

import type { ScoreableMaterial } from '@/lib/ar-figyelo/match-score'

const SKU_IN_CHUNK = 200

export function chunkStrings(values: string[], size = SKU_IN_CHUNK): string[][] {
  const out: string[][] = []
  for (let i = 0; i < values.length; i += size) {
    out.push(values.slice(i, i + size))
  }
  return out
}

function normalizeSkuList(skus: string[]): string[] {
  return [
    ...new Set(
      skus
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0)
    )
  ]
}

/**
 * 60k+ accessories: ne töltsd a teljes táblát (PostgREST ~1000 limit).
 * Pontos SKU listára `.in` chunkolva → lower(sku) → id.
 */
export async function resolveAccessorySkuIndex(
  supabase: SupabaseClient,
  tenantId: string,
  skus: string[]
): Promise<Map<string, string>> {
  const materials = await resolveAccessorySkuMaterials(
    supabase,
    tenantId,
    skus
  )
  const out = new Map<string, string>()
  for (const m of materials) {
    const sku = (m.sku ?? '').trim().toLowerCase()
    if (sku) out.set(sku, m.id)
  }
  return out
}

/** AI / sync: SKU → ScoreableMaterial (névvel), chunkolt .in. */
export async function resolveAccessorySkuMaterials(
  supabase: SupabaseClient,
  tenantId: string,
  skus: string[]
): Promise<ScoreableMaterial[]> {
  const normalized = normalizeSkuList(skus)
  if (normalized.length === 0) return []

  const byId = new Map<string, ScoreableMaterial>()
  for (const chunk of chunkStrings(normalized)) {
    const { data, error } = await supabase
      .from('accessories')
      .select('id, name, sku')
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .eq('active', true)
      .in('sku', chunk)

    if (error) {
      console.warn('[ar-figyelo] accessory sku materials:', error.message)
      continue
    }
    for (const row of data ?? []) {
      const sku = String(row.sku ?? '').trim()
      const id = row.id as string
      byId.set(id, {
        id,
        kind: 'accessory',
        name: String(row.name),
        sku: sku || null,
        machineCode: sku || null,
        lengthMm: null,
        widthMm: null,
        thicknessMm: null,
        manufacturerName: null
      })
    }
  }
  return [...byId.values()]
}
