import { compactFt, formatDeltaPct } from '@/lib/nav/forgalom-range'
import type {
  BejovoExecMetrics,
  BejovoSeasonMonth,
  BejovoSummary
} from '@/lib/nav/types'
import { cn } from '@/lib/utils'

type Props = {
  year: number
  summary: BejovoSummary
  months: BejovoSeasonMonth[]
  exec: BejovoExecMetrics
  scope: 'year' | 'month'
  title: string
  /** Előző év / hónap nettó (YoY / MoM). */
  priorNet?: number | null
  /** Éves: kimenő nettó ugyanarra az időszakra. */
  outboundNet?: number | null
}

function Cell({
  label,
  value,
  hint,
  hint2,
  emphasize
}: {
  label: string
  value: string
  hint?: string
  hint2?: string
  emphasize?: 'warning' | 'success' | 'danger' | null
}) {
  return (
    <div className="min-w-0 px-3 py-3">
      <p className="truncate text-hint text-ink-secondary">{label}</p>
      <p
        className={cn(
          'mt-1 text-[1.5rem] font-semibold tabular-nums leading-none tracking-tight',
          emphasize === 'warning' && 'text-warning-ink',
          emphasize === 'success' && 'text-success-ink',
          emphasize === 'danger' && 'text-danger-ink',
          !emphasize && 'text-ink'
        )}
      >
        {value}
      </p>
      {hint ? (
        <p className="mt-1 truncate text-hint text-ink-muted">{hint}</p>
      ) : (
        <p className="mt-1 text-hint text-transparent select-none" aria-hidden>
          .
        </p>
      )}
      {hint2 ? (
        <p className="truncate text-hint text-ink-muted">{hint2}</p>
      ) : null}
    </div>
  )
}

function deltaEmphasize(
  pct: number | null | undefined
): 'warning' | 'success' | 'danger' | null {
  if (pct == null) return null
  if (pct > 0) return 'danger' // több költés
  if (pct < 0) return 'success'
  return null
}

export function BejovoKpiStrip({
  year,
  summary,
  months,
  exec,
  scope,
  title,
  priorNet,
  outboundNet
}: Props) {
  const withData = months.filter((m) => m.hasData).length
  const delta =
    priorNet != null ? formatDeltaPct(summary.invoiceNet, priorNet) : null

  if (scope === 'year') {
    const vsOut =
      outboundNet != null && outboundNet !== 0
        ? Math.round((summary.invoiceNet / outboundNet) * 100)
        : null

    return (
      <section className="rounded-md border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
          <h2 className="text-body font-semibold text-ink">{title}</h2>
          <p className="text-hint text-ink-muted">
            {summary.from} → {summary.to}
            {summary.invoiceVat !== 0
              ? ` · ÁFA ${compactFt(summary.invoiceVat)}`
              : ''}
            {withData > 0 ? ` · ${withData}/12 hónap` : ''}
          </p>
        </div>
        <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
          <Cell
            label="Bejövő nettó (év)"
            value={compactFt(summary.invoiceNet)}
            hint={
              summary.invoiceCount === 0
                ? 'Nincs számla'
                : `${summary.invoiceCount} bizonylat`
            }
            hint2={delta?.label}
            emphasize={deltaEmphasize(delta?.pct)}
          />
          <Cell
            label="Top 5 koncentráció"
            value={
              exec.top5SharePct != null ? `${exec.top5SharePct}%` : '—'
            }
            hint="Top 5 beszállító részesedése"
            hint2={
              exec.suppliersFor80Pct != null
                ? `80%-hoz ${exec.suppliersFor80Pct} partner`
                : undefined
            }
            emphasize={
              exec.top5SharePct != null && exec.top5SharePct >= 60
                ? 'warning'
                : null
            }
          />
          <Cell
            label="Aktív beszállítók"
            value={String(exec.activeSuppliers)}
            hint="Egyedi partner a periódusban"
            hint2={
              outboundNet != null
                ? `Kimenő nettó ${compactFt(outboundNet)}${
                    vsOut != null ? ` · bejövő ${vsOut}%` : ''
                  }`
                : 'OSA INBOUND · csak riport'
            }
          />
          <Cell
            label="Új beszállítók"
            value={
              exec.newSuppliers != null ? String(exec.newSuppliers) : '—'
            }
            hint={`Első számla ${year}-ban (DB szerint)`}
            hint2="Anomália / új költségforrás"
            emphasize={
              exec.newSuppliers != null && exec.newSuppliers > 0
                ? 'warning'
                : null
            }
          />
        </div>
      </section>
    )
  }

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">{title}</h2>
        <p className="text-hint text-ink-muted">
          {summary.from} → {summary.to}
          {summary.invoiceVat !== 0
            ? ` · ÁFA ${compactFt(summary.invoiceVat)}`
            : ''}
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <Cell
          label="Bejövő nettó"
          value={compactFt(summary.invoiceNet)}
          hint={
            summary.invoiceCount === 0
              ? 'Nincs számla'
              : `${summary.invoiceCount} bizonylat`
          }
          hint2={delta?.label}
          emphasize={deltaEmphasize(delta?.pct)}
        />
        <Cell
          label="Átlag számla"
          value={
            exec.avgInvoiceNet != null ? compactFt(exec.avgInvoiceNet) : '—'
          }
          hint="Nettó / bizonylat"
          hint2="Sok apró vs kevés nagy"
        />
        <Cell
          label="Top 5 koncentráció"
          value={
            exec.top5SharePct != null ? `${exec.top5SharePct}%` : '—'
          }
          hint="Havi függőség"
          hint2={
            exec.suppliersFor80Pct != null
              ? `80%-hoz ${exec.suppliersFor80Pct} partner`
              : undefined
          }
          emphasize={
            exec.top5SharePct != null && exec.top5SharePct >= 70
              ? 'warning'
              : null
          }
        />
        <Cell
          label="Sztornó arány"
          value={
            exec.stornoRatePct != null ? `${exec.stornoRatePct}%` : '—'
          }
          hint={
            summary.invoiceStornoCount > 0
              ? `${summary.invoiceStornoCount} sztornó / ${summary.invoiceCount}`
              : 'Nincs sztornó jelzés'
          }
          hint2={
            summary.invoiceStornoNet > 0
              ? `Abszolút ${compactFt(summary.invoiceStornoNet)}`
              : undefined
          }
          emphasize={
            exec.stornoRatePct != null && exec.stornoRatePct > 0
              ? 'warning'
              : null
          }
        />
      </div>
    </section>
  )
}
