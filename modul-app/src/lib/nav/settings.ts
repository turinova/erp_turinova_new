import type { SupabaseClient } from '@supabase/supabase-js'

import type { NavCredentials, TenantNavSettings } from '@/lib/nav/types'

const SELECT_COLS =
  'tenant_id, login, password, sign_key, tax_number, osa_enabled, opg_enabled, last_osa_sync_at, last_opg_sync_at, last_error, last_error_at'

export async function getNavSettings(
  supabase: SupabaseClient,
  tenantId: string
): Promise<TenantNavSettings | null> {
  const { data, error } = await supabase
    .from('tenant_nav_settings')
    .select(SELECT_COLS)
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (error) {
    console.error('getNavSettings', error.message)
    throw new Error('Nem sikerült betölteni a NAV beállításokat.')
  }
  return data as TenantNavSettings | null
}

export async function getOrCreateNavSettings(
  supabase: SupabaseClient,
  tenantId: string,
  defaultTaxNumber?: string | null
): Promise<TenantNavSettings> {
  const existing = await getNavSettings(supabase, tenantId)
  if (existing) return existing

  const { data, error } = await supabase
    .from('tenant_nav_settings')
    .insert({
      tenant_id: tenantId,
      tax_number: defaultTaxNumber?.trim() || null,
      osa_enabled: true,
      opg_enabled: false
    })
    .select(SELECT_COLS)
    .single()

  if (error || !data) {
    console.error('getOrCreateNavSettings', error?.message)
    throw new Error('Nem sikerült létrehozni a NAV beállításokat.')
  }
  return data as TenantNavSettings
}

export function credentialsFromSettings(
  s: TenantNavSettings
): NavCredentials | null {
  const login = s.login?.trim()
  const password = s.password?.trim()
  const signKey = s.sign_key?.trim()
  const taxNumber = s.tax_number?.trim()
  if (!login || !password || !signKey || !taxNumber) return null
  return { login, password, signKey, taxNumber }
}

export function hasNavCredentials(s: TenantNavSettings | null): boolean {
  return Boolean(
    s?.login?.trim() &&
      s?.password?.trim() &&
      s?.sign_key?.trim() &&
      s?.tax_number?.trim()
  )
}

export async function setNavSyncMeta(
  supabase: SupabaseClient,
  tenantId: string,
  patch: {
    last_osa_sync_at?: string | null
    last_opg_sync_at?: string | null
    last_error?: string | null
    last_error_at?: string | null
  }
): Promise<void> {
  const { error } = await supabase
    .from('tenant_nav_settings')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
  if (error) console.error('setNavSyncMeta', error.message)
}
