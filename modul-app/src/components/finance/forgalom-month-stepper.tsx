'use client'

import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { MONTH_NAMES_HU, budapestNowParts } from '@/lib/nav/forgalom-range'
import type { ForgalomMetricMode } from '@/lib/nav/types'

export function ForgalomMonthStepper({
  year,
  month,
  axis,
  view = 'bejott',
  minYear = 2024,
  basePath = '/penzugy/forgalom'
}: {
  year: number
  month: number
  axis: 'issue' | 'delivery'
  view?: ForgalomMetricMode
  minYear?: number
  basePath?: string
}) {
  const router = useRouter()
  const current = budapestNowParts()
  const atMin = year < minYear || (year === minYear && month <= 1)
  const atMax =
    year > current.year || (year === current.year && month >= current.month)

  function go(nextYear: number, nextMonth: number) {
    const q = new URLSearchParams({
      axis,
      year: String(nextYear),
      month: String(nextMonth),
      view
    })
    router.push(`${basePath}?${q.toString()}`)
  }

  function prev() {
    if (atMin) return
    if (month === 1) go(year - 1, 12)
    else go(year, month - 1)
  }

  function next() {
    if (atMax) return
    if (month === 12) go(year + 1, 1)
    else go(year, month + 1)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="text-body font-semibold text-ink">Havi részletek</h2>
        <p className="text-hint text-ink-secondary">
          {year}. {MONTH_NAMES_HU[month - 1]}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={atMin}
          onClick={prev}
          aria-label="Előző hónap"
        >
          <ChevronLeft className="size-4" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={atMax}
          onClick={next}
          aria-label="Következő hónap"
        >
          <ChevronRight className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  )
}
