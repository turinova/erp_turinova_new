import type { SupabaseClient } from '@supabase/supabase-js'

import type { ProductionMachineType } from '@/lib/supabase/database.types'

export type ProductionMachineListItem = {
  id: string
  name: string
  comment: string | null
  usage_limit_per_day: number
  machine_type: ProductionMachineType
  priority: number
  max_job_fm: number | null
  cut_controller: 'sigma' | 'gabbiani' | null
  cut_settings: Record<string, unknown> | null
  active: boolean
  created_at: string
  updated_at: string
}

export type ProductionMachineOption = {
  id: string
  name: string
  cut_controller?: 'sigma' | 'gabbiani' | null
  cut_settings?: Record<string, unknown> | null
}

export async function listProductionMachines(
  supabase: SupabaseClient,
  tenantId: string
): Promise<ProductionMachineListItem[]> {
  const { data, error } = await supabase
    .from('production_machines')
    .select(
      'id, name, comment, usage_limit_per_day, machine_type, priority, max_job_fm, cut_controller, cut_settings, active, created_at, updated_at'
    )
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .order('priority', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    console.error('listProductionMachines', error.message)
    throw new Error('Nem sikerült betölteni a gyártógépeket.')
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: String(row.name),
    comment: (row.comment as string | null) ?? null,
    usage_limit_per_day: Number(row.usage_limit_per_day),
    machine_type: row.machine_type === 'manual' ? 'manual' : 'auto',
    priority: Number(row.priority) || 100,
    max_job_fm:
      row.max_job_fm == null || row.max_job_fm === ''
        ? null
        : Number(row.max_job_fm),
    cut_controller:
      row.cut_controller === 'sigma' || row.cut_controller === 'gabbiani'
        ? row.cut_controller
        : null,
    cut_settings:
      row.cut_settings && typeof row.cut_settings === 'object'
        ? (row.cut_settings as Record<string, unknown>)
        : null,
    active: Boolean(row.active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at)
  }))
}

/** Aktív gépek a gyártásba adás selecthez. */
export async function listActiveProductionMachines(
  supabase: SupabaseClient,
  tenantId: string
): Promise<ProductionMachineOption[]> {
  const { data, error } = await supabase
    .from('production_machines')
    .select('id, name, cut_controller, cut_settings')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .is('deleted_at', null)
    .order('priority', { ascending: true })
    .order('name', { ascending: true })

  if (error) {
    console.error('listActiveProductionMachines', error.message)
    throw new Error('Nem sikerült betölteni a gyártógépeket.')
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: String(row.name),
    cut_controller:
      row.cut_controller === 'sigma' || row.cut_controller === 'gabbiani'
        ? row.cut_controller
        : null,
    cut_settings:
      row.cut_settings && typeof row.cut_settings === 'object'
        ? (row.cut_settings as Record<string, unknown>)
        : null
  }))
}
