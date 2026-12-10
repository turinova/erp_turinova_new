/**
 * Tenant Előfizetés — modul katalógus (nincs ár, nincs self-serve).
 * Forrás: docs/21, docs/33, docs/70, plan-bundles.ts
 */

import {
  bundledAddonKeysForPlan,
  INGYENES_MAG_LABELS,
  isPlanKey,
  type PlanKey
} from '@/lib/platform/plan-bundles'
import { WEBSHOP_ENABLED } from '@/lib/webshop/enabled'

export type SubscriptionExtra = {
  key: string
  name: string
}

/** Modul státusz a tenant Előfizetés UI-n. */
export type SubscriptionModuleStatus = 'active' | 'included' | 'available'

export type SubscriptionModule = {
  key: string
  name: string
  blurb: string
  status: SubscriptionModuleStatus
}

/** Tenantnek mutatott modulok — sorrend = UI sorrend. */
const MODULE_CATALOG: ReadonlyArray<{
  key: string
  name: string
  blurb: string
}> = [
  {
    key: 'jelenlet',
    name: 'Jelenlét',
    blurb: 'Dolgozói jelenlét, műszakok, terminál.'
  },
  {
    key: 'footcounter',
    name: 'Belépőszámláló',
    blurb: 'Bejárati forgalom élő adatokkal.'
  },
  {
    key: 'pda_pos',
    name: 'PDA',
    blurb: 'Mobil pénztár / raktár PDA felület.'
  },
  {
    key: 'lapszabaszat',
    name: 'Lapszabászat',
    blurb: 'Opti, ajánlat, megrendelés, partner.'
  },
  {
    key: 'partner_orders',
    name: 'Partner rendelések',
    blurb: 'Partner portál rendeléskezelés.'
  },
  {
    key: 'quote_ready_sms',
    name: 'Kész értesítő SMS',
    blurb: 'SMS, ha az ajánlat / munka kész.'
  },
  {
    key: 'kezi_rendelesek',
    name: 'Kézi rendelések',
    blurb: 'Bolti várólista, megjött + átadás.'
  },
  {
    key: 'webshop',
    name: 'Webshop',
    blurb: 'Webáruház kapcsolódás és katalógus.'
  }
]

const HIDE_LEGACY = new Set(['pos', 'product_labels', 'beszerzes'])

const EXTRA_LABEL: Record<string, string> = Object.fromEntries(
  MODULE_CATALOG.map((m) => [m.key, m.name])
)

export function normalizePlanKey(
  key: string | null | undefined
): PlanKey | null {
  if (!key) return null
  if (key === 'alap') return 'bolt'
  if (isPlanKey(key)) return key
  return null
}

export function extraDisplayName(key: string, fallback: string): string {
  return EXTRA_LABEL[key] ?? fallback
}

/** Tenant Előfizetés — rövid plan kontextus (nem fő tartalom). */
export function tenantPlanBlurb(planKey: PlanKey | null): string {
  switch (planKey) {
    case 'ingyenes':
      return 'Alap modulok a cégedhez — bővítés supporttal.'
    case 'bolt':
      return 'Pénztár, készlet, beszerzés, ügyfélrendelés és számla.'
    case 'bolt_plus':
      return 'Bolt, plusz PDA, jelenlét és belépőszámláló.'
    case 'muhely':
      return 'Bolt, plusz lapszabászat és partner rendelések.'
    case 'pro':
      return 'Bolt+, plusz elsőbbségi segítség.'
    default:
      return 'A modulokat a support állítja be.'
  }
}

export function tenantPlanLabel(planKey: PlanKey): string {
  switch (planKey) {
    case 'ingyenes':
      return 'Ingyenes'
    case 'bolt':
      return 'Bolt'
    case 'bolt_plus':
      return 'Bolt+'
    case 'muhely':
      return 'Műhely'
    case 'pro':
      return 'Pro'
  }
}

/** Mag funkciók — olvasható lista (nem kapcsolgató). */
export function tenantMagLabels(): readonly string[] {
  return INGYENES_MAG_LABELS
}

/**
 * Planen kívüli, bekapcsolt add-onok (à la carte) — legacy.
 */
export function filterSubscriptionExtras(input: {
  planKey: PlanKey | null
  enabled: Array<{ key: string; name: string }>
}): SubscriptionExtra[] {
  const bundled = new Set(bundledAddonKeysForPlan(input.planKey))
  return input.enabled
    .filter((a) => {
      if (bundled.has(a.key)) return false
      if (a.key === 'webshop' && !WEBSHOP_ENABLED) return false
      if (HIDE_LEGACY.has(a.key)) return false
      return true
    })
    .map((a) => ({
      key: a.key,
      name: extraDisplayName(a.key, a.name)
    }))
}

/**
 * Teljes modul katalógus státuszokkal a tenant UI-hoz.
 * active = bekapcsolt (à la carte vagy bundel enable)
 * included = plan bundelben, de még nincs tenant_addons sor (ritka)
 * available = nincs
 */
export function buildSubscriptionModules(input: {
  planKey: PlanKey | null
  enabledKeys: ReadonlySet<string> | readonly string[]
}): SubscriptionModule[] {
  const enabled = new Set(
    Array.isArray(input.enabledKeys)
      ? input.enabledKeys
      : [...input.enabledKeys]
  )
  const bundled = new Set(bundledAddonKeysForPlan(input.planKey))

  return MODULE_CATALOG.filter((m) => {
    if (m.key === 'webshop' && !WEBSHOP_ENABLED) return false
    return true
  }).map((m) => {
    let status: SubscriptionModuleStatus
    if (enabled.has(m.key)) {
      status = bundled.has(m.key) ? 'included' : 'active'
    } else if (bundled.has(m.key)) {
      status = 'included'
    } else {
      status = 'available'
    }
    return {
      key: m.key,
      name: m.name,
      blurb: m.blurb,
      status
    }
  })
}

export function moduleStatusLabel(status: SubscriptionModuleStatus): string {
  switch (status) {
    case 'active':
      return 'Bekapcsolva'
    case 'included':
      return 'Csomagban'
    case 'available':
      return 'Nem aktív'
  }
}
