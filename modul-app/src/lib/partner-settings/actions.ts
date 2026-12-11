'use server'

import { revalidatePath } from 'next/cache'

import {
  AUTO_PROFORMA_DUE_DAYS_MAX,
  AUTO_PROFORMA_DUE_DAYS_MIN,
  normalizeAutoProformaDueDays
} from '@/lib/partner/auto-proforma-rules'
import {
  defaultPartnerSearchKinds,
  getAutoProformaReadiness,
  invalidateTenantPartnerSettingsCache,
  type PartnerSearchKinds
} from '@/lib/partner-settings/queries'
import {
  ONLINE_DISCOUNT_PERCENT_MAX,
  ONLINE_DISCOUNT_PERCENT_MIN,
  type OnlineDiscountMode
} from '@/lib/quotes/partner-online-discount'
import { requireWritableTenant } from '@/lib/tenancy/writable-context'
import type { SupabaseClient } from '@supabase/supabase-js'

const SETTINGS_PATH = '/beallitasok/partner'

export type PartnerSettingsActionResult =
  | { ok: true }
  | { ok: false; message: string }

async function tenantHasPartnerOrders(
  supabase: SupabaseClient,
  tenantId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from('tenant_entitlements')
    .select('feature_key')
    .eq('tenant_id', tenantId)
    .eq('feature_key', 'partner_orders')
    .maybeSingle()

  if (error) {
    console.error('tenantHasPartnerOrders', error.message)
    return false
  }
  return Boolean(data)
}

export async function updatePartnerSearchKinds(input: {
  searchSheet: boolean
  searchLinear: boolean
  searchAccessory: boolean
}): Promise<PartnerSettingsActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  const hasAddon = await tenantHasPartnerOrders(ctx.supabase, tenantId)
  if (!hasAddon) {
    return {
      ok: false,
      message:
        'Az Online partner rendelés add-on nincs bekapcsolva ennél a cégnél.'
    }
  }

  const kinds: PartnerSearchKinds = {
    sheet: Boolean(input.searchSheet),
    linear: Boolean(input.searchLinear),
    accessory: Boolean(input.searchAccessory)
  }

  if (!kinds.sheet && !kinds.linear && !kinds.accessory) {
    return {
      ok: false,
      message: 'Legalább egy keresési típust válassz.'
    }
  }

  const { error } = await ctx.supabase.from('tenant_partner_settings').upsert(
    {
      tenant_id: tenantId,
      search_sheet: kinds.sheet,
      search_linear: kinds.linear,
      search_accessory: kinds.accessory,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tenant_id' }
  )

  if (error) {
    console.error('updatePartnerSearchKinds', error.message)
    return { ok: false, message: 'Nem sikerült menteni a beállításokat.' }
  }

  invalidateTenantPartnerSettingsCache(tenantId)
  revalidatePath(SETTINGS_PATH)
  revalidatePath('/partner/kereso')
  return { ok: true }
}

/** Átutalásos partner beküldés → automatikus díjbekérő. */
export async function updatePartnerAutoProforma(input: {
  enabled: boolean
  dueDays: number
}): Promise<PartnerSettingsActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  if (!(await tenantHasPartnerOrders(ctx.supabase, tenantId))) {
    return {
      ok: false,
      message:
        'Az Online partner rendelés add-on nincs bekapcsolva ennél a cégnél.'
    }
  }

  const raw = Number(input.dueDays)
  if (
    !Number.isInteger(raw) ||
    raw < AUTO_PROFORMA_DUE_DAYS_MIN ||
    raw > AUTO_PROFORMA_DUE_DAYS_MAX
  ) {
    return {
      ok: false,
      message: `A fizetési határidő ${AUTO_PROFORMA_DUE_DAYS_MIN} és ${AUTO_PROFORMA_DUE_DAYS_MAX} nap között lehet.`
    }
  }

  if (input.enabled) {
    const readiness = await getAutoProformaReadiness(ctx.supabase, tenantId)
    if (!readiness.hasAgentKey) {
      return {
        ok: false,
        message:
          'Előbb kapcsold össze a Számlázz.hu fiókot a Számlázás beállításokban.'
      }
    }
    if (!readiness.transferActive) {
      return {
        ok: false,
        message:
          'Kapcsold be az Átutalás fizetési módot, és engedd a partnereknek is.'
      }
    }
  }

  const { error } = await ctx.supabase.from('tenant_partner_settings').upsert(
    {
      tenant_id: tenantId,
      auto_proforma_on_transfer: Boolean(input.enabled),
      auto_proforma_due_days: normalizeAutoProformaDueDays(raw),
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tenant_id' }
  )
  if (error) {
    console.error('updatePartnerAutoProforma', error.message)
    return { ok: false, message: 'Nem sikerült menteni a beállításokat.' }
  }

  invalidateTenantPartnerSettingsCache(tenantId)
  revalidatePath(SETTINGS_PATH)
  return { ok: true }
}

