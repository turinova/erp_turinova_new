import type { BoltDrivers } from '@/lib/nav/forgalom-aggregates'
import { compactFt } from '@/lib/nav/forgalom-range'
import { cn } from '@/lib/utils'

type Props = {
  drivers: BoltDrivers
}

function Side({
  title,
  gross,
  count,
  basket
}: {
  title: string
  gross: number
  count: number
  basket: number | null
}) {
  return (
    <div className="min-w-0 rounded-md border border-border bg-subtle/60 px-3 py-2.5">
      <p className="text-hint text-ink-secondary">{title}</p>
      <p className="mt-1 whitespace-nowrap text-[1.125rem] font-semibold tabular-nums text-ink">
        {compactFt(gross)}
      </p>
      <p className="mt-1 text-hint tabular-nums text-ink-muted">
        {count.toLocaleString('hu-HU')} db
        {basket != null
          ? ` · kosár ${compactFt(Math.round(basket))}`
          : ' · kosár —'}
      </p>
    </div>
  )
}

function DriverBar({
  label,
  deltaLabel,
  pct
}: {
  label: string
  deltaLabel: string
  pct: number | null
}) {
  const mag = pct == null ? 0 : Math.min(100, Math.abs(pct) * 4)
  const positive = (pct ?? 0) > 0
  const negative = (pct ?? 0) < 0
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-hint text-ink-secondary">{label}</span>
        <span
          className={cn(
            'whitespace-nowrap text-hint tabular-nums',
            positive && 'text-success-ink',
            negative && 'text-danger-ink',
            !positive && !negative && 'text-ink-muted'
          )}
        >
          {deltaLabel}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-sm bg-subtle">
        <div
          className={cn(
            'h-full rounded-sm',
            positive && 'bg-ink',
            negative && 'bg-ink-muted',
            !positive && !negative && 'bg-border'
          )}
          style={{ width: `${Math.max(mag, pct == null ? 0 : 6)}%` }}
        />
      </div>
    </div>
  )
}

export function ForgalomBoltDrivers({ drivers }: Props) {
  const hasCurrent = drivers.currentCount > 0 || drivers.currentGross > 0
  if (!hasCurrent) {
    return (
      <section className="rounded-md border border-dashed border-border bg-subtle px-4 py-8">
        <h2 className="text-body font-semibold text-ink">
          Mi változott a boltban?
        </h2>
        <p className="mt-1 text-body text-ink-secondary">
          Még nincs mentett bolti nyugta ebben a hónapban az összevetéshez.
        </p>
      </section>
    )
  }

  return (
    <section className="space-y-3 rounded-md border border-border bg-surface p-3.5">
      <div>
        <h2 className="text-body font-semibold text-ink">
          Mi változott a boltban?
        </h2>
        <p className="mt-0.5 text-hint text-ink-secondary">
          A forgalom változását a vásárlások száma és a kosár mérete együtt
          magyarázza.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <Side
          title="Előző időszak"
          gross={drivers.priorGross}
          count={drivers.priorCount}
          basket={drivers.priorBasket}
        />
        <p
          className="hidden text-center text-hint text-ink-muted sm:block"
          aria-hidden
        >
          →
        </p>
        <Side
          title="Ez a hónap"
          gross={drivers.currentGross}
          count={drivers.currentCount}
          basket={drivers.currentBasket}
        />
      </div>

      <p className="text-body font-semibold text-ink">{drivers.verdictLabel}</p>

      <div className="space-y-2.5">
        <DriverBar
          label="Nyugta db"
          deltaLabel={drivers.countDelta.label}
          pct={drivers.countDelta.pct}
        />
        <DriverBar
          label="Átlagos kosár"
          deltaLabel={drivers.basketDelta.label}
          pct={drivers.basketDelta.pct}
        />
      </div>
    </section>
  )
}
