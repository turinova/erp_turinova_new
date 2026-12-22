import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { SzabasTerkepClient } from '@/components/quotes/szabas-terkep-client'
import { getSessionUser } from '@/lib/auth/session'
import { getTenantCompany, getTenantOpeningHours } from '@/lib/company/queries'
import { munkalapAtvetelFromCompany } from '@/lib/opti/munkalap-atvetel'
import {
  listOptiEdgeMaterials,
  listOptiSheetMaterials
} from '@/lib/opti/queries'
import { buildMunkalapElzarok } from '@/lib/opti/munkalap-elzarok'
import { loadPdfLogos } from '@/lib/pdf/load-pdf-logos'
import { loadQuoteEdgeLinesForMunkalap } from '@/lib/quotes/munkalap-edge-lines'
import {
  loadQuoteBruttoOsszesen,
  loadQuoteElolegOsszesen,
  loadQuoteMaterialQtyForMunkalap,
  loadQuoteSzolgaltatasokForMunkalap
} from '@/lib/quotes/munkalap-mennyiseg'
import { loadQuoteGepreTorlesPending } from '@/lib/quotes/cutting-plan-queries'
import { getQuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import {
  listSzabasCutMachineIds,
  pickSzabasDefaultMachineId
} from '@/lib/quotes/szabas-default-machine'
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

  const [sheetMaterials, edgeMaterials, machineRows, workshop, company, openingHours] =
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
      getWorkshopSettings(supabase, user.tenantId),
      getTenantCompany(supabase, user.tenantId).catch(() => null),
      getTenantOpeningHours(supabase, user.tenantId).catch(() => null)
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

  const { data: prodRow } = await supabase
    .from('quotes')
    .select('production_machine_id, production_machines ( id, name )')
    .eq('id', quote.id)
    .eq('tenant_id', user.tenantId)
    .maybeSingle()

  const prodMachine = (() => {
    const raw = prodRow?.production_machines as
      | { id: string; name: string }
      | { id: string; name: string }[]
      | null
      | undefined
    if (!raw) return null
    return Array.isArray(raw) ? raw[0] ?? null : raw
  })()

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

  const [logos, edgeLines, anyagMennyiseg, bruttoOsszesen, szolgaltatasok, elolegOsszesen, gepreTorlesPending, planRows] = await Promise.all([
    loadPdfLogos(company?.logo_url ?? null),
    loadQuoteEdgeLinesForMunkalap(supabase, quote.id),
    loadQuoteMaterialQtyForMunkalap(supabase, quote.id),
    loadQuoteBruttoOsszesen(supabase, quote.id),
    loadQuoteSzolgaltatasokForMunkalap(supabase, quote.id),
    loadQuoteElolegOsszesen(supabase, quote.id, user.tenantId),
    loadQuoteGepreTorlesPending(supabase, user.tenantId, quote.id).catch(
      () => null
    ),
    supabase
      .from('quote_cutting_plans')
      .select('machine_id, kiadas')
      .eq('tenant_id', user.tenantId)
      .eq('quote_id', quote.id)
  ])
  const elzarok = buildMunkalapElzarok(edgeLines, edgeMaterials)
  const initialMachineId = pickSzabasDefaultMachineId({
    productionMachineId:
      (prodRow?.production_machine_id as string | null) ?? null,
    cutMachineIds: listSzabasCutMachineIds(machines),
    plans: (planRows.data ?? []).map((r) => ({
      machine_id: String(r.machine_id),
      kiadas: Number(r.kiadas) || 0
    }))
  })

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
        initialMachineId={initialMachineId}
        productionMachineId={
          (prodRow?.production_machine_id as string | null) ?? null
        }
        productionMachineName={prodMachine?.name ?? null}
        gepreTorlesPending={gepreTorlesPending}
        panels={quote.panels}
        sheetMaterials={sheetMaterials}
        edgeMaterials={edgeMaterials}
        machines={machines}
        workshopCsikok={workshopCsikok}
        companyName={company?.name?.trim() || null}
        companyAtvetel={munkalapAtvetelFromCompany(company, openingHours) ?? null}
        companyLogoDataUrl={
          logos.tenantCompanyLogoBase64
            ? `data:image/png;base64,${logos.tenantCompanyLogoBase64}`
            : null
        }
        turinovaLogoDataUrl={
          logos.turinovaLogoBase64
            ? `data:image/png;base64,${logos.turinovaLogoBase64}`
            : null
        }
        elzarok={elzarok}
        anyagMennyiseg={anyagMennyiseg}
        bruttoOsszesen={bruttoOsszesen}
        szolgaltatasok={szolgaltatasok}
        elolegOsszesen={elolegOsszesen}
      />
    </Suspense>
  )
}
