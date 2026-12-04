import type { SupabaseClient } from '@supabase/supabase-js'

import { resolveAccessorySkuMaterials } from '@/lib/ar-figyelo/accessory-sku-lookup'
import { extractDekorCandidates } from '@/lib/ar-figyelo/dekor-key'
import {
  candidatesFromCatalog,
  loadMaterialCatalog,
  type MaterialCatalog
} from '@/lib/ar-figyelo/match-catalog'
import type { ParsedDims } from '@/lib/ar-figyelo/types'
import type { ScoreableMaterial } from '@/lib/ar-figyelo/match-score'

export type { MaterialCatalog }

/** Tenant aktív sheet + linear (+ accessory SKU pontlekérdezés). */
export async function loadMatchCandidates(
  supabase: SupabaseClient,
  tenantId: string,
  dims: ParsedDims,
  opts?: {
    description?: string | null
    productCodes?: string[]
    /** Ha a run előre betöltötte — ne kérjük újra. */
    catalog?: MaterialCatalog
  }
): Promise<ScoreableMaterial[]> {
  const catalog =
    opts?.catalog ?? (await loadMaterialCatalog(supabase, tenantId))

  const dekorKeys = extractDekorCandidates({
    description: opts?.description,
    productCodes: opts?.productCodes
  })

  const fromCat = candidatesFromCatalog(catalog, {
    dekorKeys,
    thicknessMm: dims.thicknessMm,
    lengthMm: dims.lengthMm,
    widthMm: dims.widthMm,
    kindHint: dims.kindHint,
    productCodes: opts?.productCodes
  })

  const accessories = await resolveAccessorySkuMaterials(
    supabase,
    tenantId,
    opts?.productCodes ?? []
  )
  if (accessories.length === 0) return fromCat

  const seen = new Set(fromCat.map((m) => `${m.kind}:${m.id}`))
  const merged = [...fromCat]
  for (const m of accessories) {
    const k = `${m.kind}:${m.id}`
    if (seen.has(k)) continue
    seen.add(k)
    merged.push(m)
  }
  return merged
}
