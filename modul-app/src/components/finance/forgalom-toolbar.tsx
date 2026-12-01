import Link from 'next/link'

import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Props = {
  axis: 'issue' | 'delivery'
  year: number
  month: number
  basePath?: string
}

function href(
  basePath: string,
  axis: 'issue' | 'delivery',
  year: number,
  month: number
) {
  const q = new URLSearchParams({
    axis,
    year: String(year),
    month: String(month)
  })
  return `${basePath}?${q.toString()}`
}

export function ForgalomToolbar({
  axis,
  year,
  month,
  basePath = '/penzugy/forgalom'
}: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className="flex flex-wrap items-center gap-1"
        role="group"
        aria-label="Számla dátum"
      >
        <span className="mr-0.5 text-hint text-ink-muted">Számla:</span>
        <Link
          href={href(basePath, 'issue', year, month)}
          className={cn(
            buttonVariants({ variant: 'secondary', size: 'md' }),
            'no-underline',
            axis === 'issue' && 'border-ink bg-ink text-white hover:bg-ink'
          )}
        >
          Kiállítás
        </Link>
        <Link
          href={href(basePath, 'delivery', year, month)}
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
