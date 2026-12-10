'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'

import { registerAppSession } from '@/lib/auth/app-session'
import {
  APP_SESSION_NONCE_COOKIE,
  CURRENT_TENANT_COOKIE,
  SESSION_SNAPSHOT_COOKIE
} from '@/lib/auth/config'
import { signSessionSnapshotAfterLogin } from '@/lib/auth/session'
import {
  LOGIN_PENDING_NEXT_COOKIE,
  LOGIN_PENDING_NONCE_COOKIE,
  LOGIN_PENDING_SNAP_COOKIE,
  LOGIN_PENDING_TENANT_COOKIE,
  appSessionCookieOptions,
  clearStaleSessionCookies,
  loginPendingCookieOptions,
  sessionSnapshotCookieOptions
} from '@/lib/auth/session-cookies'
import { resolveAuthSurface } from '@/lib/auth/surface'
import { normalizePhoneE164 } from '@/lib/marketing/phone'
import { writePlatformAudit } from '@/lib/platform/audit'
import {
  intersectPages,
  listTenantEntitledPageKeys
} from '@/lib/platform/entitlements'
import { slugifyTenantName } from '@/lib/platform/onboarding'
import { seedOwnerPageAccess } from '@/lib/platform/queries'
import { listAllowedPageKeys } from '@/lib/permissions/access'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/service'
import { listMembershipsForUser, resolveCurrentTenant } from '@/lib/tenancy/memberships'
import { FREE_DEFAULT_FEE_TYPES } from '@/lib/fee-types/free-defaults'
import { FREE_DEFAULT_MANUFACTURERS } from '@/lib/manufacturers/free-defaults'
import { seedFreeAccessories } from '@/lib/accessories/free-defaults'
import { seedFreeCustomers } from '@/lib/customers/free-defaults'
import {
  seedFreePosQuickItems,
  seedFreePosSettings
} from '@/lib/pos/free-defaults'
import { seedFreeA4BarcodeSheet } from '@/lib/a4-barcode-sheets/free-defaults'
import { seedFreeSalesAndQuotes } from '@/lib/sales/free-defaults'
import { seedFreeSuppliers } from '@/lib/suppliers/free-defaults'
import { FREE_DEFAULT_UNITS } from '@/lib/units/free-defaults'

/** Örök hozzáférés az Ingyenes csomaghoz (nem trial). */
const FREE_ACCESS_UNTIL = '2099-12-31'

const schema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, 'A cégnév legalább 2 karakter.')
    .max(160),
  email: z
    .string()
    .trim()
    .email('Érvényes e-mail kell.')
    .max(160)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(8, 'A jelszó legalább 8 karakter.').max(100),
  phone: z.string().trim().min(1, 'Telefonszám kötelező.'),
  acceptTerms: z.literal(true, {
    errorMap: () => ({ message: 'Az ÁSZF elfogadása kötelező.' })
  }),
  website: z.string().max(200).optional(),
  formOpenedAt: z.number().int().positive().optional()
})

export type RegisterState = {
  error?: string
  fieldErrors?: Record<string, string>
  /** Honeypot / bot — UI nem mutat hibát */
  ok?: boolean
}

const recentByIp = new Map<string, number[]>()
const RATE_WINDOW_MS = 60 * 60 * 1000
const RATE_MAX = 5

function clientIp(fwd: string | null): string {
  if (!fwd) return 'unknown'
  return fwd.split(',')[0]?.trim() || 'unknown'
}

function allowRate(ip: string): boolean {
  const now = Date.now()
  const prev = (recentByIp.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS)
  if (prev.length >= RATE_MAX) {
    recentByIp.set(ip, prev)
    return false
  }
  prev.push(now)
  recentByIp.set(ip, prev)
  return true
}

async function allocateSlug(
  admin: NonNullable<ReturnType<typeof createServiceClient>>,
  base: string
): Promise<string | null> {
  const root = (base || 'ceg').slice(0, 48)
  for (let i = 0; i < 20; i++) {
    const slug = i === 0 ? root : `${root}-${i + 1}`
    const { data } = await admin
      .from('tenants')
      .select('id')
      .eq('slug', slug)
      .maybeSingle()
    if (!data) return slug
  }
  return null
}

