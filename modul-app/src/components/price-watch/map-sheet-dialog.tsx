'use client'

import { useEffect, useState, useTransition } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { searchSheetsForMapAction } from '@/lib/price-watch/actions'

type Props = {
  open: boolean
  pending: boolean
  onClose: () => void
  onPick: (materialId: string) => void
}

export function MapSheetDialog({ open, pending, onClose, onPick }: Props) {
  const [q, setQ] = useState('')
  const [opts, setOpts] = useState<Array<{ id: string; label: string }>>([])
  const [searching, startSearch] = useTransition()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open) {
      setQ('')
      setOpts([])
      return
    }
    if (q.trim().length < 2) {
      setOpts([])
      return
    }
    const t = setTimeout(() => {
      startSearch(async () => {
        const r = await searchSheetsForMapAction(q)
        setOpts(r.map((x) => ({ id: x.id, label: x.label })))
      })
    }, 250)
    return () => clearTimeout(t)
  }, [q, open])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pw-map-title"
    >
      <div className="w-full max-w-md space-y-3 rounded-md border border-border bg-surface p-4 shadow-elev3">
        <h2 id="pw-map-title" className="text-body font-semibold text-ink">
          Melyik táblás anyag?
        </h2>
        <p className="text-hint text-ink-secondary">
          Írd be a dekort vagy a nevet. Egyszer megmondod, legközelebb felismerjük.
        </p>
        <Input
          autoFocus
          value={q}
          disabled={pending}
          placeholder="Keresés a törzsben…"
          onChange={(e) => setQ(e.target.value)}
        />
        <ul className="max-h-56 overflow-y-auto rounded-md border border-border">
          {searching ? (
            <li className="px-3 py-2 text-hint text-ink-muted">Keresés…</li>
          ) : opts.length === 0 ? (
            <li className="px-3 py-2 text-hint text-ink-muted">
              {q.trim().length < 2 ? 'Írj legalább 2 betűt.' : 'Nincs találat.'}
            </li>
          ) : (
            opts.map((o) => (
              <li key={o.id} className="border-b border-border last:border-0">
                <button
                  type="button"
                  disabled={pending}
                  className="w-full px-3 py-2 text-left text-[13px] text-ink hover:bg-subtle"
                  onClick={() => onPick(o.id)}
                >
                  {o.label}
                </button>
              </li>
            ))
          )}
        </ul>
        <div className="flex justify-end">
          <Button variant="secondary" size="sm" autoFocus={false} disabled={pending} onClick={onClose}>
            Mégse
          </Button>
        </div>
      </div>
    </div>
  )
}
