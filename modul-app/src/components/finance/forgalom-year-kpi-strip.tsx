import {
  compactFt,
  receiptGrossToNet,
  totalArbevetelNet
} from '@/lib/nav/forgalom-range'
import type {
  ForgalomMetricMode,
  ForgalomSeasonMonth,
  ForgalomSummary
} from '@/lib/nav/types'
import { cn } from '@/lib/utils'

type Props = {
  year: number
  summary: ForgalomSummary
  months: ForgalomSeasonMonth[]
  view?: ForgalomMetricMode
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

function strongestMonth(
  months: ForgalomSeasonMonth[],
  view: ForgalomMetricMode
): ForgalomSeasonMonth | null {
  let best: ForgalomSeasonMonth | null = null
  for (const m of months) {
    if (!m.hasData) continue
    const score = view === 'arbevetel' ? Math.abs(m.arbevetel) : m.revenue
    const bestScore =
      best == null
        ? -1
        : view === 'arbevetel'
          ? Math.abs(best.arbevetel)
          : best.revenue
    if (!best || score > bestScore) best = m
  }
  return best
}

export function ForgalomYearKpiStrip({
  year,
  summary,
  months,
  view = 'bejott'
}: Props) {
  const withData = months.filter((m) => m.hasData).length
  const peak = strongestMonth(months, view)
  const coverageOk = withData >= 10
  const coverageWarn = withData > 0 && withData < 10

  if (view === 'arbevetel') {
    const total = totalArbevetelNet(
      summary.invoiceNet,
      summary.receiptGross
    )
    const receiptNet = receiptGrossToNet(summary.receiptGross)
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
            label="Árbevétel (év)"
            value={compactFt(Math.round(total))}
            hint="Számla nettó + nyugta÷1,27"
            hint2={
              peak
                ? `Csúcs: ${peak.label} · ${compactFt(Math.round(peak.arbevetel))}`
                : undefined
            }
          />
          <Cell
            label="Számla"
            value={compactFt(summary.invoiceNet)}
            hint="Kimenő nettó · átutalásos is"
          />
          <Cell
            label="Nyugta (nettó)"
            value={compactFt(Math.round(receiptNet))}
            hint={
              summary.receiptCount === 0
                ? 'Nincs nyugta a DB-ben'
                : `${summary.receiptCount} nyugta · bruttó ${compactFt(summary.receiptGross)}`
            }
            hint2="OPG csak mentett napokon"
            emphasize={summary.receiptCount === 0 ? 'warning' : null}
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
            hint2="Hónapok, ahol volt számla vagy bejött pénz"
            emphasize={
              coverageOk ? 'success' : coverageWarn ? 'warning' : 'danger'
            }
          />
        </div>
      </section>
    )
  }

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
          label="Bejött (év)"
          value={compactFt(summary.dayRevenueGross)}
          hint="Készpénz + kártya · átutalás nélkül"
          hint2={
            peak ? `Csúcs: ${peak.label} · ${compactFt(peak.revenue)}` : undefined
          }
        />
        <Cell
          label="Kártya"
          value={compactFt(summary.payCard)}
          hint="Terminál: nyugta + kártyás számla"
          hint2={
            summary.receiptCount === 0 && summary.invoiceCount === 0
              ? 'Nincs adat'
              : undefined
          }
        />
        <Cell
          label="Készpénz"
          value={compactFt(summary.payCash)}
          hint="Pénztárgép KP + készpénzes számla"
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
          hint2="Hónapok, ahol volt bejött pénz vagy számla"
          emphasize={
            coverageOk ? 'success' : coverageWarn ? 'warning' : 'danger'
          }
        />
      </div>
    </section>
  )
}
