import Link from 'next/link'
import { Building2, Check, Circle, Users } from 'lucide-react'

import { cn } from '@/lib/utils'

export type FreemiumSetupItem = {
  id: string
  title: string
  description: string
  href: string
  done: boolean
  cta: string
}

type Props = {
  items: FreemiumSetupItem[]
  companyName: string
}

/**
 * Ingyenes MVP kezdőlap — certainty-first checklist (cégadatok + seat).
 * Teljes POS/termék home helyett, amíg a plan csak beállításokat ad.
 */
export function FreemiumSetupChecklist({ items, companyName }: Props) {
  const doneCount = items.filter((i) => i.done).length
  const next = items.find((i) => !i.done)

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="space-y-1">
        <h2 className="text-[15px] font-semibold text-ink">
          Üdv, {companyName}
        </h2>
        <p className="text-body text-ink-secondary">
          Ingyenes csomag — 1 bolt, 1 adminisztrátor. Kezdd a cégadatokkal.
        </p>
        <p className="text-hint text-ink-muted">
          {doneCount}/{items.length} lépés kész
        </p>
      </div>

      <ul className="space-y-2">
        {items.map((item) => {
          const Icon = item.id === 'users' ? Users : Building2
          return (
            <li
              key={item.id}
              className={cn(
                'flex items-start gap-3 rounded-md border border-border px-3 py-2.5',
                item.done ? 'bg-subtle' : 'bg-surface'
              )}
            >
              <span className="mt-0.5 shrink-0 text-ink-secondary" aria-hidden>
                {item.done ? (
                  <Check className="size-4 text-success" />
                ) : (
                  <Circle className="size-4" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-1.5">
                  <Icon className="size-3.5 text-ink-muted" aria-hidden />
                  <p className="text-body font-medium text-ink">{item.title}</p>
                </div>
                <p className="text-hint text-ink-secondary">{item.description}</p>
                {!item.done ? (
                  <Link
                    href={item.href}
                    className="mt-1 inline-flex h-8 items-center rounded-md bg-primary px-3 text-hint font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    {item.cta}
                  </Link>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>

      {next ? (
        <p className="text-hint text-ink-muted">
          Következő: {next.title}
        </p>
      ) : (
        <p className="rounded-md border border-border bg-subtle px-3 py-2 text-body text-ink-secondary">
          Az alapok megvannak. Nyisd a terméket, POS-t vagy az értékesítéseket a
          menüből.
        </p>
      )}

      <p className="text-hint text-ink-muted">
        A Turinova nem pénztárgép. A hivatalos nyugtát a NAV által engedélyezett
        eszközöd adja.
      </p>
    </div>
  )
}
