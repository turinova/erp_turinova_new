import type { Metadata } from 'next'

import { WorkshopSettingsForm } from '@/components/workshop-settings/workshop-settings-form'
import { getSessionUser } from '@/lib/auth/session'
import { getWorkshopSettings } from '@/lib/workshop-settings/queries'
import { WORKSHOP_SETTINGS_DEFAULT } from '@/lib/workshop-settings/types'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Műhelyszabályok'
}

export default async function MuhelyszabalyokPage() {
  const user = await getSessionUser()
  const canWrite = Boolean(
    user?.role === 'owner' || user?.role === 'admin'
  )

  let initial = { ...WORKSHOP_SETTINGS_DEFAULT }
  let loadError: string | null = null

  if (user?.tenantId && !user.isDevSession) {
    const supabase = await createClient()
    if (supabase) {
      try {
        initial = await getWorkshopSettings(supabase, user.tenantId)
      } catch (err) {
        loadError =
          err instanceof Error
            ? err.message
            : 'Nem sikerült betölteni a műhelyszabályokat.'
      }
    } else {
      loadError = 'Az adatbázis kapcsolat nem elérhető.'
    }
  } else if (user?.isDevSession) {
    loadError =
      'Dev bypass módban nincs tenant adatbázis. Futtasd a 20261077_tenant_workshop_settings migrációt.'
  }

  if (loadError) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">Műhelyszabályok</h1>
        <p
          className="max-w-xl rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink"
          role="alert"
        >
          {loadError}
        </p>
      </div>
    )
  }

  return <WorkshopSettingsForm initial={initial} canWrite={canWrite} />
}
