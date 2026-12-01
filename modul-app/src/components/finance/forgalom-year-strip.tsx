'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'

import { FORGALOM_CHART } from '@/lib/nav/chart-tokens'
import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomSeasonMonth } from '@/lib/nav/types'

type Props = {
  months: ForgalomSeasonMonth[]
  year: number
  selectedMonth: number
  axis: 'issue' | 'delivery'
}

export function ForgalomYearStrip({
  months,
  year,
  selectedMonth,
  axis
}: Props) {
  const chartData = useMemo(
    () =>
      months.map((m) => ({
        ...m,
        selected: m.month === selectedMonth
      })),
    [months, selectedMonth]
  )

  const withData = months.filter((m) => m.hasData)

  function monthHref(m: number) {
    const q = new URLSearchParams({
      year: String(year),
      month: String(m),
      axis
    })
    return `/penzugy/forgalom?${q.toString()}`
  }

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-3 py-2">
        <div>
          <h2 className="text-body font-semibold text-ink">
            Éves bizonylati forgalom ({year})
          </h2>
          <p className="text-hint text-ink-muted">
            Havonta · bolt bruttó és számla nettó külön · kattints egy hónapra
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {months.map((m) => (
            <Link
              key={m.month}
              href={monthHref(m.month)}
              className={
                m.month === selectedMonth
                  ? 'rounded-md bg-ink px-2 py-1 text-[12px] font-medium text-white no-underline'
                  : 'rounded-md px-2 py-1 text-[12px] text-ink-secondary no-underline hover:bg-subtle hover:text-ink'
              }
            >
              {m.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="px-2 pb-2 pt-3 sm:px-3">
        {withData.length === 0 ? (
          <p className="px-1 py-10 text-center text-body text-ink-secondary">
            Ehhez az évhez még nincs mentett adat. A beállításokban futtasd a
            „Kimenő számlák feltöltése ({year})” gombot — a bolti nyugta csak a
            nálunk mentett ~14 napos ablakból jön.
          </p>
        ) : (
          <div className="h-[200px] w-full min-w-0 sm:h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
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
                    const n =
                      typeof value === 'number' ? value : Number(value) || 0
                    return [
                      compactFt(n),
                      name === 'bolt' ? 'Bolt bruttó' : 'Számla nettó'
                    ]
                  }}
                />
                <Legend
                  verticalAlign="top"
                  height={28}
                  formatter={(v) =>
                    v === 'bolt' ? 'Bolt bruttó' : 'Számla nettó'
                  }
                  wrapperStyle={{ fontSize: 12 }}
                />
                <Bar dataKey="bolt" name="bolt" radius={[2, 2, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell
                      key={`b-${entry.month}`}
                      fill={
                        entry.selected
                          ? FORGALOM_CHART.strong
                          : FORGALOM_CHART.mid
                      }
                      fillOpacity={entry.hasData ? 1 : 0.15}
                    />
                  ))}
                </Bar>
                <Bar dataKey="invoice" name="invoice" radius={[2, 2, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell
                      key={`i-${entry.month}`}
                      fill={
                        entry.selected
                          ? FORGALOM_CHART.strong
                          : FORGALOM_CHART.soft
                      }
                      fillOpacity={entry.hasData ? (entry.selected ? 0.85 : 0.55) : 0.12}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="px-1 pb-1 text-[11.5px] text-ink-muted">
          A két sorozat nem összeadható. Kiválasztott hónap: {selectedMonth}. ·{' '}
          {withData.length}/12 hónapban van adat.
        </p>
      </div>
    </section>
  )
}