async function seedFreeTenantBasics(
  admin: NonNullable<ReturnType<typeof createServiceClient>>,
  tenantId: string,
  companyName: string,
  phone: string,
  email: string
) {
  const { error: companyError } = await admin.from('tenant_companies').upsert(
    {
      tenant_id: tenantId,
      name: companyName,
      phone_number: phone,
      email,
      country: 'Magyarország',
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tenant_id' }
  )
  if (companyError) throw new Error(companyError.message)

  const { error: taxError } = await admin.from('tax_rates').insert([
    {
      tenant_id: tenantId,
      name: 'ÁFA 0%',
      rate_percent: 0,
      is_default: false
    },
    {
      tenant_id: tenantId,
      name: 'ÁFA 5%',
      rate_percent: 5,
      is_default: false
    },
    {
      tenant_id: tenantId,
      name: 'ÁFA 18%',
      rate_percent: 18,
      is_default: false
    },
    {
      tenant_id: tenantId,
      name: 'ÁFA 27%',
      rate_percent: 27,
      is_default: true
    }
  ])
  if (taxError) throw new Error(taxError.message)

  const { error: paySeedError } = await admin.rpc(
    'seed_system_payment_methods',
    {
      p_tenant_id: tenantId,
      p_activate_basic: true
    }
  )
  if (paySeedError) throw new Error(paySeedError.message)

  // Ingyenes: mind az 5 rendszer-mód aktív; alapértelmezett = készpénz
  await admin
    .from('payment_methods')
    .update({ active: true, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .in('kind', ['cash', 'card', 'transfer', 'szep_card', 'cod'])

  await admin
    .from('payment_methods')
    .update({ is_default: false, updated_at: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .eq('is_default', true)

  await admin
    .from('payment_methods')
    .update({
      is_default: true,
      active: true,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', tenantId)
    .is('deleted_at', null)
    .eq('kind', 'cash')

  const { error: unitsError } = await admin.from('units').insert(
    FREE_DEFAULT_UNITS.map((u) => ({
      tenant_id: tenantId,
      name: u.name,
      shortform: u.shortform
    }))
  )
  if (unitsError) throw new Error(unitsError.message)

  const { data: tax27, error: tax27Error } = await admin
    .from('tax_rates')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('rate_percent', 27)
    .eq('is_default', true)
    .is('deleted_at', null)
    .maybeSingle()
  if (tax27Error || !tax27) {
    throw new Error(tax27Error?.message ?? 'ÁFA 27% hiányzik a díjtípus seedhez.')
  }

  const { data: unitDb, error: unitDbError } = await admin
    .from('units')
    .select('id')
    .eq('tenant_id', tenantId)
    .ilike('shortform', 'db')
    .is('deleted_at', null)
    .maybeSingle()
  if (unitDbError || !unitDb) {
    throw new Error(unitDbError?.message ?? 'Darab egység hiányzik a díjtípus seedhez.')
  }

  const { error: feesError } = await admin.from('fee_types').insert(
    FREE_DEFAULT_FEE_TYPES.map((f) => ({
      tenant_id: tenantId,
      tax_rate_id: tax27.id,
      unit_id: unitDb.id,
      name: f.name,
      price_net: f.priceNet,
      active: true
    }))
  )
  if (feesError) throw new Error(feesError.message)

  const { error: mfrError } = await admin.from('manufacturers').insert(
    FREE_DEFAULT_MANUFACTURERS.map((m) => ({
      tenant_id: tenantId,
      name: m.name,
      legal_name: m.legalName,
      postal_address: m.postalAddress,
      email: m.email,
      website: m.website,
      eu_rep_name: m.euRepName ?? null,
      eu_rep_address: m.euRepAddress ?? null,
      eu_rep_email: m.euRepEmail ?? null
    }))
  )
  if (mfrError) throw new Error(mfrError.message)

  const { data: pmTransfer } = await admin
    .from('payment_methods')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('kind', 'transfer')
    .is('deleted_at', null)
    .maybeSingle()

  await seedFreeSuppliers(
    admin,
    tenantId,
    tax27.id,
    pmTransfer?.id ?? null
  )

  await seedFreeAccessories(admin, tenantId, tax27.id)
  await seedFreeCustomers(admin, tenantId)
  await seedFreePosQuickItems(admin, tenantId)
  await seedFreePosSettings(admin, tenantId)
  await seedFreeSalesAndQuotes(admin, tenantId)
  await seedFreeA4BarcodeSheet(admin, tenantId)

  await admin.from('tenant_onboarding').upsert({
    tenant_id: tenantId,
    updated_at: new Date().toISOString()
  })
}

async function rollbackTenant(
  admin: NonNullable<ReturnType<typeof createServiceClient>>,
  tenantId: string,
  userId?: string
) {
  if (userId) {
    try {
      await admin.auth.admin.deleteUser(userId)
    } catch (e) {
      console.error('self-serve rollback user', e)
    }
  }
  await admin.from('tenants').delete().eq('id', tenantId)
}

async function stageBootstrap(input: {
  nonce: string
  next: string
  tenantId: string
  snapshotToken: string
}) {
  const cookieStore = await cookies()
  const pending = loginPendingCookieOptions(120)
  cookieStore.set(LOGIN_PENDING_NONCE_COOKIE, input.nonce, pending)
  cookieStore.set(LOGIN_PENDING_NEXT_COOKIE, input.next, pending)
  cookieStore.set(LOGIN_PENDING_SNAP_COOKIE, input.snapshotToken, pending)
  cookieStore.set(LOGIN_PENDING_TENANT_COOKIE, input.tenantId, pending)
  cookieStore.set(APP_SESSION_NONCE_COOKIE, input.nonce, appSessionCookieOptions())
  cookieStore.set(
    SESSION_SNAPSHOT_COOKIE,
    input.snapshotToken,
    sessionSnapshotCookieOptions()
  )
  cookieStore.set(
    CURRENT_TENANT_COOKIE,
    input.tenantId,
    appSessionCookieOptions()
  )
  redirect('/auth/session-bootstrap')
}

/**
 * Self-serve Ingyenes tenant: regisztráció → session → /home.
 * Csak staff surface (app.optinova.hu).
 */
export async function registerSelfServeTenantAction(
  _prev: RegisterState,
  formData: FormData
): Promise<RegisterState> {
  const hdrs = await headers()
  const surface = resolveAuthSurface(hdrs.get('host') ?? '')
  if (surface !== 'staff') {
    return { error: 'A céges regisztráció az app.optinova.hu címen érhető el.' }
  }

  const ip = clientIp(hdrs.get('x-forwarded-for'))
  if (!allowRate(ip)) {
    return {
      error: 'Túl sok próbálkozás. Várj egy órát, vagy írj a supportnak.'
    }
  }

  const website = String(formData.get('website') || '')
  if (website.trim()) {
    console.info('[self-serve-register] honeypot trip')
    return { ok: true }
  }

  const openedRaw = formData.get('formOpenedAt')
  const formOpenedAt =
    openedRaw != null && String(openedRaw) !== ''
      ? Number(openedRaw)
      : undefined
  if (
    formOpenedAt &&
    Number.isFinite(formOpenedAt) &&
    Date.now() - formOpenedAt < 1200
  ) {
    console.info('[self-serve-register] too-fast submit')
    return { ok: true }
  }

  const parsed = schema.safeParse({
    companyName: formData.get('companyName'),
    email: formData.get('email'),
    password: formData.get('password'),
    phone: formData.get('phone'),
    acceptTerms:
      formData.get('acceptTerms') === 'on' ||
      formData.get('acceptTerms') === 'true',
    website,
    formOpenedAt
  })

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) {
      const k = issue.path[0]
      if (typeof k === 'string' && !fieldErrors[k]) fieldErrors[k] = issue.message
    }
    return {
      error: 'Ellenőrizd a megadott adatokat.',
      fieldErrors
    }
  }

  const phoneE164 = normalizePhoneE164(parsed.data.phone)
  if (!phoneE164) {
    return {
      error: 'Érvényes telefonszám kell (pl. +36 30 123 4567).',
      fieldErrors: { phone: 'Érvényes telefonszám kell.' }
    }
  }

  const admin = createServiceClient()
  if (!admin) {
    return { error: 'A regisztráció most nem elérhető. Próbáld újra később.' }
  }

  const email = parsed.data.email
  const companyName = parsed.data.companyName
  const password = parsed.data.password

  const baseSlug = slugifyTenantName(companyName)
  const slug = await allocateSlug(admin, baseSlug)
  if (!slug) {
    return { error: 'Nem sikerült egyedi cégazonosítót kiosztani. Próbáld újra.' }
  }

  const { data: tenant, error: tenantError } = await admin
    .from('tenants')
    .insert({
      name: companyName,
      slug,
      status: 'provisioning',
      max_seats: 1,
      access_until: FREE_ACCESS_UNTIL,
      access_source: 'manual',
      billing_status: 'none',
      contact_phone: phoneE164,
      contact_email: email
    })
    .select('id')
    .single()

  if (tenantError || !tenant) {
    console.error('self-serve tenant', tenantError?.message)
    return { error: 'Nem sikerült létrehozni a céget. Próbáld újra.' }
  }

  const tenantId = tenant.id

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: companyName }
    })

  if (createError || !created.user) {
    await rollbackTenant(admin, tenantId)
    const msg = createError?.message?.toLowerCase() ?? ''
    if (msg.includes('already') || msg.includes('registered')) {
      return {
        error:
          'Ez az e-mail már foglalt. Lépj be, vagy ha asztalos (partner) fiókod van, más e-mailt használj a céges ERP-hez.'
      }
    }
    console.error('self-serve user', createError?.message)
    return { error: 'Felhasználó létrehozása sikertelen.' }
  }

  const userId = created.user.id

  const { data: membership, error: memError } = await admin
    .from('tenant_memberships')
    .insert({
      tenant_id: tenantId,
      user_id: userId,
      role: 'owner'
    })
    .select('id')
    .single()

  if (memError || !membership) {
    await rollbackTenant(admin, tenantId, userId)
    console.error('self-serve membership', memError?.message)
    return { error: 'Tagság létrehozása sikertelen.' }
  }

  try {
    await seedFreeTenantBasics(admin, tenantId, companyName, phoneE164, email)
  } catch (e) {
    console.error('self-serve seed', e)
    await rollbackTenant(admin, tenantId, userId)
    return { error: 'Alapadatok seedelése sikertelen. Próbáld újra.' }
  }

  const { assignDefaultPlanAndMaterialize } = await import(
    '@/lib/platform/entitlement-actions'
  )
  const planRes = await assignDefaultPlanAndMaterialize(
    admin,
    tenantId,
    userId,
    'ingyenes'
  )
  if (!planRes.ok) {
    console.error('self-serve plan', planRes.message)
    await rollbackTenant(admin, tenantId, userId)
    return {
      error: planRes.message?.includes('nem található')
        ? 'Az Ingyenes csomag még nincs telepítve az adatbázisban. Futtasd a 20261050 migrációt.'
        : 'Csomag hozzárendelés sikertelen. Próbáld újra.'
    }
  }

  try {
    await seedOwnerPageAccess(admin, tenantId, membership.id)
  } catch (e) {
    console.error('self-serve page access', e)
    await rollbackTenant(admin, tenantId, userId)
    return { error: 'Oldaljogok beállítása sikertelen.' }
  }

  await admin
    .from('tenants')
    .update({ status: 'active', updated_at: new Date().toISOString() })
    .eq('id', tenantId)

  await admin.from('user_profiles').upsert(
    {
      user_id: userId,
      display_name: companyName,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'user_id' }
  )

  await writePlatformAudit(admin, {
    tenantId,
    actorUserId: userId,
    action: 'tenant.self_registered',
    details: {
      email,
      phone: phoneE164,
      slug,
      plan: 'ingyenes',
      ip
    }
  })

  {
    const cookieStore = await cookies()
    clearStaleSessionCookies(cookieStore)
  }

  const supabase = await createClient()
  if (!supabase) {
    return {
      error:
        'A fiók elkészült, de az automatikus belépés nem sikerült. Lépj be manuálisan.'
    }
  }

  const { data: signed, error: signError } =
    await supabase.auth.signInWithPassword({ email, password })

  if (signError || !signed.user) {
    console.error('self-serve signIn', signError?.message)
    return {
      error:
        'A fiók elkészült. Lépj be a megadott e-mail címmel és jelszóval.'
    }
  }

  const memberships = await listMembershipsForUser(supabase, signed.user.id)
  const current = resolveCurrentTenant(memberships)
  if (!current) {
    return {
      error: 'A fiók elkészült, de nincs cégtagság. Írj a supportnak.'
    }
  }

  const userAgent = hdrs.get('user-agent')
  let sessionNonce: string
  try {
    sessionNonce = await registerAppSession(supabase, {
      userId: signed.user.id,
      tenantId: current.tenantId,
      userAgent,
      ip
    })
  } catch {
    return {
      error: 'A fiók elkészült. Lépj be újra (munkamenet hiba).'
    }
  }

  const entitledPages = await listTenantEntitledPageKeys(
    supabase,
    current.tenantId
  )
  const membershipPages = await listAllowedPageKeys(
    supabase,
    current.membershipId,
    current.role
  )
  const allowedPages = intersectPages(membershipPages, entitledPages)

  const emailForSnap = signed.user.email ?? email
  const snap = await signSessionSnapshotAfterLogin({
    userId: signed.user.id,
    email: emailForSnap,
    displayName: companyName,
    nonce: sessionNonce,
    tenantId: current.tenantId,
    tenantSlug: current.tenantSlug,
    tenantName: current.tenantName,
    membershipId: current.membershipId,
    role: current.role,
    allowedPages,
    entitledPages,
    canManageUsers: true,
    isPlatformAdmin: false,
    hasMembership: true
  })

  if (!snap) {
    return {
      error: 'A fiók elkészült. Lépj be újra (munkamenet aláírás hiba).'
    }
  }

  await stageBootstrap({
    nonce: sessionNonce,
    next: '/home',
    tenantId: current.tenantId,
    snapshotToken: snap
  })

  return {}
}
