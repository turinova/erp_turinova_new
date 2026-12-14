'use server'

import { getSessionUser } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import {
  computeProductionSuggestion,
  type ProductionSuggestion
} from '@/lib/quotes/suggest-production'

export type SuggestProductionResult =
  | { ok: true; suggestion: ProductionSuggestion | null }
  | { ok: false; message: string }

export async function suggestQuoteProduction(
  quoteId: string
): Promise<SuggestProductionResult> {
  const id = quoteId?.trim()
  if (!id) return { ok: false, message: 'Hiányzó megrendelés.' }

  const user = await getSessionUser()
  if (!user?.tenantId || !user.hasMembership) {
    return { ok: false, message: 'Nincs aktív céged.' }
  }
  if (user.isDevSession) {
    return {
      ok: false,
      message: 'Dev bypass módban nincs adatbázis. Kapcsold be a Supabase env-et.'
    }
  }

  const supabase = await createClient()
  if (!supabase) {
    return { ok: false, message: 'Az adatbázis kapcsolat nem elérhető.' }
  }

  const { data: quote, error } = await supabase
    .from('quotes')
    .select('id')
    .eq('id', id)
    .eq('tenant_id', user.tenantId)
    .is('deleted_at', null)
    .maybeSingle()

  if (error || !quote) {
    return { ok: false, message: 'A megrendelés nem található.' }
  }

  try {
    const suggestion = await computeProductionSuggestion(
      supabase,
      user.tenantId,
      id
    )
    return { ok: true, suggestion }
  } catch (e) {
    console.error('suggestQuoteProduction', e)
    return { ok: false, message: 'Nem sikerült gyártási javaslatot számolni.' }
  }
}
