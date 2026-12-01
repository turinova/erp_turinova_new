'use client'

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'

import { FORGALOM_CHART } from '@/lib/nav/chart-tokens'
import { shortDayLabel } from '@/lib/nav/forgalom-range'
import type { BejovoDayRow } from '@/lib/nav/types'

export function BejovoTrendChart({ days }: { days: BejovoDayRow[] }) {
  const data = days.map((d) => ({
    label: shortDayLabel(d.day),
    day: d.day,
    net: d.invoiceNet
  }))
  const hasData = data.some((d) => d.net !== 0)

  return (
    <section className="rounded-md border border-border bg-surface p-3.5 space-y-2">
      <div>
        <h2 className="text-body font-semibold text-ink">
          Bejövő nettó naponta
        </h2>
        <p className="text-hint text-ink-secondary">
          Kiválasztott hónap · charcoal
        </p>
      </div>
      {!hasData ? (
        <p className="py-8 text-center text-body text-ink-secondary">
          Nincs megjeleníthető bejövő forgalom ebben a hónapban.
        </p>
      ) : (
        <div className="h-[200px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={data}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <defs>
                <linearGradient id="bejovoNetFill" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={FORGALOM_CHART.strong}
                    stopOpacity={0.18}
                  />
                  <stop
                    offset="100%"
                    stopColor={FORGALOM_CHART.strong}
                    stopOpacity={0}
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
                width={48}
                tickFormatter={(v) => {
                  const n = Number(v) || 0
                  if (Math.abs(n) >= 1_000_000)
                    return `${(n / 1_000_000).toFixed(1)}M`
                  if (Math.abs(n) >= 1000) return `${Math.round(n / 1000)}k`
                  return String(n)
                }}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 6,
                  border: '1px solid #E4E4E7',
                  fontSize: 12
                }}
                labelFormatter={(_, payload) => {
                  const p = payload?.[0]?.payload as { day?: string } | undefined
                  return p?.day ?? ''
                }}
                formatter={(value) => {
                  const n =
                    typeof value === 'number' ? value : Number(value) || 0
                  return [
                    n.toLocaleString('hu-HU', { maximumFractionDigits: 0 }) +
                      ' Ft',
                    'Nettó'
                  ]
                }}
              />
              <Area
                type="monotone"
                dataKey="net"
                stroke={FORGALOM_CHART.strong}
                strokeWidth={1.5}
                fill="url(#bejovoNetFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
