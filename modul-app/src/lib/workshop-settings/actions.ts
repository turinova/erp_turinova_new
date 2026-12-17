'use server'

import { revalidatePath } from 'next/cache'

import { requireWritableTenant } from '@/lib/tenancy/writable-context'
import {
  validateWorkshopSettings,
  type WorkshopSettings
} from '@/lib/workshop-settings/types'

const PATH = '/beallitasok/muhelyszabalyok'

export type WorkshopSettingsActionResult =
  | { ok: true }
  | { ok: false; message: string }

/** Mentés: csak owner/admin (vezetői jog). */
export async function upsertWorkshopSettingsAction(
  input: WorkshopSettings
): Promise<WorkshopSettingsActionResult> {
  const ctx = await requireWritableTenant()
  if (!ctx.ok) return { ok: false, message: ctx.message }

  if (ctx.user.role !== 'owner' && ctx.user.role !== 'admin') {
    return {
      ok: false,
      message: 'Csak tulajdonos vagy adminisztrátor módosíthatja.'
    }
  }

  const next: WorkshopSettings = {
    elzartRahagyas: Boolean(input.elzartRahagyas),
    minElzart: Number(input.minElzart),
    nyersRahagyas: Boolean(input.nyersRahagyas),
    minNyers: Number(input.minNyers),
    osszevonas: Boolean(input.osszevonas),
    hasitas: Number(input.hasitas)
  }

  const fieldErrors = validateWorkshopSettings(next)
  if (Object.keys(fieldErrors).length) {
    return {
      ok: false,
      message: Object.values(fieldErrors)[0] ?? 'Érvénytelen érték.'
    }
  }

  const tenantId = ctx.user.tenantId!
  const { error } = await ctx.supabase.from('tenant_workshop_settings').upsert(
    {
      tenant_id: tenantId,
      elzart_rahagyas: next.elzartRahagyas,
      min_elzart: Math.round(next.minElzart),
      nyers_rahagyas: next.nyersRahagyas,
      min_nyers: Math.round(next.minNyers),
      osszevonas: next.osszevonas,
      hasitas: Math.round(next.hasitas),
      updated_at: new Date().toISOString()
    },
    { onConflict: 'tenant_id' }
  )

  if (error) {
    console.error('upsertWorkshopSettingsAction', error.message)
    return { ok: false, message: 'Nem sikerült menteni a műhelyszabályokat.' }
  }

  revalidatePath(PATH)
  return { ok: true }
}
