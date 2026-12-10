import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import Link from 'next/link'

import type { ArFigyeloStatus } from '@/lib/ar-figyelo/queries'
import { budapestYmd } from '@/lib/nav/opg-time'
import { cn } from '@/lib/utils'

const RUNNING_STALE_MS = 15 * 60 * 1000

function whenLabel(iso: string, nowMs: number): string {
  const ymd = budapestYmd(iso)
  const today = budapestYmd(new Date(nowMs))
  const yesterday = budapestYmd(new Date(nowMs - 86_400_000))
  const time = new Date(iso).toLocaleTimeString('hu-HU', {
    timeZone: 'Europe/Budapest',
    hour: '2-digit',
    minute: '2-digit'
  })
  if (ymd === today) {
    const hour = Number(
      new Date(iso).toLocaleString('en-GB', {
        timeZone: 'Europe/Budapest',
        hour: '2-digit',
        hour12: false
      })
    )
    return hour < 10 ? `Ma reggel ${time}-kor` : `Ma ${time}-kor`
  }
  if (ymd === yesterday) return `Tegnap ${time}-kor`
  const date = new Date(iso).toLocaleDateString('hu-HU', {
    timeZone: 'Europe/Budapest',
    month: 'long',
    day: 'numeric'
  })
  return `${date} ${time}-kor`
}

type Props = {
  status: ArFigyeloStatus
  priceCount: number
  unknownCount: number
}

export function ArFigyeloStatusBar({ status, priceCount, unknownCount }: Props) {
  const todoCount = priceCount + unknownCount
  const nowMs = Date.now()
  const run = status.lastRun

  if (status.watchedSuppliers === 0) {
    return (
      <Bar tone="warn">
        Még egy beszállítót sem figyelünk. Nyisd meg a beszállítót, és kapcsold be
        rajta az „Ár figyelő” jelölőt.{' '}
        <Link href="/beszallitok" className="font-medium text-ink underline">
          Beszállítók
        </Link>
      </Bar>
    )
  }

  if (!run) {
    return (
      <Bar tone="neutral">
        Még nem futott ellenőrzés. Minden reggel magától lefut — vagy kattints a
        „Frissítés most” gombra.
      </Bar>
    )
  }

  const running =
    run.finishedAt == null && nowMs - Date.parse(run.startedAt) < RUNNING_STALE_MS
  if (running) {
    return (
      <Bar tone="neutral" icon="running">
        Épp nézzük a számláidat… Pár perc, utána frissítsd az oldalt.
      </Bar>
    )
  }

  const when = whenLabel(run.finishedAt ?? run.startedAt, nowMs)

  if (run.ok === false) {
    return (
      <Bar tone="danger">
        {when} az ellenőrzés nem sikerült
        {run.error ? ` (${run.error})` : ''}. Holnap reggel újrapróbáljuk, vagy
        kattints a „Frissítés most” gombra.
      </Bar>
    )
  }

  const parts: string[] = []
  if (priceCount > 0) parts.push(`${priceCount} árváltozás`)
  if (unknownCount > 0) parts.push(`${unknownCount} ismeretlen tétel`)
  const seen =
    run.invoices > 0 ? `${run.invoices} új számlát` : 'a számláidat'

  return (
    <Bar tone={todoCount > 0 ? 'neutral' : 'ok'}>
      <span>
        {when} megnéztük {seen}. Árat magunktól soha nem írunk át.{' '}
        {todoCount > 0 ? (
          <strong className="font-medium text-ink">
            {parts.join(' és ')} vár a döntésedre.
          </strong>
        ) : (
          'Minden rendben, nincs teendőd.'
        )}
      </span>
    </Bar>
  )
}

function Bar({
  tone,
  icon,
  children
}: {
  tone: 'ok' | 'neutral' | 'warn' | 'danger'
  icon?: 'running'
  children: React.ReactNode
}) {
  const Icon =
    icon === 'running'
      ? Loader2
      : tone === 'danger' || tone === 'warn'
        ? AlertTriangle
        : CheckCircle2
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-2 rounded-md border px-3 py-2 text-body',
        tone === 'danger' && 'border-danger/30 bg-danger-soft text-danger-ink',
        tone === 'warn' && 'border-border bg-subtle text-ink-secondary',
        tone === 'ok' && 'border-border bg-surface text-ink-secondary',
        tone === 'neutral' && 'border-border bg-surface text-ink-secondary'
      )}
    >
      <Icon
        className={cn(
          'mt-0.5 size-4 shrink-0',
          icon === 'running' && 'animate-spin',
          tone === 'ok' && 'text-success',
          tone === 'neutral' && 'text-ink-muted'
        )}
        aria-hidden
      />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
