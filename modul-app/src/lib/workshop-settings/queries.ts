import type { SupabaseClient } from '@supabase/supabase-js'

import {
  WORKSHOP_SETTINGS_DEFAULT,
  type WorkshopSettings
} from '@/lib/workshop-settings/types'

type DbRow = {
  elzart_rahagyas: boolean
  min_elzart: number
  nyers_rahagyas: boolean
  min_nyers: number
  osszevonas: boolean
  hasitas: number
}

export function mapWorkshopSettings(row: DbRow | null): WorkshopSettings {
  if (!row) return { ...WORKSHOP_SETTINGS_DEFAULT }
  return {
    elzartRahagyas: row.elzart_rahagyas !== false,
    minElzart: Number(row.min_elzart) || WORKSHOP_SETTINGS_DEFAULT.minElzart,
    nyersRahagyas: row.nyers_rahagyas !== false,
    minNyers: Number(row.min_nyers) || WORKSHOP_SETTINGS_DEFAULT.minNyers,
    osszevonas: row.osszevonas !== false,
    hasitas:
      row.hasitas == null
        ? WORKSHOP_SETTINGS_DEFAULT.hasitas
        : Number(row.hasitas)
  }
}

export async function getWorkshopSettings(
  supabase: SupabaseClient,
  tenantId: string
): Promise<WorkshopSettings> {
  const { data, error } = await supabase
    .from('tenant_workshop_settings')
    .select(
      'elzart_rahagyas, min_elzart, nyers_rahagyas, min_nyers, osszevonas, hasitas'
    )
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (error) {
    console.error('getWorkshopSettings', error.message)
    return { ...WORKSHOP_SETTINGS_DEFAULT }
  }
  return mapWorkshopSettings((data as DbRow | null) ?? null)
}
