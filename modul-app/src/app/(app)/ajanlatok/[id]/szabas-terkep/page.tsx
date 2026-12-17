import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SzabasTerkepClient } from '@/components/quotes/szabas-terkep-client'
import { getSessionUser } from '@/lib/auth/session'
import {
  listOptiEdgeMaterials,
  listOptiSheetMaterials
} from '@/lib/opti/queries'
import { getQuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import { quoteTabTitle } from '@/lib/seo/tab-titles'
import { createClient } from '@/lib/supabase/server'
import { getWorkshopSettings } from '@/lib/workshop-settings/queries'
import { workshopToCsikok } from '@/lib/workshop-settings/types'

type Params = Promise<{ id: string }>

export async function generateMetadata({
  params
}: {
  params: Params
}): Promise<Metadata> {
  const { id } = await params
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) {
    return { title: 'Szabás térkép' }
  }
  const supabase = await createClient()
  if (!supabase) return { title: 'Szabás térkép' }
  const label = await quoteTabTitle(supabase, user.tenantId, id)
  return { title: label ? `Szabás térkép · ${label}` : 'Szabás térkép' }
}

export default async function SzabasTerkepPage({
  params
}: {
  params: Params
}) {
  const { id } = await params
  const user = await getSessionUser()
  if (!user?.tenantId || user.isDevSession) notFound()

  const supabase = await createClient()
  if (!supabase) notFound()

  const [sheetMaterials, edgeMaterials, machineRows, workshop] =
    await Promise.all([
      listOptiSheetMaterials(supabase, user.tenantId),
      listOptiEdgeMaterials(supabase, user.tenantId),
      supabase
        .from('production_machines')
        .select('id, name, machine_type, cut_controller, cut_settings')
        .eq('tenant_id', user.tenantId)
        .eq('active', true)
        .is('deleted_at', null)
        .order('name'),
      getWorkshopSettings(supabase, user.tenantId)
    ])
  const workshopCsikok = workshopToCsikok(workshop)

  const quote = await getQuoteForOptiEdit(
    supabase,
    user.tenantId,
    id,
    sheetMaterials,
    edgeMaterials,
    { loadPanelsWhenLocked: true }
  ).catch((err) => {
    console.error('szabas-terkep quote', err)
    return null
  })

  if (!quote) notFound()

  const machines = (machineRows.data ?? []).map((row) => ({
    id: row.id as string,
    name: String(row.name),
    machine_type: (row.machine_type === 'manual' ? 'manual' : 'auto') as
      | 'manual'
      | 'auto',
    cut_controller:
      row.cut_controller === 'sigma' || row.cut_controller === 'gabbiani'
        ? row.cut_controller
        : null,
    cut_settings:
      row.cut_settings && typeof row.cut_settings === 'object'
        ? (row.cut_settings as Record<string, unknown>)
        : null
  }))

  return (
    <SzabasTerkepClient
      quoteId={quote.id}
      customerName={quote.customer?.name?.trim() || '—'}
      projectName={quote.project_name}
      exitHref={`/ajanlatok/${quote.id}`}
      panels={quote.panels}
      sheetMaterials={sheetMaterials}
      edgeMaterials={edgeMaterials}
      machines={machines}
      workshopCsikok={workshopCsikok}
    />
  )
}
