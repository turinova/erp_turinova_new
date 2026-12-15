import Link from 'next/link'

import {
  meters,
  weekdayShort,
  type LatePoolItem
} from '@/components/gyartas/gyartas-view'
import { cn } from '@/lib/utils'

const PREVIEW = 6

function whereNow(item: LatePoolItem) {
  if (item.machineName && item.productionDate) {
    return `${item.machineName} · ${weekdayShort(item.productionDate)}`
  }
  if (item.machineName) return item.machineName
  if (item.productionDate) return weekdayShort(item.productionDate)
  return 'Nincs nap / gép'
}

export function LatePool({ items }: { items: LatePoolItem[] }) {
  if (items.length === 0) return null

  const cutTotal = items.reduce((a, j) => a + j.cutM, 0)
  const shown = items.slice(0, PREVIEW)
  const rest = items.length - shown.length

  return (
    <section aria-label="Késők">
      <div className="flex items-center justify-between gap-2 px-0.5 pb-2 text-[12.5px] font-medium text-ink-muted">
        <h2 className="text-[15px] font-semibold leading-6 tracking-tight text-ink">
          Késők
        </h2>
        <span className="tabular-nums">
          {items.length} munka · {meters(cutTotal)} m
        </span>
      </div>
      <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((item) => {
          const showCustomer =
            item.customer !== '—' &&
            item.customer.toLowerCase() !== item.title.toLowerCase()
          return (
            <li key={item.id}>
              <Link
                href={`/ajanlatok/${item.id}`}
                className={cn(
                  'flex min-h-[52px] w-full items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2 no-underline',
                  'hover:border-ink/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30'
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-semibold leading-5 text-ink">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block truncate text-hint font-medium text-danger-ink">
                    Késik · {whereNow(item)}
                    {showCustomer ? ` · ${item.customer}` : ''}
                  </span>
                </span>
                <span className="flex-none text-[1.25rem] font-semibold leading-7 tracking-tight tabular-nums text-ink">
                  {meters(item.cutM)}
                  <span className="text-[13px] font-medium tracking-normal text-ink-muted">
                    {' '}
                    m
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {rest > 0 ? (
        <p className="mt-2 px-0.5 text-hint text-ink-muted">
          +{rest} további a megrendelés listán (
          <Link
            href="/megrendelesek?overdue=1"
            className="font-medium text-ink-secondary underline-offset-2 hover:underline"
          >
            késésben
          </Link>
          ).
        </p>
      ) : null}
    </section>
  )
}
