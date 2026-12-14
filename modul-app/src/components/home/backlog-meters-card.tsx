import { MetricCell, MetricRow } from '@/components/home/home-metric-row'

/** Megrendeléslista késés-szűrő — egyezik getBacklogMeters szabályával. */
export const BACKLOG_ORDERS_HREF = '/megrendelesek?overdue=1'

const METERS_HINT = 'Ezekben a rendelésekben'

function formatMeters(n: number) {
  return `${n.toLocaleString('hu-HU', { maximumFractionDigits: 1 })} m`
}

export function BacklogMetersCard({
  cuttingM,
  edgeM,
  orderCount = 0,
  staleOrderCount = 0
}: {
  cuttingM: number
  edgeM: number
  orderCount?: number
  /** >90 napos nyitott lejárat — nem a méter része. */
  staleOrderCount?: number
}) {
  const hasLate = orderCount > 0 || cuttingM > 0 || edgeM > 0
  const orderHint =
    staleOrderCount > 0
      ? orderCount > 0
        ? `+ ${staleOrderCount} nagyon régi`
        : `${staleOrderCount} nagyon régi`
      : orderCount > 0
        ? 'Már késznek kellene lennie'
        : 'Minden időben van'

  return (
    <MetricRow
      title="Késő megrendelések"
      href={BACKLOG_ORDERS_HREF}
      hrefLabel="Lista →"
      cols={3}
    >
      <MetricCell
        label="Rendelés"
        value={String(orderCount)}
        href={BACKLOG_ORDERS_HREF}
        hint={orderHint}
        emphasize={hasLate || staleOrderCount > 0 ? 'danger' : null}
      />
      <MetricCell
        label="Szabás"
        value={formatMeters(cuttingM)}
        href={BACKLOG_ORDERS_HREF}
        hint={METERS_HINT}
        emphasize={cuttingM > 0 ? 'danger' : null}
      />
      <MetricCell
        label="Él"
        value={formatMeters(edgeM)}
        href={BACKLOG_ORDERS_HREF}
        hint={METERS_HINT}
        emphasize={edgeM > 0 ? 'danger' : null}
      />
    </MetricRow>
  )
}
