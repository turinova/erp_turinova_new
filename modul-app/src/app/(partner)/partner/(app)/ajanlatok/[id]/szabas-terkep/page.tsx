import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { SzabasTerkepClient } from '@/components/quotes/szabas-terkep-client'
import { partnerServerHref } from '@/lib/auth/partner-href-server'
import { getPartnerSession } from '@/lib/auth/partner-session'
import { PARTNER_LOGIN_PATH, PARTNER_SETTINGS_PATH } from '@/lib/auth/surface'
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
import { getQuoteForOptiEdit } from '@/lib/quotes/opti-edit'
import {
  listSzabasCutMachineIds,
  pickSzabasDefaultMachineId
} from '@/lib/quotes/szabas-default-machine'
import { partnerQuoteTabTitle } from '@/lib/seo/tab-titles'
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

  const [sheetMaterials, edgeMaterials, machineRows, workshop, company, openingHours] =
    await Promise.all([
      listOptiSheetMaterials(supabase, tenantId),
      listOptiEdgeMaterials(supabase, tenantId),
      supabase
        .from('production_machines')
        .select('id, name, machine_type, cut_controller, cut_settings')
        .eq('tenant_id', tenantId)
        .eq('active', true)
        .is('deleted_at', null)
        .order('name'),
      getWorkshopSettings(supabase, tenantId),
      getTenantCompany(supabase, tenantId).catch(() => null),
      getTenantOpeningHours(supabase, tenantId).catch(() => null)
    ])
  if (machineRows.error) {
    console.error('partner szabas-terkep machines', machineRows.error.message)
  }
  const workshopCsikok = workshopToCsikok(workshop)

  const quote = await getQuoteForOptiEdit(
    supabase,
    tenantId,
    id,
    sheetMaterials,
    edgeMaterials,
    { partnerMode: true, loadPanelsWhenLocked: true }
  ).catch((err) => {
    console.error('partner szabas-terkep quote', err)
    return null
  })

  if (!quote) notFound()

  const exitHref = await partnerServerHref(`/ajanlatok/${quote.id}`)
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
  const [logos, edgeLines, anyagMennyiseg, bruttoOsszesen, szolgaltatasok, elolegOsszesen, planRows] = await Promise.all([
    loadPdfLogos(company?.logo_url ?? null),
    loadQuoteEdgeLinesForMunkalap(supabase, quote.id),
    loadQuoteMaterialQtyForMunkalap(supabase, quote.id),
    loadQuoteBruttoOsszesen(supabase, quote.id),
    loadQuoteSzolgaltatasokForMunkalap(supabase, quote.id),
    loadQuoteElolegOsszesen(supabase, quote.id, tenantId),
    supabase
      .from('quote_cutting_plans')
      .select('machine_id, kiadas')
      .eq('tenant_id', tenantId)
      .eq('quote_id', quote.id)
  ])
  const elzarok = buildMunkalapElzarok(edgeLines, edgeMaterials)
  const initialMachineId = pickSzabasDefaultMachineId({
    productionMachineId: null,
    cutMachineIds: listSzabasCutMachineIds(machines),
    plans: (planRows.data ?? []).map((r) => ({
      machine_id: String(r.machine_id),
      kiadas: Number(r.kiadas) || 0
    }))
  })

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
      initialMachineId={initialMachineId}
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
  )
}
