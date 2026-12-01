'use client'

import type { ReactNode } from 'react'

import { ForgalomPayMixBar } from '@/components/finance/forgalom-pay-mix-bar'
import { HomeSalesSparkChart } from '@/components/home/home-sales-spark-chart'
import {
  compactFt,
  formatDeltaPct,
  shortDayLabel
} from '@/lib/nav/forgalom-range'
import type { ForgalomDayRow, ForgalomSummary } from '@/lib/nav/types'
import { formatMoneyFt } from '@/lib/sales/parse'
import { cn } from '@/lib/utils'

type Props = {
  summary: ForgalomSummary
  prior?: Pick<ForgalomSummary, 'receiptGross' | 'invoiceNet'> | null
  strongestDay?: { day: string; bolt: number; label: string } | null
  title?: string
}

function toSpark(days: ForgalomDayRow[], metric: 'receipt' | 'invoice') {
  return days.map((d) => ({
    ymd: d.day,
    label: shortDayLabel(d.day),
    gross: metric === 'receipt' ? d.receiptGross : d.invoiceNet,
    count: metric === 'receipt' ? d.receiptCount : d.invoiceCount
  }))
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
          'mt-1 text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight',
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

export function ForgalomMetricStrip({
  summary,
  prior,
  strongestDay,
  title = 'Időszak glance'
}: Props) {
  const sparkBolt = toSpark(summary.allDays, 'receipt')
  const sparkInvoice = toSpark(summary.allDays, 'invoice')
  const payTotal = summary.payCash + summary.payCard
  const cashPct =
    payTotal > 0 ? Math.round((summary.payCash / payTotal) * 100) : null

  const boltDelta = prior
    ? formatDeltaPct(summary.receiptGross, prior.receiptGross)
    : null
  const invDelta = prior
    ? formatDeltaPct(summary.invoiceNet, prior.invoiceNet)
    : null

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">{title}</h2>
        <p className="text-hint text-ink-muted">
          {summary.from} → {summary.to}
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <Cell
          label="Bolt (nyugta, bruttó)"
          value={compactFt(summary.receiptGross)}
          hint={
            summary.receiptCount === 0
              ? 'Nincs nyugta'
              : `${summary.receiptCount} nyugta`
          }
          hint2={boltDelta?.label}
          emphasize={
            boltDelta?.pct == null
              ? null
              : boltDelta.pct > 0
                ? 'success'
                : boltDelta.pct < 0
                  ? 'danger'
                  : null
          }
          footer={
            <HomeSalesSparkChart
              data={sparkBolt}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomBoltSpark"
              showTooltip={false}
              color="#52525B"
            />
          }
        />
        <Cell
          label="Kimenő számla (nettó)"
          value={compactFt(summary.invoiceNet)}
          hint={
            summary.invoiceCount === 0
              ? 'Nincs számla'
              : `${summary.invoiceCount} bizonylat`
          }
          hint2={
            invDelta?.label ??
            (summary.invoiceStornoNet > 0
              ? `Sztornó ${formatMoneyFt(summary.invoiceStornoNet)} Ft`
              : 'Sztornóval nettózva')
          }
          emphasize={
            invDelta?.pct != null
              ? invDelta.pct > 0
                ? 'success'
                : invDelta.pct < 0
                  ? 'danger'
                  : null
              : summary.invoiceStornoNet > 0
                ? 'warning'
                : null
          }
          footer={
            <HomeSalesSparkChart
              data={sparkInvoice}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomInvoiceSpark"
              showTooltip={false}
              color="#18181B"
            />
          }
        />
        <Cell
          label="Fizetés mix (nyugta)"
          value={cashPct == null ? '—' : `${cashPct}% KP`}
          hint="Készpénz és kártya arány"
          footer={
            <ForgalomPayMixBar
              payCash={summary.payCash}
              payCard={summary.payCard}
            />
          }
        />
        <Cell
          label="Legerősebb bolti nap"
          value={
            strongestDay ? compactFt(strongestDay.bolt) : '—'
          }
          hint={strongestDay ? strongestDay.day : 'Nincs pozitív nap'}
          hint2={
            strongestDay
              ? 'Időszakon belüli csúcs (bruttó)'
              : 'Frissíts NAV adatot'
          }
        />
      </div>
    </section>
  )
}
