'use client'

import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'

import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomSeasonMonth } from '@/lib/nav/types'

const BOLT = '#0F766E'
const SZAMLA = '#18181B'

export function ForgalomSeasonChart({
  months,
  year,
  highlightMonth
}: {
  months: ForgalomSeasonMonth[]
  year: number
  highlightMonth?: number
}) {
  const chartData = useMemo(
    () =>
      months.map((m) => ({
        ...m,
        highlight: highlightMonth === m.month
      })),
    [months, highlightMonth]
  )

  const withData = months.filter((m) => m.hasData)
  const best = withData.reduce<(typeof withData)[0] | null>((b, m) => {
    if (!b || m.bolt > b.bolt) return m
    return b
  }, null)
  const worst = withData.reduce<(typeof withData)[0] | null>((b, m) => {
    if (!b || m.bolt < b.bolt) return m
    return b
  }, null)

  if (withData.length === 0) {
    return (
      <p className="py-10 text-center text-body text-ink-secondary">
        {year}-re még nincs mentett NAV forgalom. Futtasd az adatok
        frissítését — a történet a syncelt napokból épül.
      </p>
    )
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="h-[220px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E4E4E7" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: '#737373' }}
              tickLine={false}
              axisLine={{ stroke: '#E4E4E7' }}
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
                fontSize: 12,
                padding: '6px 8px'
              }}
              formatter={(value, name) => {
                const n = typeof value === 'number' ? value : Number(value) || 0
                return [
                  `${compactFt(n)}`,
                  name === 'bolt' ? 'Bolt bruttó' : 'Számla nettó'
                ]
              }}
            />
            <Legend
              verticalAlign="top"
              height={28}
              formatter={(v) => (v === 'bolt' ? 'Bolt bruttó' : 'Számla nettó')}
              wrapperStyle={{ fontSize: 12 }}
            />
            <Bar dataKey="bolt" name="bolt" fill={BOLT} radius={[2, 2, 0, 0]} />
            <Bar
              dataKey="invoice"
              name="invoice"
              fill={SZAMLA}
              radius={[2, 2, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-[11.5px] text-ink-muted">
        {year} hónaponként · {withData.length}/12 hónapban van adat
        {best ? ` · legerősebb bolt: ${best.label} ${compactFt(best.bolt)}` : ''}
        {worst && worst !== best
          ? ` · leggyengébb: ${worst.label} ${compactFt(worst.bolt)}`
          : ''}
        . A két sorozat nem összeadható.
      </p>
    </div>
  )
}
