'use client'

import dynamic from 'next/dynamic'

import type { ForgalomMetricMode, ForgalomSeasonMonth } from '@/lib/nav/types'

const ForgalomYearStripInner = dynamic(
  () =>
    import('@/components/finance/forgalom-year-strip').then(
      (m) => m.ForgalomYearStrip
    ),
  {
    ssr: false,
    loading: () => (
      <section className="rounded-md border border-border bg-surface px-3 py-10">
        <p className="text-center text-body text-ink-secondary">
          Éves sáv betöltése…
        </p>
      </section>
    )
  }
)

type Props = {
  months: ForgalomSeasonMonth[]
  year: number
  selectedMonth: number
  axis: 'issue' | 'delivery'
  view?: ForgalomMetricMode
}

export function ForgalomYearStripLazy(props: Props) {
  return <ForgalomYearStripInner {...props} />
}
