import type { SupabaseClient } from '@supabase/supabase-js'

import type { OptiPanelDraft } from '@/lib/opti/panel-draft'
import type { QuoteResult } from '@/lib/opti/quote-calculations'
import type { OptiSheetMaterialOption } from '@/lib/opti/queries'
import { recalculateQuoteFeeTotals } from '@/lib/quotes/fee-totals'
import { materialsToRpcRows, panelsToRpcRows } from '@/lib/quotes/snapshot'

function parsePanelIds(data: unknown): string[] | null {
  if (!Array.isArray(data)) return null
  const ids: string[] = []
  for (const item of data) {
    if (typeof item !== 'string' || item.length === 0) return null
    ids.push(item)
  }
  return ids
}

/**
 * Ajánlat gyerek-sorai (panelek, anyag-, él-, megmunkálás sorok) + díj összesítők.
 * Staff Opti, partner portál és kiosk ugyanezt használja → nincs eltérő árazás-mentés.
 * Előfeltétel: a quote sor létezik. A panelek azonosítója megmarad (RPC, egy tranzakció).
 */
export async function persistOptiQuoteChildren(input: {
  supabase: SupabaseClient
  tenantId: string
  quoteId: string
  panels: OptiPanelDraft[]
  quote: QuoteResult
  sheetMaterials: OptiSheetMaterialOption[]
  logPrefix?: string
}): Promise<
  { ok: true; panelIds: string[] } | { ok: false; message: string }
> {
  const { supabase, tenantId, quoteId } = input
  const log = input.logPrefix ? `${input.logPrefix} ` : ''

  const { data, error } = await supabase.rpc('quote_opti_gyerek_mentes', {
    p_quote_id: quoteId,
    p_panels: panelsToRpcRows(quoteId, input.panels),
    p_materials: materialsToRpcRows(quoteId, input.quote, input.sheetMaterials)
  })

  if (error) {
    console.error(`${log}quote_opti_gyerek_mentes`, error.message)
    return { ok: false, message: 'Nem sikerült menteni a tételeket.' }
  }

  const panelIds = parsePanelIds(data)
  if (!panelIds || panelIds.length !== input.panels.length) {
    console.error(`${log}quote_opti_gyerek_mentes`, 'panel id lista érvénytelen')
    return { ok: false, message: 'Nem sikerült menteni a paneleket.' }
  }

  const feeTotals = await recalculateQuoteFeeTotals(supabase, tenantId, quoteId)
  if (!feeTotals.ok) {
    return { ok: false, message: feeTotals.message }
  }

  return { ok: true, panelIds }
}
