'use client'

import { useMemo } from 'react'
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
import { shortDayLabel } from '@/lib/nav/forgalom-range'
import type { ForgalomDayRow } from '@/lib/nav/types'
import { formatMoneyFt } from '@/lib/sales/parse'

type Props = {
  days: ForgalomDayRow[]
}

export function ForgalomTrendChart({ days }: Props) {
  const chartData = useMemo(
    () =>
      days.map((d) => ({
        day: d.day,
        label: shortDayLabel(d.day),
        bolt: d.receiptGross,
        szamla: d.invoiceNet
      })),
    [days]
  )

  const empty = chartData.every((d) => d.bolt === 0 && d.szamla === 0)

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">
          Bizonylati forgalom naponta
        </h2>
        <p className="mt-0.5 text-hint text-ink-muted">
          A két vonal nem összeadható — nyugta bruttó, számla nettó.
        </p>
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
                      name === 'bolt' ? 'Bolt (bruttó)' : 'Számla (nettó)'
                    return [`${formatMoneyFt(n)} Ft`, label]
                  }}
                />
                <Legend
                  verticalAlign="top"
                  height={28}
                  iconType="plainline"
                  formatter={(value) =>
                    value === 'bolt' ? 'Bolt bruttó' : 'Számla nettó'
                  }
                  wrapperStyle={{ fontSize: 12 }}
                />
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
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  )
}
