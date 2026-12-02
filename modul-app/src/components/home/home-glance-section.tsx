import { BelepokHomeCard } from '@/components/home/belepok-home-card'
import { HomeBoltYesterday } from '@/components/home/home-bolt-yesterday'
import {
  JelenletGlance,
  LapszabaszatGlance,
  SalesGlance
} from '@/components/home/home-kpi-strip'
import { KioskInboxCard } from '@/components/home/kiosk-inbox-card'
import { PartnerPortalInboxCard } from '@/components/home/partner-portal-inbox-card'
import type { HomePagePayload } from '@/lib/home/home-page-load'

export function HomeGlanceSection({ data }: { data: HomePagePayload }) {
  const { kpis, footcounter, partnerInbox, kioskInbox } = data
  const hasGlance =
    Boolean(kpis.jelenlet) ||
    Boolean(footcounter) ||
    Boolean(kpis.boltYesterday) ||
    Boolean(kpis)

  if (!hasGlance) {
    return (
      <>
        <KioskInboxCard rows={kioskInbox.rows} total={kioskInbox.total} />
        <PartnerPortalInboxCard rows={partnerInbox} />
      </>
    )
  }

  return (
    <div className="mb-5 space-y-4">
      {kpis.jelenlet ? <JelenletGlance jelenlet={kpis.jelenlet} /> : null}
      {footcounter ? <BelepokHomeCard data={footcounter} /> : null}
      <KioskInboxCard rows={kioskInbox.rows} total={kioskInbox.total} />
      <PartnerPortalInboxCard rows={partnerInbox} />
      {kpis.boltYesterday ? (
        <HomeBoltYesterday data={kpis.boltYesterday} />
      ) : null}
      {kpis.lapszabaszat ? (
        <LapszabaszatGlance k={kpis.lapszabaszat} />
      ) : (
        <SalesGlance sales={kpis.sales} lapszabaszat={null} />
      )}
    </div>
  )
}

export function HomeGlanceSkeleton() {
  return (
    <div className="mb-5 space-y-4" aria-busy="true" aria-label="Betöltés">
      <div className="h-24 animate-pulse rounded-md border border-border bg-subtle" />
      <div className="h-40 animate-pulse rounded-md border border-border bg-subtle" />
      <div className="h-24 animate-pulse rounded-md border border-border bg-subtle" />
    </div>
  )
}
