'use server'

import { revalidatePath } from 'next/cache'

import { getSessionUser } from '@/lib/auth/session'
import { testOsaConnection } from '@/lib/nav/osa-client'
import { testOpgConnection } from '@/lib/nav/opg-client'
import {
  credentialsFromSettings,
  getOrCreateNavSettings,
  getNavSettings
} from '@/lib/nav/settings'
import {
  backfillInboundYear,
  backfillOutboundYear,
  syncTenantNav
} from '@/lib/nav/sync'
import { budapestNowParts } from '@/lib/nav/forgalom-range'
import { createClient } from '@/lib/supabase/server'
import { requireWritableTenant } from '@/lib/tenancy/writable-context'

export type NavActionResult =
  | { ok: true; message?: string }
  | { ok: false; message: string }

function revalidateNavPaths() {
  revalidatePath('/beallitasok/nav')
  revalidatePath('/penzugy/forgalom')
  revalidatePath('/penzugy/bejovo')
  revalidatePath('/penzugy/kintlevoseg')
  revalidatePath('/penzugy')
}

export async function saveNavSettingsAction(input: {
  login: string
  password: string
  signKey: string
  taxNumber: string
  osaEnabled: boolean
  opgEnabled: boolean
}): Promise<NavActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const login = input.login.trim()
  const taxNumber = input.taxNumber.trim()
  if (!login) return { ok: false, message: 'A technikai login kötelező.' }
  if (!taxNumber) return { ok: false, message: 'Az adószám kötelező.' }

  const existing = await getOrCreateNavSettings(
    ctx.supabase,
    ctx.user.tenantId!,
    taxNumber
  )

  const password = input.password.trim() || existing.password?.trim() || ''
  const signKey = input.signKey.trim() || existing.sign_key?.trim() || ''
  if (!password) {
    return { ok: false, message: 'A jelszó kötelező (első mentéskor).' }
  }
  if (!signKey) {
    return { ok: false, message: 'Az aláírókulcs kötelező (első mentéskor).' }
  }

  const { error } = await ctx.supabase
    .from('tenant_nav_settings')
    .update({
      login,
      password,
      sign_key: signKey,
      tax_number: taxNumber,
      osa_enabled: input.osaEnabled,
      opg_enabled: input.opgEnabled,
      updated_at: new Date().toISOString()
    })
    .eq('tenant_id', ctx.user.tenantId!)

  if (error) {
    console.error('saveNavSettingsAction', error.message)
    return { ok: false, message: 'Nem sikerült menteni a NAV beállításokat.' }
  }

  revalidateNavPaths()
  return { ok: true, message: 'Beállítások mentve.' }
}

export async function testNavConnectionAction(): Promise<NavActionResult> {
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { ok: false, message: 'Nincs munkamenet.' }
  }
  const supabase = await createClient()
  if (!supabase) return { ok: false, message: 'Nincs adatbázis kapcsolat.' }

  const settings = await getNavSettings(supabase, user.tenantId)
  const creds = settings ? credentialsFromSettings(settings) : null
  if (!creds) {
    return {
      ok: false,
      message: 'Előbb mentsd el a login / jelszó / aláírókulcs / adószám mezőket.'
    }
  }

  const parts: string[] = []

  if (settings?.osa_enabled !== false) {
    const osa = await testOsaConnection(creds)
    if (!osa.ok) return { ok: false, message: `Online számla: ${osa.message}` }
    parts.push('Online számla OK')
  }

  if (settings?.opg_enabled) {
    const opg = await testOpgConnection(creds)
    if (!opg.ok) return { ok: false, message: `Pénztárgép: ${opg.message}` }
    parts.push(
      opg.registers > 0
        ? `Pénztárgép OK (${opg.registers} gép)`
        : 'Pénztárgép OK (nincs gép a státuszban)'
    )
  }

  return {
    ok: true,
    message: parts.length ? parts.join(' · ') : 'Kapcsolat rendben.'
  }
}

export async function syncNavNowAction(): Promise<NavActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const result = await syncTenantNav(ctx.supabase, ctx.user.tenantId!, {
    daysBack: 14
  })
  revalidateNavPaths()
  if (!result.ok) {
    return { ok: false, message: result.message || 'Szinkron sikertelen.' }
  }
  const bits = [
    result.outboundUpserted
      ? `${result.outboundUpserted} kimenő számla`
      : null,
    result.inboundUpserted
      ? `${result.inboundUpserted} bejövő számla`
      : null,
    result.opgFiles ? `${result.opgFiles} pénztárgép fájl` : null,
    result.opgReceipts ? `${result.opgReceipts} nyugta` : null
  ].filter(Boolean)
  return {
    ok: true,
    message:
      (bits.length ? `Szinkron kész: ${bits.join(', ')}.` : 'Szinkron kész.') +
      (result.message ? ` ${result.message}` : '')
  }
}

/** Kimenő számlák feltöltése az adott év elejétől (OSA, 35 napos chunk). */
export async function backfillNavOutboundYearAction(
  year?: number
): Promise<NavActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const y = year ?? budapestNowParts().year
  if (!Number.isInteger(y) || y < 2020 || y > budapestNowParts().year) {
    return { ok: false, message: 'Érvénytelen év.' }
  }

  const result = await backfillOutboundYear(ctx.supabase, ctx.user.tenantId!, y)
  revalidateNavPaths()
  if (!result.ok) {
    return { ok: false, message: result.message || 'Backfill sikertelen.' }
  }
  return {
    ok: true,
    message:
      result.message ||
      `${y}: ${result.outboundUpserted} kimenő számla mentve.`
  }
}

/** Bejövő számlák feltöltése az adott év elejétől (OSA INBOUND, riport). */
export async function backfillNavInboundYearAction(
  year?: number
): Promise<NavActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  const y = year ?? budapestNowParts().year
  if (!Number.isInteger(y) || y < 2020 || y > budapestNowParts().year) {
    return { ok: false, message: 'Érvénytelen év.' }
  }

  const result = await backfillInboundYear(ctx.supabase, ctx.user.tenantId!, y)
  revalidateNavPaths()
  if (!result.ok) {
    return { ok: false, message: result.message || 'Backfill sikertelen.' }
  }
  return {
    ok: true,
    message:
      result.message || `${y}: ${result.inboundUpserted} bejövő számla mentve.`
  }
}
