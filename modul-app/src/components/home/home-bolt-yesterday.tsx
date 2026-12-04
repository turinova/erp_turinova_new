'use client'

import type { ReactNode } from 'react'
import { Store } from 'lucide-react'

import { WeekBars } from '@/components/home/home-kpi-micro'
import { HomeSalesSparkChart } from '@/components/home/home-sales-spark-chart'
import type { HomeBoltYesterdayKpis } from '@/lib/home/bolt-yesterday'
import { formatMoneyFt } from '@/lib/sales/parse'
import { cn } from '@/lib/utils'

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
  emphasize?: 'success' | 'danger' | 'warning' | null
  footer?: ReactNode
}) {
  return (
    <div className="min-w-0 px-3 py-3">
      <p className="truncate text-hint text-ink-secondary">{label}</p>
      <p
        className={cn(
          'mt-1 whitespace-nowrap text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight',
          emphasize === 'success' && 'text-success-ink',
          emphasize === 'danger' && 'text-danger-ink',
          emphasize === 'warning' && 'text-warning-ink',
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

function priorCountHint(
  prior: number,
  delta: number | null,
  unit: string
): { hint: string; hint2?: string; tone: 'success' | 'danger' | null } {
  const hint = `múlt hét: ${prior.toLocaleString('hu-HU')}`
  if (delta == null) return { hint, tone: null }
  if (delta === 0) return { hint, hint2: 'ugyanannyi', tone: null }
  const sign = delta > 0 ? '+' : ''
  return {
    hint,
    hint2: `${sign}${delta} ${unit}`,
    tone: delta > 0 ? 'success' : 'danger'
  }
}

function priorBasketHint(
  priorBasket: number | null,
  deltaPct: number | null
): { hint: string; hint2?: string; tone: 'success' | 'danger' | null } {
  if (priorBasket == null) {
    return { hint: 'múlt hét: —', tone: null }
  }
  const hint = `múlt hét: ${formatMoneyFt(Math.round(priorBasket))} Ft`
  if (deltaPct == null) return { hint, tone: null }
  if (Math.abs(deltaPct) <= 2) {
    return { hint, hint2: 'majdnem ugyanannyi', tone: null }
  }
  if (deltaPct > 0) {
    return { hint, hint2: 'múlt hétnél jobb', tone: 'success' }
  }
  return { hint, hint2: 'múlt hétnél gyengébb', tone: 'danger' }
}

export function HomeBoltYesterday({ data }: { data: HomeBoltYesterdayKpis }) {
  if (!data.hasAnyData) {
    return (
      <section className="space-y-2" aria-label="Tegnapi bolt összefoglaló">
        <div className="flex items-center gap-1.5 px-0.5">
          <Store className="size-3.5 text-ink-muted" aria-hidden />
          <h2 className="text-body font-semibold text-ink">Tegnapi bolt</h2>
        </div>
        <div className="rounded-md border border-dashed border-border bg-subtle px-4 py-6">
          <p className="text-body text-ink-secondary">
            Még nincs tegnapi adat. A mai nap este után frissül.
          </p>
        </div>
      </section>
    )
  }

  const visitors = priorCountHint(data.priorCount, data.countDelta, 'vásárlás')
  const basketCmp = priorBasketHint(data.priorBasket, data.basketDeltaPct)
  const invoices = priorCountHint(
    data.priorInvoiceCount,
    data.invoiceDelta,
    'számla'
  )

  const sparkData = data.last7Days.map((d) => ({
    ymd: d.ymd,
    label: d.label,
    gross: d.basket != null ? Math.round(d.basket) : 0,
    count: d.count
  }))

  return (
    <section className="space-y-2" aria-label="Tegnapi bolt összefoglaló">
      <div className="flex flex-wrap items-center gap-1.5 px-0.5">
        <Store className="size-3.5 text-ink-muted" aria-hidden />
        <h2 className="text-body font-semibold text-ink">Tegnapi bolt</h2>
        <span className="text-hint text-ink-muted">
          {data.weekdayLabel}
          {data.yesterdayYmd ? ` · ${data.yesterdayYmd}` : ''}
        </span>
      </div>

      <div className="rounded-md border border-border bg-surface">
        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <Cell
            label="Vásárlók"
            value={
              data.count > 0 ? data.count.toLocaleString('hu-HU') : '—'
            }
            hint={visitors.hint}
            hint2={visitors.hint2}
            emphasize={visitors.tone}
            footer={
              <WeekBars
                data={data.last7Days.map((d) => ({
                  label: d.label,
                  count: d.count
                }))}
                label={`Elmúlt 7 nap vásárlói: ${data.last7Days.map((d) => d.count).join(', ')}`}
                endCaption="tegnap"
              />
            }
          />
          <Cell
            label="Medián kosár"
            value={
              data.basket != null
                ? `${formatMoneyFt(Math.round(data.basket))} Ft`
                : '—'
            }
            hint={basketCmp.hint}
            hint2={basketCmp.hint2}
            emphasize={basketCmp.tone}
            footer={
              <HomeSalesSparkChart
                data={sparkData}
                metric="gross"
                height={36}
                strokeWidth={1.25}
                gradientId="homeBoltBasketSpark"
                showTooltip={false}
                color="#18181B"
              />
            }
          />
          <Cell
            label="Számlák"
            value={
              data.invoiceCount > 0
                ? data.invoiceCount.toLocaleString('hu-HU')
                : '—'
            }
            hint={invoices.hint}
            hint2={invoices.hint2}
            emphasize={invoices.tone}
            footer={
              <WeekBars
                data={data.last7Days.map((d) => ({
                  label: d.label,
                  count: d.invoiceCount
                }))}
                label={`Elmúlt 7 nap számlái: ${data.last7Days.map((d) => d.invoiceCount).join(', ')}`}
                endCaption="tegnap"
              />
            }
          />
        </div>
        <p className="border-t border-border px-3 py-1.5 text-hint text-ink-secondary">
          {data.verdict ? (
            <>
              <span className="font-medium text-ink">{data.verdict}</span>
              {' · '}
            </>
          ) : null}
          <span className="text-ink-muted">A mai nap este után frissül.</span>
        </p>
      </div>
    </section>
  )
}
