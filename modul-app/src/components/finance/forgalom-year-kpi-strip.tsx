import { compactFt } from '@/lib/nav/forgalom-range'
import type { ForgalomSeasonMonth, ForgalomSummary } from '@/lib/nav/types'
import { cn } from '@/lib/utils'

type Props = {
  year: number
  summary: ForgalomSummary
  months: ForgalomSeasonMonth[]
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

function strongestMonth(months: ForgalomSeasonMonth[]): ForgalomSeasonMonth | null {
  let best: ForgalomSeasonMonth | null = null
  for (const m of months) {
    if (!m.hasData) continue
    if (
      !best ||
      m.invoice > best.invoice ||
      (m.invoice === best.invoice && m.bolt > best.bolt)
    ) {
      best = m
    }
  }
  return best
}

export function ForgalomYearKpiStrip({ year, summary, months }: Props) {
  const withData = months.filter((m) => m.hasData).length
  const peak = strongestMonth(months)
  const coverageOk = withData >= 10
  const coverageWarn = withData > 0 && withData < 10

  return (
    <section className="rounded-md border border-border bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-body font-semibold text-ink">Éves KPI ({year})</h2>
        <p className="text-hint text-ink-muted">
          {summary.from} → {summary.to}
        </p>
      </div>
      <div className="grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0">
        <Cell
          label="Kimenő számla (nettó, év)"
          value={compactFt(summary.invoiceNet)}
          hint={
            summary.invoiceCount === 0
              ? 'Nincs számla'
              : `${summary.invoiceCount} bizonylat`
          }
          hint2="OSA · teljes év feltöltés után"
        />
        <Cell
          label="Bolt (nyugta, bruttó, év)"
          value={compactFt(summary.receiptGross)}
          hint={
            summary.receiptCount === 0
              ? 'Nincs nyugta a DB-ben'
              : `${summary.receiptCount} nyugta`
          }
          hint2="OPG · tipikusan csak ~14 nap"
          emphasize={summary.receiptCount === 0 ? 'warning' : null}
        />
        <Cell
          label="Legerősebb hónap"
          value={peak ? compactFt(peak.invoice || peak.bolt) : '—'}
          hint={
            peak
              ? `${peak.label} · ${peak.invoice !== 0 ? 'számla nettó' : 'bolt bruttó'}`
              : 'Nincs adat'
          }
          hint2={peak ? `${year}. ${peak.label}` : undefined}
        />
        <Cell
          label="Lefedettség"
          value={`${withData}/12`}
          hint={
            withData === 0
              ? 'Nincs hónap adat'
              : withData === 12
                ? 'Minden hónapban van adat'
                : `${withData} hónapban van bizonylat`
          }
          hint2="Bolt nélkül is számol (számla)"
          emphasize={
            coverageOk ? 'success' : coverageWarn ? 'warning' : 'danger'
          }
        />
      </div>
    </section>
  )
}
