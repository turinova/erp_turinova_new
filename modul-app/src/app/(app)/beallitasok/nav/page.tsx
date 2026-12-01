import type { Metadata } from 'next'

import { NavSettingsForm } from '@/components/nav/nav-settings-form'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { getSessionUser } from '@/lib/auth/session'
import { getTenantCompany } from '@/lib/company/queries'
import { getOrCreateNavSettings } from '@/lib/nav/settings'
import { createClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'NAV kapcsolat'
}

export default async function NavSettingsPage() {
  const user = await getSessionUser()
  const canWrite = Boolean(user?.role && user.role !== 'viewer')

  if (!user?.tenantId || user.isDevSession) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">NAV kapcsolat</h1>
        <p className="text-body text-ink-secondary">Nincs aktív munkamenet.</p>
      </div>
    )
  }

  const supabase = await createClient()
  if (!supabase) {
    return (
      <div className="space-y-3">
        <h1 className="text-h1 text-ink">NAV kapcsolat</h1>
        <p className="text-body text-danger-ink">Nincs adatbázis kapcsolat.</p>
      </div>
    )
  }

  let defaultTax: string | null = null
  try {
    const company = await getTenantCompany(supabase, user.tenantId)
    defaultTax = company?.tax_number ?? null
  } catch {
    defaultTax = null
  }

  let settings
  try {
    settings = await getOrCreateNavSettings(supabase, user.tenantId, defaultTax)
  } catch (err) {
    return (
      <div className="space-y-3">
        <PageHeader title="NAV kapcsolat" />
        <p className="rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink">
          {err instanceof Error
            ? err.message
            : 'Nem sikerült betölteni a beállításokat.'}
        </p>
        <p className="text-body text-ink-secondary">
          Futtasd a{' '}
          <code className="text-hint">20261035_nav_settings_and_forgalom.sql</code>{' '}
          migrációt.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="NAV kapcsolat"
        description="Online számla és pénztárgép napló lekérdezése — bizonylati forgalomhoz."
      />
      <NavSettingsForm initial={settings} canWrite={canWrite} />
    </div>
  )
}
