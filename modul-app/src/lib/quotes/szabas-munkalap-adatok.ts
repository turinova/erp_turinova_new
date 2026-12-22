import type { SupabaseClient } from '@supabase/supabase-js'

import { getTenantCompany, getTenantOpeningHours } from '@/lib/company/queries'
import { munkalapAtvetelFromCompany } from '@/lib/opti/munkalap-atvetel'
import {
  loadMunkalapCegLogoDataUrl,
  loadMunkalapTurinovaLogoDataUrl
} from '@/lib/opti/munkalap-print-logo-server'
import { buildMunkalapElzarok } from '@/lib/opti/munkalap-elzarok'
import { listOptiEdgeMaterials } from '@/lib/opti/queries'
import { loadQuoteEdgeLinesForMunkalap } from '@/lib/quotes/munkalap-edge-lines'
import {
  loadQuoteBruttoOsszesen,
  loadQuoteElolegOsszesen,
  loadQuoteMaterialQtyForMunkalap,
  loadQuoteSzolgaltatasokForMunkalap
} from '@/lib/quotes/munkalap-mennyiseg'

export type SzabasMunkalapAdatok = {
  companyName: string | null
  companyAtvetel: ReturnType<typeof munkalapAtvetelFromCompany> | null
  companyLogoDataUrl: string | null
  turinovaLogoDataUrl: string | null
  elzarok: ReturnType<typeof buildMunkalapElzarok>
  anyagMennyiseg: Awaited<ReturnType<typeof loadQuoteMaterialQtyForMunkalap>>
  bruttoOsszesen: number | null
  szolgaltatasok: Awaited<ReturnType<typeof loadQuoteSzolgaltatasokForMunkalap>>
}

/** Nyomtatási csomag. Az előleg nincs benne: azt a kattintás kéri frissen. */
export async function loadSzabasMunkalapAdatok(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string
): Promise<SzabasMunkalapAdatok> {
  const [company, openingHours, edgeMaterials, edgeLines, anyagMennyiseg, bruttoOsszesen, szolgaltatasok] =
    await Promise.all([
      getTenantCompany(supabase, tenantId).catch(() => null),
      getTenantOpeningHours(supabase, tenantId).catch(() => null),
      listOptiEdgeMaterials(supabase, tenantId),
      loadQuoteEdgeLinesForMunkalap(supabase, quoteId),
      loadQuoteMaterialQtyForMunkalap(supabase, quoteId),
      loadQuoteBruttoOsszesen(supabase, quoteId),
      loadQuoteSzolgaltatasokForMunkalap(supabase, quoteId)
    ])

  const [companyLogoDataUrl, turinovaLogoDataUrl] = await Promise.all([
    loadMunkalapCegLogoDataUrl(tenantId, company?.logo_url ?? null),
    loadMunkalapTurinovaLogoDataUrl()
  ])

  return {
    companyName: company?.name?.trim() || null,
    companyAtvetel: munkalapAtvetelFromCompany(company, openingHours) ?? null,
    companyLogoDataUrl,
    turinovaLogoDataUrl,
    elzarok: buildMunkalapElzarok(edgeLines, edgeMaterials),
    anyagMennyiseg,
    bruttoOsszesen,
    szolgaltatasok
  }
}

export async function loadSzabasElolegFrissen(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string
): Promise<number> {
  return loadQuoteElolegOsszesen(supabase, quoteId, tenantId)
}
