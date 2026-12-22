import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { SzabasTerkepClient } from '@/components/quotes/szabas-terkep-client'
import { getSessionUser } from '@/lib/auth/session'
import { loadSzabasTerkepPageData } from '@/lib/quotes/szabas-terkep-page-load'
import { quoteTabTitle } from '@/lib/seo/tab-titles'
import { createClient } from '@/lib/supabase/server'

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

  const data = await loadSzabasTerkepPageData(supabase, user.tenantId, id)
  if (!data) notFound()

  const { quote } = data

  return (
    <Suspense fallback={null}>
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
        exitHref={`/ajanlatok/${quote.id}`}
        quoteStatus={quote.status}
        persistEnabled
        initialMachineId={data.initialMachineId}
        productionMachineId={data.productionMachineId}
        productionMachineName={data.productionMachineName}
        gepreTorlesPending={data.gepreTorlesPending}
        panels={quote.panels}
        sheetMaterials={data.sheetMaterials}
        edgeMaterials={data.edgeMaterials}
        machines={data.machines}
        workshopCsikok={data.workshopCsikok}
        companyName={data.companyName}
        initialBoot={data.initialBoot}
      />
    </Suspense>
  )
}
