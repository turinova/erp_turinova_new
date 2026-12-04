import type { SupabaseClient } from '@supabase/supabase-js'

import type { MaterialKind } from '@/lib/ar-figyelo/types'

/** @deprecated — az új price_watch_maps a következő UI fázisban jön. */
export type MaterialSupplierMapRow = {
  id: string
  supplierId: string
  supplierName: string
  externalCode: string
  createdAt: string
  isPrimary: boolean
}

/** A régi supplier_material_maps törölve — üres lista, amíg az új UI meg nem érkezik. */
export async function listMapsForMaterial(
  _supabase: SupabaseClient,
  _tenantId: string,
  _materialKind: MaterialKind,
  _materialId: string
): Promise<MaterialSupplierMapRow[]> {
  return []
}
