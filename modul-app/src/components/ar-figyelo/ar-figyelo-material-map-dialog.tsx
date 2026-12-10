'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  MenuSelect,
  type MenuSelectOption
} from '@/components/ui/menu-select'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ArFigyeloProposalRow } from '@/lib/ar-figyelo/queries'

type Kind = 'sheet' | 'linear' | 'accessory'

type SelectRow = {
  id: string
  name: string
  hint: string
  group: string
}

type Props = {
  row: ArFigyeloProposalRow
  pending: boolean
  onClose: () => void
  onPick: (input: {
    materialKind: Kind
    materialId: string
  }) => void
}

const DEBOUNCE_MS = 200

function defaultKind(row: ArFigyeloProposalRow): Kind | null {
  if (row.materialKind === 'accessory') return 'accessory'
  if (row.materialKind === 'linear') return 'linear'
  if (row.materialKind === 'sheet') return 'sheet'
  if (row.aiSuggestedKind === 'accessory') return 'accessory'
  if (row.aiSuggestedKind === 'linear') return 'linear'
  if (row.aiSuggestedKind === 'sheet') return 'sheet'
  return null
}

async function fetchMaterials(
  kind: Kind,
  q: string
): Promise<SelectRow[]> {
  const sp = new URLSearchParams()
  sp.set('kind', kind)
  if (q.trim()) sp.set('q', q.trim())
  sp.set('limit', '40')
  const res = await fetch(`/api/ar-figyelo/materials?${sp.toString()}`, {
    credentials: 'same-origin'
  })
  const data = (await res.json()) as {
    rows?: SelectRow[]
    error?: string
  }
  if (!res.ok) throw new Error(data.error || 'Keresés sikertelen.')
  return data.rows ?? []
}

export function ArFigyeloMaterialMapDialog({
  row,
  pending,
  onClose,
  onPick
}: Props) {
  const [kind, setKind] = useState<Kind | null>(() => defaultKind(row))
  const [value, setValue] = useState('')
  const [rows, setRows] = useState<SelectRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cacheRef = useRef(new Map<string, SelectRow>())
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reqRef = useRef(0)

  const runSearch = useCallback(async (k: Kind, q: string) => {
    const req = ++reqRef.current
    setLoading(true)
    setError(null)
    try {
      const next = await fetchMaterials(k, q)
      if (req !== reqRef.current) return
      for (const m of next) cacheRef.current.set(`${k}:${m.id}`, m)
      setRows(next)
    } catch (err) {
      if (req !== reqRef.current) return
      setError(err instanceof Error ? err.message : 'Keresés sikertelen.')
      setRows([])
    } finally {
      if (req === reqRef.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!kind) return
    setValue('')
    setRows([])
    cacheRef.current.clear()
    void runSearch(kind, '')
  }, [kind, runSearch])

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const onQueryChange = useCallback(
    (q: string) => {
      if (!kind) return
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        void runSearch(kind, q)
      }, DEBOUNCE_MS)
    },
    [kind, runSearch]
  )

  const options: MenuSelectOption[] = useMemo(() => {
    return rows.map((m) => ({
      value: m.id,
      label: m.name,
      hint: m.hint || undefined,
      group: m.group
    }))
  }, [rows])

  const searchPlaceholder =
    kind === 'accessory'
      ? 'Keresés SKU / név / vonalkód…'
      : kind === 'sheet'
        ? 'Keresés név / gépkód…'
        : 'Keresés név…'

  const pickPlaceholder =
    kind === 'accessory'
      ? 'Válassz terméket…'
      : kind === 'sheet'
        ? 'Válassz táblás anyagot…'
        : 'Válassz szálas anyagot…'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ar-figyelo-map-title"
    >
      <div className="w-full max-w-lg space-y-3 rounded-md border border-border bg-surface p-4 shadow-elev3">
        <h2
          id="ar-figyelo-map-title"
          className="text-body font-semibold text-ink"
        >
          Melyik anyag ez?
        </h2>
        <p className="text-[13px] text-ink-secondary">
          Számla tétel: {row.lineDescription ?? '—'}
          {row.supplierName ? ` · ${row.supplierName}` : ''}
          {row.invoiceNumber ? ` · ${row.invoiceNumber}` : ''}
          {row.occurrenceCount > 1
            ? ` · ${row.occurrenceCount} előfordulás`
            : ''}
        </p>

        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-ink">1. Típus</p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={pending}
              aria-pressed={kind === 'sheet'}
              onClick={() => setKind('sheet')}
              className={cn(
                'inline-flex h-8 items-center rounded-md border px-2.5 text-[13px]',
                kind === 'sheet'
                  ? 'border-ink bg-ink text-white'
                  : 'border-border bg-white text-ink hover:bg-subtle'
              )}
            >
              Táblás anyag
            </button>
            <button
              type="button"
              disabled={pending}
              aria-pressed={kind === 'linear'}
              onClick={() => setKind('linear')}
              className={cn(
                'inline-flex h-8 items-center rounded-md border px-2.5 text-[13px]',
                kind === 'linear'
                  ? 'border-ink bg-ink text-white'
                  : 'border-border bg-white text-ink hover:bg-subtle'
              )}
            >
              Szálas anyag
            </button>
            <button
              type="button"
              disabled={pending}
              aria-pressed={kind === 'accessory'}
              onClick={() => setKind('accessory')}
              className={cn(
                'inline-flex h-8 items-center rounded-md border px-2.5 text-[13px]',
                kind === 'accessory'
                  ? 'border-ink bg-ink text-white'
                  : 'border-border bg-white text-ink hover:bg-subtle'
              )}
            >
              Termék
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-ink">2. Keresés</p>
          {!kind ? (
            <p className="text-hint text-ink-muted">
              Előbb válaszd: táblás, szálas vagy termék.
            </p>
          ) : (
            <>
              <MenuSelect
                id="ar-figyelo-map-material"
                value={value}
                options={options}
                placeholder={pickPlaceholder}
                allowEmpty={false}
                disabled={pending}
                portal={false}
                searchable
                filterLocally={false}
                loading={loading}
                searchPlaceholder={searchPlaceholder}
                onQueryChange={onQueryChange}
                onChange={(idNext) => {
                  if (!idNext || !kind) return
                  setValue(idNext)
                  onPick({ materialKind: kind, materialId: idNext })
                }}
              />
              {error ? (
                <p className="text-hint text-danger-ink" role="alert">
                  {error}
                </p>
              ) : null}
            </>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            autoFocus
            disabled={pending}
            onClick={onClose}
          >
            Mégse
          </Button>
        </div>
      </div>
    </div>
  )
}
