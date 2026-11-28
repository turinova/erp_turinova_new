import type { SupabaseClient } from '@supabase/supabase-js'

export type TenantRole = 'owner' | 'admin' | 'member' | 'viewer'

export type TenantMembership = {
  id: string
  tenantId: string
  role: TenantRole
  tenantName: string
  tenantSlug: string
  tenantStatus: string
  /** `tenant_companies.logo_url` — Kezdőlap header; null → cégnév. */
  logoUrl: string | null
}

type TenantEmbed = {
  id: string
  name: string
  slug: string
  status: string
}

function normalizeTenant(
  value: TenantEmbed | TenantEmbed[] | null | undefined
): TenantEmbed | null {
  if (!value) return null
  if (Array.isArray(value)) return value[0] ?? null
  return value
}

export const TENANT_ROLE_LABELS: Record<TenantRole, string> = {
  owner: 'Tulajdonos',
  admin: 'Adminisztrátor',
  member: 'Tag',
  viewer: 'Csak megtekintés'
}

export async function isPartnerOnlyUser(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('partner_profiles')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(`isPartnerOnlyUser: ${error.message}`)
  return Boolean(data)
}

export async function listActiveMemberships(
  supabase: SupabaseClient,
  userId: string
): Promise<TenantMembership[]> {
  const { data, error } = await supabase
    .from('tenant_memberships')
    .select(
      'id, tenant_id, role, status, tenants ( id, name, slug, status )'
    )
    .eq('user_id', userId)
    .eq('status', 'active')
    .order('created_at', { ascending: true })

  if (error) throw new Error(`listActiveMemberships: ${error.message}`)

  const rows = (data ?? []) as unknown as Array<{
    id: string
    tenant_id: string
    role: TenantRole
    tenants: TenantEmbed | TenantEmbed[] | null
  }>

  const base = rows
    .map((row) => {
      const t = normalizeTenant(row.tenants)
      if (!t || t.status === 'churned') return null
      return {
        id: row.id,
        tenantId: t.id,
        role: row.role,
        tenantName: t.name,
        tenantSlug: t.slug,
        tenantStatus: t.status,
        logoUrl: null as string | null
      } satisfies TenantMembership
    })
    .filter((m): m is TenantMembership => m != null)

  if (base.length === 0) return base

  const { data: companies, error: companyError } = await supabase
    .from('tenant_companies')
    .select('tenant_id, logo_url')
    .in(
      'tenant_id',
      base.map((m) => m.tenantId)
    )

  if (companyError) {
    console.warn('[memberships] logo_url', companyError.message)
    return base
  }

  const logoByTenant = new Map<string, string | null>()
  for (const row of companies ?? []) {
    const url = (row as { tenant_id: string; logo_url: string | null }).logo_url
    logoByTenant.set(
      (row as { tenant_id: string }).tenant_id,
      typeof url === 'string' && url.length > 0 ? url : null
    )
  }

  return base.map((m) => ({
    ...m,
    logoUrl: logoByTenant.get(m.tenantId) ?? null
  }))
}

export function pickMembership(
  memberships: TenantMembership[],
  preferredTenantId?: string | null
): TenantMembership | null {
  if (memberships.length === 0) return null
  if (preferredTenantId) {
    const preferred = memberships.find((m) => m.tenantId === preferredTenantId)
    if (preferred) return preferred
  }
  return memberships[0] ?? null
}
