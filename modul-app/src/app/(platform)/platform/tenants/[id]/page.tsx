import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { FootcounterDevicesPanel } from '@/components/platform/footcounter-devices-panel'
import { PlatformJelenletDevicesPanel } from '@/components/platform/jelenlet-devices-panel'
import { TenantDetailClient } from '@/components/platform/tenant-detail-client'
import { TenantEntitlementsPanel } from '@/components/platform/tenant-entitlements-panel'
import { TenantFeatureOverridesPanel } from '@/components/platform/tenant-feature-overrides-panel'
import { listTenantPlatformAudit } from '@/lib/platform/audit'
import { requirePlatformAdmin } from '@/lib/platform/auth'
import {
  listProductPlans,
  getTenantEntitlementState
} from '@/lib/platform/entitlement-queries'
import { listFootcounterDevicesForTenant } from '@/lib/footcounter/queries'
import { FOOTCOUNTER_FEATURE } from '@/lib/footcounter/types'
import { listJelenletDevicesForTenant } from '@/lib/jelenlet/device-queries'
import { JELENLET_FEATURE } from '@/lib/jelenlet/types'
import { LAPSZABASZAT_FEATURE } from '@/lib/lapszabaszat/types'
import { ph } from '@/lib/platform/platform-href-server'
import { getPlatformTenantDetail } from '@/lib/platform/queries'
import { getTenantReportMetrics } from '@/lib/platform/tenant-report-queries'
import { platformTenantTabTitle } from '@/lib/seo/tab-titles'

type Params = Promise<{ id: string }>
type SearchParams = Promise<{ view?: string; period?: string }>

export async function generateMetadata({
  params
}: {
  params: Params
}): Promise<Metadata> {
  const { id } = await params
  const ctx = await requirePlatformAdmin()
  if (!ctx.ok) return { title: 'Cég' }
  const label = await platformTenantTabTitle(ctx.admin, id)
  return { title: label ?? 'Cég' }
}

export default async function PlatformTenantDetailPage({
  params,
  searchParams
}: {
  params: Params
  searchParams: SearchParams
}) {
  const { id } = await params
  const sp = await searchParams
  const ctx = await requirePlatformAdmin()
  if (!ctx.ok) {
    return (
      <p className="text-body text-danger-ink" role="alert">
        {ctx.message}
      </p>
    )
  }

  const detail = await getPlatformTenantDetail(ctx.admin, id)
  if (!detail) notFound()

  const [
    entitlements,
    plans,
    auditRows,
    tenantsHref,
    fcDevices,
    jlDevices,
    report
  ] = await Promise.all([
    getTenantEntitlementState(ctx.admin, id),
    listProductPlans(ctx.admin),
    listTenantPlatformAudit(ctx.admin, id),
    ph('/tenants'),
    listFootcounterDevicesForTenant(ctx.admin, id),
    listJelenletDevicesForTenant(ctx.admin, id),
    getTenantReportMetrics(ctx.admin, id, {
      view: sp.view,
      period: sp.period
    })
  ])

  const footcounterEnabled = entitlements.entitledKeys.includes(
    FOOTCOUNTER_FEATURE
  )
  const jelenletEnabled = entitlements.entitledKeys.includes(JELENLET_FEATURE)
  const showPartnerOps =
    entitlements.entitledKeys.includes(LAPSZABASZAT_FEATURE) ||
    entitlements.plan?.key === 'muhely'

  return (
    <div className="space-y-3">
      <Link
        href={tenantsHref}
        className="text-hint text-ink-secondary no-underline hover:underline"
      >
        ← Cégek
      </Link>
      <TenantDetailClient
        tenant={detail.tenant}
        kpis={detail.kpis}
        members={detail.members}
        company={detail.company}
        auditRows={auditRows}
        planLabel={entitlements.plan?.name ?? null}
        showPartnerOps={showPartnerOps}
        report={report}
        entitlementsSlot={
          <TenantEntitlementsPanel
            tenantId={id}
            plans={plans}
            currentPlanId={entitlements.plan?.id ?? null}
            entitledCount={entitlements.entitledKeys.length}
            addons={entitlements.addons}
          />
        }
        featureOverridesSlot={
          <TenantFeatureOverridesPanel
            tenantId={id}
            features={entitlements.features}
          />
        }
        devicesSlot={
          <div className="space-y-3">
            <FootcounterDevicesPanel
              tenantId={id}
              devices={fcDevices}
              addonEnabled={footcounterEnabled}
            />
            <PlatformJelenletDevicesPanel
              tenantId={id}
              devices={jlDevices}
              addonEnabled={jelenletEnabled}
            />
          </div>
        }
      />
    </div>
  )
}
