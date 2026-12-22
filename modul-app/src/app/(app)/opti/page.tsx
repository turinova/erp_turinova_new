import type { Metadata } from 'next'
import Link from 'next/link'

import { OptiWorkspaceClient } from '@/components/opti/opti-workspace-client'
import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { getSessionUser } from '@/lib/auth/session'
import {
  getCuttingFee,
  toOptiCuttingFeeConfig
} from '@/lib/cutting-fees/queries'
import { listCustomersForSelect } from '@/lib/customers/queries'
import {
  listOptiEdgeMaterials,
  listOptiSheetMaterials
} from '@/lib/opti/queries'
import { optiGabbianiProfile } from '@/lib/opti/opti-gabbiani'
import { getQuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import { createClient } from '@/lib/supabase/server'
import { getWorkshopSettings } from '@/lib/workshop-settings/queries'
import { workshopToCsikok } from '@/lib/workshop-settings/types'

export const metadata: Metadata = {
  title: 'Opti'
}

type SearchParams = Promise<{
  quote_id?: string
}>

export default async function OptiPage({
  searchParams
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  const quoteId = params.quote_id?.trim() || null
  const user = await getSessionUser()

  let loadError: string | null = null
  let sheetMaterials: Awaited<ReturnType<typeof listOptiSheetMaterials>> = []
  let edgeMaterials: Awaited<ReturnType<typeof listOptiEdgeMaterials>> = []
  let cuttingFee: ReturnType<typeof toOptiCuttingFeeConfig> = null
  let customers: Awaited<ReturnType<typeof listCustomersForSelect>> = []
  let initialEdit: Awaited<ReturnType<typeof getQuoteForOptiEdit>> = null
  let editLoadError: string | null = null
  let savosProfile: ReturnType<typeof optiGabbianiProfile> = null

  if (user?.tenantId && !user.isDevSession) {
    const supabase = await createClient()
    if (supabase) {
      try {
        const [sheets, edges, feeRow, customerRows, machineRows, workshop] =
          await Promise.all([
            listOptiSheetMaterials(supabase, user.tenantId),
            listOptiEdgeMaterials(supabase, user.tenantId),
            getCuttingFee(supabase, user.tenantId),
            listCustomersForSelect(supabase, user.tenantId),
            supabase
              .from('production_machines')
              .select('id, name, priority, cut_controller, cut_settings, active')
              .eq('tenant_id', user.tenantId)
              .eq('active', true)
              .is('deleted_at', null),
            getWorkshopSettings(supabase, user.tenantId)
          ])
        if (machineRows.error) {
          loadError = 'A gyártógépek nem olvashatók.'
        } else {
          sheetMaterials = sheets
          edgeMaterials = edges
          cuttingFee = toOptiCuttingFeeConfig(feeRow)
          customers = customerRows
          savosProfile = optiGabbianiProfile(
            machineRows.data ?? [],
            workshopToCsikok(workshop)
          )
        }

        if (quoteId && !loadError) {
          const edit = await getQuoteForOptiEdit(
            supabase,
            user.tenantId,
            quoteId,
            sheetMaterials,
            edgeMaterials
          )
          if (!edit) {
            editLoadError = 'Az árajánlat nem található, vagy nincs hozzáférésed.'
          } else if (!edit.editable) {
            editLoadError =
              edit.warnings[0] ??
              'Ez a dokumentum nem szerkeszthető Optiból.'
            initialEdit = edit
          } else {
            initialEdit = edit
          }
        }
      } catch (err) {
        loadError =
          err instanceof Error
            ? err.message
            : 'Nem sikerült betölteni az Opti adatokat.'
      }
    } else {
      loadError = 'Az adatbázis kapcsolat nem elérhető.'
    }
  } else if (user?.isDevSession) {
    loadError =
      'Dev bypass módban nincs tenant adatbázis. Kapcsold be a Supabase env-et, és futtasd a migrációkat.'
  } else if (!user?.tenantId) {
    loadError = 'Nincs kiválasztott cég. Válassz tenancy-t, majd nyisd meg újra az Optit.'
  }

  if (loadError) {
    return (
      <div className="space-y-3">
        <PageHeader
          title="Opti"
          description="Adj hozzá panelt. Az optimalizálás és a mentés később jön."
        />
        <p
          className="max-w-xl rounded-md border border-danger/30 bg-danger-soft p-3 text-body text-danger-ink"
          role="alert"
        >
          {loadError}
        </p>
        <p className="max-w-xl text-body text-ink-secondary">
          Szükséges migrációk:{' '}
          <code className="text-hint">sheet_materials</code>,{' '}
          <code className="text-hint">edge_materials</code>.
        </p>
        <Link
          href="/torzsadatok/alapanyagok/tablas-anyagok"
          className="inline-flex h-8 w-fit items-center justify-center rounded-md border border-border bg-surface px-3 text-[13px] font-medium text-ink hover:bg-subtle"
        >
          Táblás anyagok
        </Link>
      </div>
    )
  }

  return (
    <OptiWorkspaceClient
      tenantId={user!.tenantId!}
      sheetMaterials={sheetMaterials}
      edgeMaterials={edgeMaterials}
      cuttingFee={cuttingFee}
      customers={customers}
      savosProfile={savosProfile}
      initialEdit={initialEdit}
      editLoadError={editLoadError}
    />
  )
}
