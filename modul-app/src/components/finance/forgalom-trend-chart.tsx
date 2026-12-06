'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'

import { FORGALOM_CHART } from '@/lib/nav/chart-tokens'
import {
  avgBasket,
  shortDayLabel,
  totalArbevetelNet
} from '@/lib/nav/forgalom-range'
import type { ForgalomDayRow, ForgalomMetricMode } from '@/lib/nav/types'
import { formatMoneyFt } from '@/lib/sales/parse'
import { cn } from '@/lib/utils'

type ChartMode = 'primary' | 'bizonylat' | 'kosar'

type Props = {
  days: ForgalomDayRow[]
  view?: ForgalomMetricMode
}

export function ForgalomTrendChart({ days, view = 'bejott' }: Props) {
  const [mode, setMode] = useState<ChartMode>('primary')

  useEffect(() => {
    setMode('primary')
  }, [view])

  const isRevenue = view === 'arbevetel'
  const primaryLabel = isRevenue ? 'Árbevétel' : 'Bejött pénz'
  const primaryHint = isRevenue
    ? 'Számla nettó + nyugta÷1,27 — OPG csak mentett napokon.'
    : 'Készpénz + kártya (átutalás nélkül) — egyezik a Bejött pénzzel.'

  const chartData = useMemo(
    () =>
      days.map((d) => {
        const basket = avgBasket(d.receiptGross, d.receiptCount)
        return {
          day: d.day,
          label: shortDayLabel(d.day),
          primary: Math.round(
            isRevenue
              ? totalArbevetelNet(d.invoiceNet, d.receiptGross)
              : d.dayRevenueGross
          ),
          bolt: d.receiptGross,
          kosar: basket != null ? Math.round(basket) : 0,
          szamla: d.invoiceNet,
          hasBasket: basket != null
        }
      }),
    [days, isRevenue]
  )

  const empty = chartData.every(
    (d) => d.primary === 0 && d.bolt === 0 && d.szamla === 0 && d.kosar === 0
  )

  const hint =
    mode === 'primary'
      ? primaryHint
      : mode === 'bizonylat'
        ? 'A két vonal nem összeadható — nyugta bruttó, számla nettó.'
        : 'Átlagos kosár csak bolti nyugta.'

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-3 py-2">
        <div className="min-w-0">
          <h2 className="text-body font-semibold text-ink">
            {isRevenue ? 'Árbevétel naponta' : 'Bejött pénz naponta'}
          </h2>
          <p className="mt-0.5 text-hint text-ink-muted">{hint}</p>
        </div>
        <div
          className="inline-flex shrink-0 rounded-md border border-border bg-subtle p-0.5"
          role="group"
          aria-label="Napi trend metrika"
        >
          {(
            [
              { id: 'primary' as const, label: primaryLabel },
              { id: 'bizonylat' as const, label: 'Bolt / számla' },
              { id: 'kosar' as const, label: 'Átlagos kosár' }
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              className={cn(
                'rounded-sm px-2.5 py-1 text-[12px] transition-colors',
                mode === opt.id
                  ? 'bg-surface font-semibold text-ink shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="px-2 pb-2 pt-3 sm:px-3">
        {empty ? (
          <p className="px-1 py-10 text-center text-body text-ink-secondary">
            Nincs megjeleníthető forgalom ebben a hónapban.
          </p>
        ) : (
          <div className="h-[200px] w-full min-w-0 sm:h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="forgalomBoltFill"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor={FORGALOM_CHART.mid}
                      stopOpacity={0.22}
                    />
                    <stop
                      offset="100%"
                      stopColor={FORGALOM_CHART.mid}
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E4E4E7"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#737373' }}
                  tickLine={false}
                  axisLine={{ stroke: '#E4E4E7' }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#737373' }}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tickFormatter={(v) => {
                    const n = Number(v) || 0
                    if (Math.abs(n) >= 1_000_000)
                      return `${(n / 1_000_000).toFixed(1)}M`
                    if (Math.abs(n) >= 1000) return `${Math.round(n / 1000)}k`
                    return String(n)
                  }}
                />
                <Tooltip
                  cursor={{ stroke: '#A3A3A3', strokeWidth: 1 }}
                  contentStyle={{
                    borderRadius: 6,
                    border: '1px solid #E4E4E7',
                    fontSize: 12,
                    padding: '6px 8px'
                  }}
                  labelFormatter={(_, payload) => {
                    const row = payload?.[0]?.payload as
                      | { day?: string; label?: string }
                      | undefined
                    return row?.day ?? row?.label ?? ''
                  }}
                  formatter={(value, name) => {
                    const n =
                      typeof value === 'number' ? value : Number(value) || 0
                    const label =
                      name === 'primary'
                        ? primaryLabel
                        : name === 'bolt'
                          ? 'Bolt (bruttó)'
                          : name === 'kosar'
                            ? 'Átlagos kosár'
                            : 'Számla (nettó)'
                    return [`${formatMoneyFt(n)} Ft`, label]
                  }}
                />
                <Legend
                  verticalAlign="top"
                  height={28}
                  iconType="plainline"
                  formatter={(value) =>
                    value === 'primary'
                      ? primaryLabel
                      : value === 'bolt'
                        ? 'Bolt bruttó'
                        : value === 'kosar'
                          ? 'Átlagos kosár'
                          : 'Számla nettó'
                  }
                  wrapperStyle={{ fontSize: 12 }}
                />
                {mode === 'primary' ? (
                  <Area
                    type="monotone"
                    dataKey="primary"
                    name="primary"
                    stroke={FORGALOM_CHART.mid}
                    strokeWidth={1.75}
                    fill="url(#forgalomBoltFill)"
                    dot={false}
                    activeDot={{ r: 3 }}
                  />
                ) : null}
                {mode === 'bizonylat' ? (
                  <>
                    <Area
                      type="monotone"
                      dataKey="bolt"
                      name="bolt"
                      stroke={FORGALOM_CHART.mid}
                      strokeWidth={1.75}
                      fill="url(#forgalomBoltFill)"
                      dot={false}
                      activeDot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="szamla"
                      name="szamla"
                      stroke={FORGALOM_CHART.strong}
                      strokeWidth={1.75}
                      dot={false}
                      activeDot={{ r: 3 }}
                    />
                  </>
                ) : null}
                {mode === 'kosar' ? (
                  <Area
                    type="monotone"
                    dataKey="kosar"
                    name="kosar"
                    stroke={FORGALOM_CHART.mid}
                    strokeWidth={1.75}
                    fill="url(#forgalomBoltFill)"
                    dot={false}
                    activeDot={{ r: 3 }}
                  />
                ) : null}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  )
}
