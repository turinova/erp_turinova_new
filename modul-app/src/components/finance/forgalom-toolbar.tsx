import Link from 'next/link'

import { buttonVariants } from '@/components/ui/button'
import type { ForgalomMetricMode } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

type Props = {
  axis: 'issue' | 'delivery'
  year: number
  month: number
  /** Csak /penzugy/forgalom — Bejött/Árbevétel szegmens. */
  view?: ForgalomMetricMode
  basePath?: string
}

function href(
  basePath: string,
  opts: {
    axis: 'issue' | 'delivery'
    year: number
    month: number
    view?: ForgalomMetricMode
  }
) {
  const q = new URLSearchParams({
    axis: opts.axis,
    year: String(opts.year),
    month: String(opts.month)
  })
  if (opts.view) q.set('view', opts.view)
  return `${basePath}?${q.toString()}`
}

export function ForgalomToolbar({
  axis,
  year,
  month,
  view,
  basePath = '/penzugy/forgalom'
}: Props) {
  const showMetricMode = view != null

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showMetricMode ? (
        <div
          className="inline-flex shrink-0 rounded-md border border-border bg-subtle p-0.5"
          role="group"
          aria-label="Forgalom nézet"
        >
          {(
            [
              { id: 'bejott' as const, label: 'Bejött pénz' },
              { id: 'arbevetel' as const, label: 'Árbevétel' }
            ] as const
          ).map((opt) => (
            <Link
              key={opt.id}
              href={href(basePath, { axis, year, month, view: opt.id })}
              className={cn(
                'rounded-sm px-2.5 py-1 text-[12px] no-underline transition-colors',
                view === opt.id
                  ? 'bg-surface font-semibold text-ink shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              )}
            >
              {opt.label}
            </Link>
          ))}
        </div>
      ) : null}

      <div
        className="flex flex-wrap items-center gap-1"
        role="group"
        aria-label="Számla dátum"
      >
        <span className="mr-0.5 text-hint text-ink-muted">Számla:</span>
        <Link
          href={href(basePath, { axis: 'issue', year, month, view })}
          className={cn(
            buttonVariants({ variant: 'secondary', size: 'md' }),
            'no-underline',
            axis === 'issue' && 'border-ink bg-ink text-white hover:bg-ink'
          )}
        >
          Kiállítás
        </Link>
        <Link
          href={href(basePath, { axis: 'delivery', year, month, view })}
          className={cn(
            buttonVariants({ variant: 'secondary', size: 'md' }),
            'no-underline',
            axis === 'delivery' && 'border-ink bg-ink text-white hover:bg-ink'
          )}
        >
          Teljesítés
        </Link>
      </div>

      <Link
        href="/beallitasok/nav"
        className={cn(
          buttonVariants({ variant: 'secondary', size: 'md' }),
          'ml-auto no-underline'
        )}
      >
        NAV kapcsolat
      </Link>
    </div>
  )
}
