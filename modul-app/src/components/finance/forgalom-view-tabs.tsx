import Link from 'next/link'

import type { ForgalomView } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

const TABS: { key: ForgalomView; label: string }[] = [
  { key: 'glance', label: 'Áttekintés' },
  { key: 'month', label: 'Hónap' },
  { key: 'year', label: 'Év' }
]

type Props = {
  view: ForgalomView
  axis: 'issue' | 'delivery'
  range: string
  year: number
  month: number
}

export function ForgalomViewTabs({
  view,
  axis,
  range,
  year,
  month
}: Props) {
  function href(next: ForgalomView) {
    const q = new URLSearchParams({ view: next, axis })
    if (next === 'glance') q.set('range', range)
    if (next === 'month' || next === 'year') {
      q.set('year', String(year))
      q.set('month', String(month))
    }
    return `/penzugy/forgalom?${q.toString()}`
  }

  return (
    <div
      role="tablist"
      aria-label="Forgalom nézetek"
      className="inline-flex gap-1 rounded-lg border border-border bg-subtle p-1"
    >
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={href(tab.key)}
          role="tab"
          aria-selected={view === tab.key}
          className={cn(
            'rounded-md px-3 py-1.5 text-[13px] font-medium no-underline transition-colors',
            view === tab.key
              ? 'bg-ink text-white'
              : 'text-ink-secondary hover:bg-surface hover:text-ink'
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  )
}
