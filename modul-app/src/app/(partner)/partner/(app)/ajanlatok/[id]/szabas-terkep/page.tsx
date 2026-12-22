import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { SzabasTerkepClient } from '@/components/quotes/szabas-terkep-client'
import { partnerServerHref } from '@/lib/auth/partner-href-server'
import { getPartnerSession } from '@/lib/auth/partner-session'
import { PARTNER_LOGIN_PATH, PARTNER_SETTINGS_PATH } from '@/lib/auth/surface'
import { loadSzabasTerkepPageData } from '@/lib/quotes/szabas-terkep-page-load'
import { partnerQuoteTabTitle } from '@/lib/seo/tab-titles'
import { createClient } from '@/lib/supabase/server'

type Params = Promise<{ id: string }>

export async function generateMetadata({
  params
}: {
  params: Params
}): Promise<Metadata> {
  const { id } = await params
  const session = await getPartnerSession()
  if (!session) return { title: 'Szabás térkép' }
  const supabase = await createClient()
  if (!supabase) return { title: 'Szabás térkép' }
  const label = await partnerQuoteTabTitle(supabase, session.id, id, 'quote')
  return { title: label ? `Szabás térkép · ${label}` : 'Szabás térkép' }
}

export default async function PartnerSzabasTerkepPage({
  params
}: {
  params: Params
}) {
  const { id } = await params
  const session = await getPartnerSession()
  if (!session) {
    redirect(await partnerServerHref(PARTNER_LOGIN_PATH))
  }

  const tenantId = session.selectedTenantId
  if (!tenantId) {
    redirect(await partnerServerHref(PARTNER_SETTINGS_PATH))
  }

  const supabase = await createClient()
  if (!supabase) notFound()

  const data = await loadSzabasTerkepPageData(supabase, tenantId, id, {
    partnerMode: true
  })
  if (!data) notFound()

  const { quote } = data
  const exitHref = await partnerServerHref(`/ajanlatok/${quote.id}`)

  return (
    <SzabasTerkepClient
      quoteId={quote.id}
      quoteNumber={quote.quote_number}
      orderNumber={quote.order_number}
      productionDate={quote.production_date}
      barcode={quote.barcode}
      customerName={quote.customer?.name?.trim() || '—'}
      customerMobile={quote.customer?.mobile ?? null}
      customerEmail={quote.customer?.email ?? null}
      projectName={quote.project_name}
      exitHref={exitHref}
      quoteStatus={quote.status}
      persistEnabled={false}
      initialMachineId={data.initialMachineId}
      panels={quote.panels}
      sheetMaterials={data.sheetMaterials}
      edgeMaterials={data.edgeMaterials}
      machines={data.machines}
      workshopCsikok={data.workshopCsikok}
      companyName={data.companyName}
      initialBoot={data.initialBoot}
    />
  )
}
