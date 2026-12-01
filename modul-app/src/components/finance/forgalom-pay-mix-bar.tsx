import { formatMoneyFt } from '@/lib/sales/parse'

/** KP | kártya arány — home OpenDueStackBar hangulat. */
export function ForgalomPayMixBar({
  payCash,
  payCard
}: {
  payCash: number
  payCard: number
}) {
  const total = Math.max(0, payCash) + Math.max(0, payCard)
  if (total <= 0) {
    return (
      <div className="space-y-1" aria-hidden>
        <div className="h-2.5 w-full rounded-full bg-subtle" />
        <p className="text-[10px] leading-none text-ink-muted">Nincs nyugta</p>
      </div>
    )
  }

  const cashPct = (Math.max(0, payCash) / total) * 100
  const cardPct = (Math.max(0, payCard) / total) * 100

  return (
    <div className="space-y-1">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-subtle"
        role="img"
        aria-label={`Készpénz ${Math.round(cashPct)}%, kártya ${Math.round(cardPct)}%`}
      >
        {cashPct > 0 ? (
          <div className="h-full bg-ink" style={{ width: `${cashPct}%` }} />
        ) : null}
        {cardPct > 0 ? (
          <div
            className="h-full bg-ink-muted"
            style={{ width: `${cardPct}%` }}
          />
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 text-[10px] leading-none text-ink-secondary">
        <span className="inline-flex min-w-0 items-center gap-1 truncate">
          <span className="size-1.5 shrink-0 rounded-sm bg-ink" aria-hidden />
          KP{' '}
          <span className="tabular-nums text-ink-muted">
            {Math.round(cashPct)}%
          </span>
        </span>
        <span className="inline-flex min-w-0 items-center gap-1 truncate">
          <span
            className="size-1.5 shrink-0 rounded-sm bg-ink-muted"
            aria-hidden
          />
          Kártya{' '}
          <span className="tabular-nums text-ink-muted">
            {Math.round(cardPct)}%
          </span>
        </span>
      </div>
      <p className="truncate text-[10px] leading-none text-ink-muted tabular-nums">
        {formatMoneyFt(payCash)} · {formatMoneyFt(payCard)} Ft
      </p>
    </div>
  )
}
