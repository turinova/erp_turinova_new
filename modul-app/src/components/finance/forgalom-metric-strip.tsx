'use client'

import type { ReactNode } from 'react'

import { ForgalomPayMixBar } from '@/components/finance/forgalom-pay-mix-bar'
import { HomeSalesSparkChart } from '@/components/home/home-sales-spark-chart'
import {
  avgBasket,
  compactFt,
  formatDeltaPct,
  receiptGrossToNet,
  shortDayLabel,
  totalArbevetelNet
} from '@/lib/nav/forgalom-range'
import type {
  ForgalomDayRow,
  ForgalomMetricMode,
  ForgalomSummary
} from '@/lib/nav/types'
import { cn } from '@/lib/utils'

type PriorSlice = Pick<
  ForgalomSummary,
  | 'dayRevenueGross'
  | 'payCash'
  | 'payCard'
  | 'payTransfer'
  | 'invoiceNet'
  | 'invoiceCount'
  | 'medianBasket'
  | 'receiptGross'
  | 'receiptCount'
>

type Props = {
  summary: ForgalomSummary
  prior?: PriorSlice | null
  title?: string
  view?: ForgalomMetricMode
}

function toSpark(
  days: ForgalomDayRow[],
  metric:
    | 'revenue'
    | 'card'
    | 'cash'
    | 'basket'
    | 'invoice'
    | 'transfer'
    | 'bolt'
    | 'arbevetel'
) {
  return days.map((d) => {
    const basket = avgBasket(d.receiptGross, d.receiptCount)
    const gross =
      metric === 'revenue'
        ? d.dayRevenueGross
        : metric === 'card'
          ? d.payCard
          : metric === 'cash'
            ? d.payCash
            : metric === 'invoice'
              ? d.invoiceNet
              : metric === 'transfer'
                ? d.payTransfer
                : metric === 'bolt'
                  ? d.receiptGross
                  : metric === 'arbevetel'
                    ? totalArbevetelNet(d.invoiceNet, d.receiptGross)
                    : (basket ?? 0)
    return {
      ymd: d.day,
      label: shortDayLabel(d.day),
      gross,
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
  title = 'Időszak',
  view = 'bejott'
}: Props) {
  if (view === 'arbevetel') {
    const total = totalArbevetelNet(
      summary.invoiceNet,
      summary.receiptGross
    )
    const priorTotal =
      prior != null
        ? totalArbevetelNet(prior.invoiceNet, prior.receiptGross)
        : null
    const totalDelta =
      priorTotal != null ? formatDeltaPct(total, priorTotal) : null
    const transferDelta = prior
      ? formatDeltaPct(summary.payTransfer, prior.payTransfer)
      : null
    const invoiceDelta = prior
      ? formatDeltaPct(summary.invoiceNet, prior.invoiceNet)
      : null
    const receiptNet = receiptGrossToNet(summary.receiptGross)

    return (
      <section className="rounded-md border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
          <h2 className="text-body font-semibold text-ink">{title}</h2>
          <p className="text-hint text-ink-muted">
            {summary.from} → {summary.to} · számla nettó + nyugta÷1,27
          </p>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
          <Cell
            label="Árbevétel"
            value={compactFt(Math.round(total))}
            hint="Számla nettó + nyugta nettó (27% ÁFA)"
            hint2={totalDelta?.label}
            emphasize={deltaTone(totalDelta?.pct)}
            footer={
              <HomeSalesSparkChart
                data={toSpark(summary.allDays, 'arbevetel')}
                metric="gross"
                height={28}
                strokeWidth={1.25}
                gradientId="forgalomArbevetelSpark"
                showTooltip={false}
                color="#18181B"
              />
            }
          />
          <Cell
            label="Számla"
            value={compactFt(summary.invoiceNet)}
            hint="Kimenő nettó · átutalásos is"
            hint2={invoiceDelta?.label}
            emphasize={deltaTone(invoiceDelta?.pct)}
            footer={
              <HomeSalesSparkChart
                data={toSpark(summary.allDays, 'invoice')}
                metric="gross"
                height={28}
                strokeWidth={1.25}
                gradientId="forgalomInvoiceSpark"
                showTooltip={false}
                color="#52525B"
              />
            }
          />
          <Cell
            label="Nyugta (nettó)"
            value={compactFt(Math.round(receiptNet))}
            hint={`Bruttó ${compactFt(summary.receiptGross)} · OPG mentett napok`}
            footer={
              <HomeSalesSparkChart
                data={toSpark(summary.allDays, 'bolt')}
                metric="gross"
                height={28}
                strokeWidth={1.25}
                gradientId="forgalomBoltRevSpark"
                showTooltip={false}
                color="#52525B"
              />
            }
          />
          <Cell
            label="Átutalás"
            value={compactFt(summary.payTransfer)}
            hint="Számla bruttó · még nem a kasszában"
            hint2={transferDelta?.label}
            emphasize={deltaTone(transferDelta?.pct)}
            footer={
              <HomeSalesSparkChart
                data={toSpark(summary.allDays, 'transfer')}
                metric="gross"
                height={28}
                strokeWidth={1.25}
                gradientId="forgalomTransferSpark"
                showTooltip={false}
                color="#52525B"
              />
            }
          />
        </div>
      </section>
    )
  }

  const basket =
    summary.medianBasket ??
    avgBasket(summary.receiptGross, summary.receiptCount)
  const priorBasket =
    prior == null
      ? null
      : (prior.medianBasket ??
        avgBasket(prior.receiptGross, prior.receiptCount))

  const revenueDelta = prior
    ? formatDeltaPct(summary.dayRevenueGross, prior.dayRevenueGross)
    : null
  const cardDelta = prior
    ? formatDeltaPct(summary.payCard, prior.payCard)
    : null
  const cashDelta = prior
    ? formatDeltaPct(summary.payCash, prior.payCash)
    : null
  const basketDelta =
    basket != null && priorBasket != null
      ? formatDeltaPct(basket, priorBasket)
      : null

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">{title}</h2>
        <p className="text-hint text-ink-muted">
          {summary.from} → {summary.to} · készpénz + kártya (bruttó)
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <Cell
          label="Bejött pénz"
          value={compactFt(summary.dayRevenueGross)}
          hint="Készpénz + kártya · átutalás nélkül"
          hint2={revenueDelta?.label}
          emphasize={deltaTone(revenueDelta?.pct)}
          footer={
            <HomeSalesSparkChart
              data={toSpark(summary.allDays, 'revenue')}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomRevenueSpark"
              showTooltip={false}
              color="#18181B"
            />
          }
        />
        <Cell
          label="Kártya"
          value={compactFt(summary.payCard)}
          hint="Terminál: nyugta kártya + kártyás számla"
          hint2={cardDelta?.label}
          emphasize={deltaTone(cardDelta?.pct)}
          footer={
            <HomeSalesSparkChart
              data={toSpark(summary.allDays, 'card')}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomCardSpark"
              showTooltip={false}
              color="#52525B"
            />
          }
        />
        <Cell
          label="Készpénz"
          value={compactFt(summary.payCash)}
          hint="Pénztárgép KP + készpénzes számla"
          hint2={cashDelta?.label}
          emphasize={deltaTone(cashDelta?.pct)}
          footer={
            <div className="space-y-1.5">
              <ForgalomPayMixBar
                payCash={summary.payCash}
                payCard={summary.payCard}
              />
              <HomeSalesSparkChart
                data={toSpark(summary.allDays, 'cash')}
                metric="gross"
                height={28}
                strokeWidth={1.25}
                gradientId="forgalomCashSpark"
                showTooltip={false}
                color="#52525B"
              />
            </div>
          }
        />
        <Cell
          label="Kosár"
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
              data={toSpark(summary.allDays, 'basket')}
              metric="gross"
              height={28}
              strokeWidth={1.25}
              gradientId="forgalomBasketSpark"
              showTooltip={false}
              color="#52525B"
            />
          }
        />
      </div>
    </section>
  )
}
