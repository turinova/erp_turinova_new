'use client'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  elzartFigyelmeztetesSzoveg,
  type ModositottSor
} from '@/lib/opti/csik-modositott'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  rows: ModositottSor[]
  kihagy: string[]
  minElzart: number
  onToggle: (forrasId: string, active: boolean) => void
  busy?: boolean
}

function meret(h: number, s: number, db: number) {
  return `${Math.round(h)} × ${Math.round(s)} · ${db} db`
}

function okLabel(ok: ModositottSor['vagott'][0]['ok']) {
  if (ok === 'szétv') return 'szétv'
  if (ok === 'visszav') return 'visszav'
  return null
}

export function SzabasCsikModositottDialog({
  open,
  onOpenChange,
  rows,
  kihagy,
  minElzart,
  onToggle,
  busy
}: Props) {
  const kihagySet = new Set(kihagy)
  const warn = elzartFigyelmeztetesSzoveg(minElzart)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(80vh,560px)] max-w-lg overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-4 py-3">
          <DialogTitle className="text-body font-semibold">
            Módosult sorok ({rows.length})
          </DialogTitle>
        </DialogHeader>
        <div className="max-h-[min(60vh,420px)] space-y-3 overflow-auto px-4 py-3">
          {rows.length === 0 ? (
            <p className="text-hint text-ink-secondary">
              Nincs módosított sor ezen az anyagon.
            </p>
          ) : (
            rows.map((row) => {
              const active = !kihagySet.has(row.forrasId)
              return (
                <div
                  key={row.forrasId}
                  className="rounded-md border border-border bg-surface px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1 text-[13px] leading-snug">
                      <p className="tabular-nums text-ink">
                        <span className="text-ink-muted">Rendelés: </span>
                        {meret(
                          row.eredeti.hossz,
                          row.eredeti.szel,
                          row.eredeti.db
                        )}
                      </p>
                      {row.vagott.map((v) => {
                        const ok = okLabel(v.ok)
                        return (
                          <p
                            key={v.id}
                            className="tabular-nums text-ink-secondary"
                          >
                            <span className="text-ink-muted">Vágás: </span>
                            {meret(v.hossz, v.szel, v.db)}
                            {ok ? (
                              <span className="ml-1.5 text-[11px] font-medium text-ink">
                                ({ok})
                              </span>
                            ) : null}
                          </p>
                        )
                      })}
                      {row.elzartFigyelmeztetes ? (
                        <p className="text-[12px] text-danger-ink" role="status">
                          {warn}
                        </p>
                      ) : null}
                    </div>
                    <Switch
                      id={`csik-${row.forrasId}`}
                      checked={active}
                      disabled={busy}
                      label={active ? 'Be' : 'Ki'}
                      title="Műhelyszabály ezen a soron"
                      onCheckedChange={(checked) =>
                        onToggle(row.forrasId, checked)
                      }
                      className="shrink-0"
                    />
                  </div>
                </div>
              )
            })
          )}
        </div>
        <div className="flex justify-end border-t border-border px-4 py-2">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => onOpenChange(false)}
          >
            Bezárás
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
