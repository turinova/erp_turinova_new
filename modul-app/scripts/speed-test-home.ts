/**
 * /home dashboard speed test — mirrors page.tsx data load shapes.
 *
 * Usage:
 *   npm run speed-test:home
 *   SPEED_TEST_TENANT_ID=... npm run speed-test:home
 *   HOME_SPEED_MODE=waterfall|parallel|both npm run speed-test:home
 *
 * Writes JSON summary to bench/home-speed-latest.json
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { getHomePageData } from '../src/lib/home/chart-queries'
import {
  getHomeKioskInbox
} from '../src/lib/home/kiosk-inbox'
import { getHomeKpiBundle } from '../src/lib/home/kpi-queries'
import {
  getHomePartnerPortalInbox,
  tenantHasPartnerOrders
} from '../src/lib/home/partner-portal-inbox'
import { tenantHasFootcounter } from '../src/lib/footcounter/entitlement'
import { getFootcounterHomeSlim } from '../src/lib/footcounter/queries'
import { tenantHasJelenlet } from '../src/lib/jelenlet/entitlement'
import { tenantHasLapszabaszat } from '../src/lib/lapszabaszat/entitlement'
import {
  loadHomePagePayload,
  type HomeFeatureFlags
} from '../src/lib/home/home-page-load'

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const TENANT_ID = process.env.SPEED_TEST_TENANT_ID || ''
const MODE = (process.env.HOME_SPEED_MODE || 'both').toLowerCase()
const RUNS = Number(process.env.HOME_SPEED_RUNS || 4)

const TARGETS = {
  waterfallWarmMs: 2500,
  parallelWarmMs: 900,
  glanceWarmMs: 700
}

function ms(start: number) {
  return Math.round(performance.now() - start)
}

function pct(sorted: number[], p: number) {
  if (sorted.length === 0) return null
  const i = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  )
  return sorted[i]!
}

async function timed(label: string, fn: () => Promise<unknown>, runs = RUNS) {
  const samples: number[] = []
  const coldStart = performance.now()
  await fn()
  const coldMs = ms(coldStart)
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now()
    await fn()
    samples.push(ms(t0))
  }
  const sorted = [...samples].sort((a, b) => a - b)
  return {
    label,
    coldMs,
    warmMedianMs: pct(sorted, 50),
    warmP95Ms: pct(sorted, 95),
    samples
  }
}

async function resolveFlags(
  supabase: SupabaseClient,
  tenantId: string
): Promise<HomeFeatureFlags> {
  if (process.env.HOME_SPEED_FORCE_FLAGS === '1') {
    return {
      hasFootcounter: true,
      hasLapszabaszat: true,
      hasJelenlet: true,
      hasBoltYesterday: true,
      hasPartnerOrders: true
    }
  }
  const [hasFootcounter, hasLapszabaszat, hasJelenlet, hasPartnerOrders] =
    await Promise.all([
      tenantHasFootcounter(supabase, tenantId),
      tenantHasLapszabaszat(supabase, tenantId),
      tenantHasJelenlet(supabase, tenantId),
      tenantHasPartnerOrders(supabase, tenantId)
    ])
  return {
    hasFootcounter,
    hasLapszabaszat,
    hasJelenlet,
    hasBoltYesterday: true,
    hasPartnerOrders
  }
}

/** Legacy page.tsx waterfall (pre-perf): entitlements → kpis → charts → foot → inbox. */
async function loadWaterfall(
  supabase: SupabaseClient,
  tenantId: string,
  flags: HomeFeatureFlags
) {
  // Entitlement roundtrips (skip when FORCE_FLAGS — still count 0ms path separately)
  if (process.env.HOME_SPEED_FORCE_FLAGS !== '1') {
    await resolveFlags(supabase, tenantId)
  } else {
    await Promise.all([
      tenantHasFootcounter(supabase, tenantId),
      tenantHasLapszabaszat(supabase, tenantId),
      tenantHasJelenlet(supabase, tenantId),
      tenantHasPartnerOrders(supabase, tenantId)
    ])
  }

  const kpis = await getHomeKpiBundle(supabase, tenantId, {
    includeJelenlet: flags.hasJelenlet,
    includeLapszabaszat: flags.hasLapszabaszat,
    includeBoltYesterday: flags.hasBoltYesterday
  })

  let charts = null
  try {
    // Legacy always fetched charts even without lapszabászat
    charts = await getHomePageData(supabase, tenantId, 0)
  } catch {
    charts = null
  }

  const footcounter = flags.hasFootcounter
    ? await getFootcounterHomeSlim(supabase, tenantId)
    : null

  const [partnerInbox, kioskInbox] = await Promise.all([
    flags.hasPartnerOrders
      ? getHomePartnerPortalInbox(supabase, tenantId, 10)
      : Promise.resolve([]),
    flags.hasLapszabaszat
      ? getHomeKioskInbox(supabase, tenantId, 10)
      : Promise.resolve({ rows: [], total: 0 })
  ])

  return {
    flags,
    kpis,
    charts,
    footcounter,
    partnerInbox,
    kioskInbox
  }
}

