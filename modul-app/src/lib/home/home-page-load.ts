import type { SupabaseClient } from '@supabase/supabase-js'

import { getHomePageData, type HomePageData } from '@/lib/home/chart-queries'
import {
  getHomeKioskInbox,
  type HomeKioskInboxRow
} from '@/lib/home/kiosk-inbox'
import {
  getHomeKpiBundle,
  type HomeKpiBundle
} from '@/lib/home/kpi-queries'
import {
  getHomePartnerPortalInbox,
  type HomePartnerPortalInboxRow
} from '@/lib/home/partner-portal-inbox'
import { FOOTCOUNTER_PAGE } from '@/lib/footcounter/types'
import { getFootcounterHomeSlim } from '@/lib/footcounter/queries'
import type { FootcounterHomeSlim } from '@/lib/footcounter/types'
import { JELENLET_PAGE_KEYS } from '@/lib/jelenlet/types'
import { LAPSZABASZAT_PAGE_KEYS } from '@/lib/lapszabaszat/types'

/** Home „Tegnapi bolt” — NAV/OPG forgalom; Ingyenesben nincs. */
export const HOME_BOLT_YESTERDAY_PAGE = '/penzugy/forgalom' as const

export type HomeFeatureFlags = {
  hasFootcounter: boolean
  hasLapszabaszat: boolean
  hasJelenlet: boolean
  /** `/penzugy/forgalom` — különben ne mutassuk az üres „Tegnapi bolt” blokkot. */
  hasBoltYesterday: boolean
  hasPartnerOrders: boolean
}

export type HomePagePayload = {
  kpis: HomeKpiBundle
  charts: HomePageData | null
  footcounter: FootcounterHomeSlim | null
  partnerInbox: HomePartnerPortalInboxRow[]
  kioskInbox: { rows: HomeKioskInboxRow[]; total: number }
}

/**
 * Feature flags a session page listából — 0 entitlement DB roundtrip.
 * Partner inbox: feature_key ritkán page; ha nincs jel, a query üresen olcsó.
 */
export function homeFlagsFromSessionPages(pages: Iterable<string>): HomeFeatureFlags {
  const set = new Set(pages)
  const hasJelenlet = JELENLET_PAGE_KEYS.some((p) => set.has(p))
  const hasFootcounter = set.has(FOOTCOUNTER_PAGE)
  const hasLapszabaszat = LAPSZABASZAT_PAGE_KEYS.some((p) => set.has(p))
  const hasBoltYesterday = set.has(HOME_BOLT_YESTERDAY_PAGE)
  // Partner feature ritkán page_key — üres inbox query olcsó, ne hagyjuk ki.
  const hasPartnerOrders = true
  return {
    hasFootcounter,
    hasLapszabaszat,
    hasJelenlet,
    hasBoltYesterday,
    hasPartnerOrders
  }
}

/**
 * Párhuzamos home payload. Chartok csak lapszabászattal (különben felesleges DB).
 */
export async function loadHomePagePayload(
  supabase: SupabaseClient,
  tenantId: string,
  flags: HomeFeatureFlags,
  opts: { includeCharts: boolean } = { includeCharts: true }
): Promise<HomePagePayload> {
  const wantCharts = opts.includeCharts && flags.hasLapszabaszat

  const [kpis, charts, footcounter, partnerInbox, kioskInbox] =
    await Promise.all([
      getHomeKpiBundle(supabase, tenantId, {
        includeJelenlet: flags.hasJelenlet,
        includeLapszabaszat: flags.hasLapszabaszat,
        includeBoltYesterday: flags.hasBoltYesterday
      }),
      wantCharts
        ? getHomePageData(supabase, tenantId, 0).catch((err) => {
            console.error('home charts', err)
            return null
          })
        : Promise.resolve(null),
      flags.hasFootcounter
        ? getFootcounterHomeSlim(supabase, tenantId)
        : Promise.resolve(null),
      flags.hasPartnerOrders
        ? getHomePartnerPortalInbox(supabase, tenantId, 10)
        : Promise.resolve([] as HomePartnerPortalInboxRow[]),
      flags.hasLapszabaszat
        ? getHomeKioskInbox(supabase, tenantId, 10)
        : Promise.resolve({ rows: [] as HomeKioskInboxRow[], total: 0 })
    ])

  return { kpis, charts, footcounter, partnerInbox, kioskInbox }
}