/** Online kedvezmény portal Opti ajánlatokra. */
export async function updatePartnerOnlineDiscount(input: {
  enabled: boolean
  mode: OnlineDiscountMode
  percent: number | null
  fixedGross: number | null
}): Promise<PartnerSettingsActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const tenantId = ctx.user.tenantId!
  if (!(await tenantHasPartnerOrders(ctx.supabase, tenantId))) {
    return {
      ok: false,
      message:
        'Az Online partner rendelés add-on nincs bekapcsolva ennél a cégnél.'
    }
  }

  const enabled = Boolean(input.enabled)
  const mode: OnlineDiscountMode =
    input.mode === 'fixed_gross' ? 'fixed_gross' : 'percent'

  let percent: number | null = null
  let fixedGross: number | null = null

  if (enabled) {
    if (mode === 'percent') {
      const pct = Number(input.percent)
      if (
        !Number.isFinite(pct) ||
        pct < ONLINE_DISCOUNT_PERCENT_MIN ||
        pct > ONLINE_DISCOUNT_PERCENT_MAX
      ) {
        return {
          ok: false,
          message: `A százalék ${ONLINE_DISCOUNT_PERCENT_MIN} és ${ONLINE_DISCOUNT_PERCENT_MAX} között lehet.`
        }
      }
      percent = Math.round(pct * 100) / 100
    } else {
      const fixed = Number(input.fixedGross)
      if (!Number.isInteger(fixed) || fixed < 1) {
        return {
          ok: false,
          message: 'A fix kedvezmény legalább 1 Ft legyen (egész szám).'
        }
      }
      fixedGross = fixed
    }
  }

  const { error } = await ctx.supabase.from('tenant_partner_settings').upsert(
    {
      tenant_id: tenantId,
      online_discount_enabled: enabled,
      online_discount_mode: mode,
      online_discount_percent: percent,
      online_discount_fixed_gross: fixedGross,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tenant_id' }
  )
  if (error) {
    console.error('updatePartnerOnlineDiscount', error.message)
    return { ok: false, message: 'Nem sikerült menteni az Online kedvezményt.' }
  }

  invalidateTenantPartnerSettingsCache(tenantId)
  revalidatePath(SETTINGS_PATH)
  return { ok: true }
}

/** Lazy default sor, ha még nincs (addon bekapcsolás után). */
export async function ensurePartnerSettingsRow(): Promise<PartnerSearchKinds> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return defaultPartnerSearchKinds()

  const tenantId = ctx.user.tenantId!
  const { data } = await ctx.supabase
    .from('tenant_partner_settings')
    .select('search_sheet, search_linear, search_accessory')
    .eq('tenant_id', tenantId)
    .maybeSingle()

  if (data) {
    return {
      sheet: Boolean(data.search_sheet),
      linear: Boolean(data.search_linear),
      accessory: Boolean(data.search_accessory)
    }
  }

  const defaults = defaultPartnerSearchKinds()
  await ctx.supabase.from('tenant_partner_settings').upsert(
    {
      tenant_id: tenantId,
      search_sheet: defaults.sheet,
      search_linear: defaults.linear,
      search_accessory: defaults.accessory
    },
    { onConflict: 'tenant_id' }
  )
  invalidateTenantPartnerSettingsCache(tenantId)
  return defaults
}
