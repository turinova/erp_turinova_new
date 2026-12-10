'use client'

import { Button } from '@/components/ui/button'
import { AI_MATCH_RULES_HIGH } from '@/lib/ar-figyelo/types'
import type { ArFigyeloProposalRow } from '@/lib/ar-figyelo/queries'
import { cn } from '@/lib/utils'

import { fmtDate, kindLabel } from './ar-figyelo-format'

type Pick = { materialKind: 'sheet' | 'linear' | 'accessory'; materialId: string }

type Props = {
  row: ArFigyeloProposalRow
  pending: boolean
  selected: boolean
  onToggle: () => void
  onAcceptTip: (pick: Pick) => void
  onRejectTip: () => void
  onMapOther: () => void
  onIgnore: () => void
}

function certainty(conf: number | null | undefined): string {
  if (conf == null) return ''
  if (conf >= AI_MATCH_RULES_HIGH) return 'biztos'
  if (conf >= 0.65) return 'valószínű'
  return 'bizonytalan'
}

export function ArFigyeloUnknownRow({
  row,
  pending,
  selected,
  onToggle,
  onAcceptTip,
  onRejectTip,
  onMapOther,
  onIgnore
}: Props) {
  const tipKind = row.aiSuggestedKind
  const tipId = row.aiSuggestedMaterialId
  const hasTip = Boolean(tipKind && tipId)
  const alts = (row.aiCandidates ?? []).filter(
    (c) => !(c.kind === tipKind && c.id === tipId)
  )

  return (
    <tr className={cn('border-b border-border last:border-0', selected && 'bg-subtle/40')}>
      <td className="w-10 px-2 py-2.5 align-top">
        <input
          type="checkbox"
          className="mt-0.5 size-3.5"
          checked={selected}
          aria-label="Sor kijelölése"
          onChange={onToggle}
        />
      </td>
      <td className="px-3 py-2.5 align-top">
        <div className="text-ink">
          <span className="text-ink-secondary">Ismeretlen tétel a(z) </span>
          <span className="font-medium">{row.supplierName ?? 'beszállító'}</span>
          <span className="text-ink-secondary"> számláján: </span>
          <span className="font-medium">„{row.lineDescription ?? '—'}”</span>
        </div>
        <div className="mt-0.5 text-hint text-ink-muted">
          {fmtDate(row.invoiceIssueDate)} · {row.invoiceNumber}
          {row.occurrenceCount > 1 ? ` · ${row.occurrenceCount} számlán szerepel` : ''}
        </div>
        {hasTip ? (
          <div className="mt-1.5 text-body">
            <span className="text-ink-secondary">Szerintünk ez: </span>
            <span className="font-medium text-ink">
              {row.aiSuggestedMaterialName ?? 'ismeretlen anyag'}
            </span>
            <span className="text-ink-secondary">
              {' '}({kindLabel(tipKind)}
              {row.aiConfidence != null ? `, ${certainty(row.aiConfidence)}` : ''})
            </span>
            {row.aiInvoiceDimsLabel || row.aiMaterialDimsLabel ? (
              <div className="text-hint text-ink-muted">
                Számlán: {row.aiInvoiceDimsLabel ?? '—'} · Nálunk:{' '}
                {row.aiMaterialDimsLabel ?? '—'}
                {row.aiDimsMatch === false ? ' — a méret eltér, nézd meg!' : ''}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-1.5 text-hint text-ink-secondary">
            Nincs tippünk. Mondd meg egyszer, melyik anyag — legközelebb magától
            felismerjük.
          </div>
        )}
      </td>
      <td className="px-3 py-2.5 align-top">
        <div className="flex flex-wrap justify-end gap-1.5">
          {hasTip ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled={pending}
                onClick={() => onAcceptTip({ materialKind: tipKind!, materialId: tipId! })}
              >
                Igen, ez az
              </Button>
              {alts.length > 0 ? (
                <label className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface px-2 text-hint text-ink">
                  <span className="sr-only">Másik tipp</span>
                  <select
                    className="max-w-[170px] bg-transparent text-hint outline-none"
                    disabled={pending}
                    defaultValue=""
                    aria-label="Másik tipp választása"
                    onChange={(e) => {
                      const [kind, id] = e.target.value.split(':')
                      e.target.value = ''
                      if ((kind === 'sheet' || kind === 'linear' || kind === 'accessory') && id) {
                        onAcceptTip({ materialKind: kind, materialId: id })
                      }
                    }}
                  >
                    <option value="">Másik tipp…</option>
                    {alts.map((c) => (
                      <option key={`${c.kind}:${c.id}`} value={`${c.kind}:${c.id}`}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </>
          ) : null}
          <Button size="sm" variant="secondary" disabled={pending} onClick={onMapOther}>
            {hasTip ? 'Másik anyag…' : 'Megmondom, melyik…'}
          </Button>
          {hasTip ? (
            <Button size="sm" variant="ghost" disabled={pending} onClick={onRejectTip}>
              Nem ez
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={pending} onClick={onIgnore}>
            Ezzel nem foglalkozunk
          </Button>
        </div>
      </td>
    </tr>
  )
}
