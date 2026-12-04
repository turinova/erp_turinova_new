'use client'

import type { ReactNode } from 'react'

import { ForgalomPayMixBar } from '@/components/finance/forgalom-pay-mix-bar'
import { HomeSalesSparkChart } from '@/components/home/home-sales-spark-chart'
import {
  avgBasket,
  cashPct,
  compactFt,
  formatDeltaPct,
  formatDeltaPp,
  shortDayLabel
} from '@/lib/nav/forgalom-range'
import type { ForgalomDayRow, ForgalomSummary } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

type PriorSlice = Pick<
  ForgalomSummary,
  | 'receiptGross'
  | 'receiptCount'
  | 'medianBasket'
  | 'payCash'
  | 'payCard'
  | 'invoiceNet'
>

type Props = {
  summary: ForgalomSummary
  prior?: PriorSlice | null
  title?: string
}

function toSpark(
  days: ForgalomDayRow[],
  metric: 'receipt' | 'basket' | 'count'
) {
  return days.map((d) => {
    const basket = avgBasket(d.receiptGross, d.receiptCount)
    return {
      ymd: d.day,
      label: shortDayLabel(d.day),
      gross:
        metric === 'receipt'
          ? d.receiptGross
          : metric === 'basket'
            ? basket ?? 0
            : d.receiptCount,
      count: d.receiptCount
    }
  })
}

function Cell({
  label,
  value,
  hint,
  hint2,
  emphasize,
  footer
}: {
  label: string
  value: string
  hint?: string
  hint2?: string
  emphasize?: 'warning' | 'success' | 'danger' | null
  footer?: ReactNode
}) {
  return (
    <div className="min-w-0 px-3 py-3">
      <p className="truncate text-hint text-ink-secondary">{label}</p>
      <p
        className={cn(
          'mt-1 whitespace-nowrap text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight',
          emphasize === 'warning' && 'text-warning-ink',
          emphasize === 'success' && 'text-success-ink',
          emphasize === 'danger' && 'text-danger-ink',
          !emphasize && 'text-ink'
        )}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1 truncate text-hint text-ink-muted">{hint}</p>
      ) : (
        <p className="mt-1 text-hint text-transparent select-none" aria-hidden>
          .
        </p>
      )}
      {hint2 ? (
        <p className="truncate text-hint text-ink-muted">{hint2}</p>
      ) : null}
      {footer ? <div className="mt-2">{footer}</div> : null}
    </div>
  )
}

function deltaTone(
  pct: number | null | undefined
): 'success' | 'danger' | null {
  if (pct == null) return null
  if (pct > 0) return 'success'
  if (pct < 0) return 'danger'
  return null
}

export function ForgalomMetricStrip({
  summary,
  prior,
  title = 'Időszak glance'
}: Props) {
  const basket =
    summary.medianBasket ??
    avgBasket(summary.receiptGross, summary.receiptCount)
  const priorBasket =
    prior == null
      ? null
      : (prior.medianBasket ??
        avgBasket(prior.receiptGross, prior.receiptCount))
  const kp = cashPct(summary.payCash, summary.payCard)
  const priorKp =
    prior != null ? cashPct(prior.payCash, prior.payCard) : null

  const basketDelta =
    basket != null && priorBasket != null
      ? formatDeltaPct(basket, priorBasket)
      : null
  const countDelta = prior
    ? formatDeltaPct(summary.receiptCount, prior.receiptCount)
    : null
  const kpDelta = formatDeltaPp(kp, priorKp)
  const boltDelta = prior
    ? formatDeltaPct(summary.receiptGross, prior.receiptGross)
    : null

  const sparkBasket = toSpark(summary.allDays, 'basket')
  const sparkCount = toSpark(summary.allDays, 'count')
  const sparkBolt = toSpark(summary.allDays, 'receipt')

  const opgPartialHint =
    summary.receiptCount > 0
      ? 'Bolti metrikák a mentett nyugtákból'
      : undefined

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">{title}</h2>
        <p className="text-hint text-ink-muted">
          {summary.from} → {summary.to}
          {opgPartialHint ? ` · ${opgPartialHint}` : ''}
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <Cell
          label="Medián kosár (bolt)"
          value={basket == null ? '—' : compactFt(Math.round(basket))}
          hint={
            basket == null
              ? 'Nincs nyugta'
              : 'Tipikus nyugta (medián bruttó)'
          }
          hint2={basketDelta?.label}
          emphasize={deltaTone(basketDelta?.pct)}
          footer={
            <HomeSalesSparkChart
              data={sparkBasket}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomBasketSpark"
              showTooltip={false}
              color="#52525B"
            />
          }
        />
        <Cell
          label="Nyugták száma"
          value={
            summary.receiptCount === 0
              ? '—'
              : summary.receiptCount.toLocaleString('hu-HU')
          }
          hint={
            summary.receiptCount === 0
              ? 'Nincs nyugta'
              : 'Ennyi vásárlás (érvényes nyugta)'
          }
          hint2={countDelta?.label}
          emphasize={deltaTone(countDelta?.pct)}
          footer={
            <HomeSalesSparkChart
              data={sparkCount}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomCountSpark"
              showTooltip={false}
              color="#52525B"
            />
          }
        />
        <Cell
          label="Készpénz arány"
          value={kp == null ? '—' : `${kp}% KP`}
          hint="Készpénz és kártya arány"
          hint2={kpDelta.label}
          emphasize={
            kp != null && (kp >= 80 || kp <= 15) ? 'warning' : null
          }
          footer={
            <ForgalomPayMixBar
              payCash={summary.payCash}
              payCard={summary.payCard}
            />
          }
        />
        <Cell
          label="Bolt (nyugta, bruttó)"
          value={compactFt(summary.receiptGross)}
          hint={
            summary.receiptCount === 0
              ? 'Nincs nyugta'
              : `${summary.receiptCount.toLocaleString('hu-HU')} nyugta`
          }
          hint2={boltDelta?.label}
          emphasize={deltaTone(boltDelta?.pct)}
          footer={
            <HomeSalesSparkChart
              data={sparkBolt}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomBoltSpark"
              showTooltip={false}
              color="#18181B"
            />
          }
        />
      </div>
    </section>
  )
}