async function main() {
  if (!URL || !SERVICE) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
    process.exit(1)
  }

  const admin = createClient(URL, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false }
  })

  let tenantId = TENANT_ID
  if (!tenantId) {
    const { data } = await admin
      .from('tenant_memberships')
      .select('tenant_id')
      .limit(1)
      .maybeSingle()
    tenantId = data?.tenant_id ?? ''
  }
  if (!tenantId) {
    console.error('No tenant found. Set SPEED_TEST_TENANT_ID.')
    process.exit(1)
  }

  console.log('=== /home speed test ===\n')
  console.log(`tenant=${tenantId}`)
  console.log(`mode=${MODE} runs=${RUNS}\n`)

  const flags = await resolveFlags(admin, tenantId)
  console.log('flags', flags)
  console.log(
    `FORCE_FLAGS=${process.env.HOME_SPEED_FORCE_FLAGS === '1' ? '1' : '0'}\n`
  )

  const results: Array<Awaited<ReturnType<typeof timed>>> = []

  if (MODE === 'waterfall' || MODE === 'both') {
    results.push(
      await timed('home waterfall (legacy serial)', () =>
        loadWaterfall(admin, tenantId, flags)
      )
    )
  }

  if (MODE === 'parallel' || MODE === 'both') {
    results.push(
      await timed('home parallel payload', () =>
        loadHomePagePayload(admin, tenantId, flags, { includeCharts: true })
      )
    )
    results.push(
      await timed('home glance only (no charts)', () =>
        loadHomePagePayload(admin, tenantId, flags, { includeCharts: false })
      )
    )
  }

  console.log('--- results ---')
  for (const r of results) {
    let target: number | null = null
    if (r.label.includes('waterfall')) target = TARGETS.waterfallWarmMs
    else if (r.label.includes('glance')) target = TARGETS.glanceWarmMs
    else if (r.label.includes('parallel')) target = TARGETS.parallelWarmMs

    const warm = r.warmMedianMs
    const verdict =
      target == null || warm == null
        ? 'n/a'
        : warm <= target
          ? 'PASS'
          : 'FAIL'
    console.log(
      `${r.label}\n  cold=${r.coldMs}ms  warmMedian=${warm}ms  warmP95=${r.warmP95Ms}ms  samples=[${r.samples.join(', ')}]  target≤${target ?? '—'} ${verdict}`
    )
  }

  const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'bench')
  mkdirSync(outDir, { recursive: true })
  const outPath = join(outDir, 'home-speed-latest.json')
  const payload = {
    at: new Date().toISOString(),
    tenantId,
    mode: MODE,
    flags,
    targets: TARGETS,
    results
  }
  writeFileSync(outPath, JSON.stringify(payload, null, 2))
  console.log(`\nWrote ${outPath}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
