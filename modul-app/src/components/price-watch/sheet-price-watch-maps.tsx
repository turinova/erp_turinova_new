'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { fmtMatchKey } from '@/components/price-watch/format'
import { FormField } from '@/components/patterns/form-field'
import { FormSection } from '@/components/patterns/form-section'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'
import { decorDimsKey } from '@/lib/price-watch/decor'
import {
  deleteSheetMaterialMapAction,
  listUnmappedKeysForSupplierAction,
  replaceSheetMaterialMapAction,
  upsertSheetMaterialMapAction
} from '@/lib/price-watch/actions'
import type { SheetMapRow } from '@/lib/price-watch/queries'

type SupplierOpt = { id: string; name: string }

type Props = {
  materialId: string
  canWrite: boolean
  initialMaps: SheetMapRow[]
  suppliers: SupplierOpt[]
}

function resolveKey(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  if (t.includes('|')) return t
  const parsed = decorDimsKey(t)
  return parsed.key
}

export function SheetPriceWatchMaps({
  materialId,
  canWrite,
  initialMaps,
  suppliers
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [maps, setMaps] = useState(initialMaps)
  const [adding, setAdding] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? '')
  const [pickKey, setPickKey] = useState('')
  const [freeText, setFreeText] = useState('')
  const [suggestions, setSuggestions] = useState<
    Array<{ key: string; description: string | null; invoiceDate: string | null }>
  >([])

  useEffect(() => {
    setMaps(initialMaps)
  }, [initialMaps])

  useEffect(() => {
    if (!adding && !editId) return
    if (!supplierId) {
      setSuggestions([])
      return
    }
    let cancelled = false
    void listUnmappedKeysForSupplierAction(supplierId).then((rows) => {
      if (!cancelled) setSuggestions(rows)
    })
    return () => {
      cancelled = true
    }
  }, [adding, editId, supplierId])

  const previewKey = freeText.trim()
    ? resolveKey(freeText) ?? (freeText.includes('|') ? freeText.trim() : null)
    : pickKey || null

  function refresh() {
    router.refresh()
  }

  function resetForm() {
    setAdding(false)
    setEditId(null)
    setPickKey('')
    setFreeText('')
    setConfirmDeleteId(null)
  }

  return (
    <FormSection
      title="Ár figyelő párosítások"
      description="Melyik számlatétel tartozik ehhez a tábláshoz. Az Ár figyelő Párosítandó listáján is rögzítheted."
      columns={1}
    >
      {maps.length === 0 && !adding ? (
        <p className="text-[13px] text-ink-secondary">
          Még nincs párosítás.{' '}
          <Link
            href="/ar-figyelo?tab=unmapped"
            className="font-medium text-ink underline-offset-2 hover:underline"
          >
            Ár figyelő → Párosítandó
          </Link>
          {canWrite ? ', vagy add hozzá itt.' : '.'}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {maps.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-medium text-ink">
                  {m.supplierName}
                </div>
                <div className="tabular-nums text-[13px] text-ink">
                  {fmtMatchKey(m.key)}
                </div>
                {m.sampleDescription ? (
                  <div className="mt-0.5 line-clamp-1 text-hint text-ink-muted">
                    „{m.sampleDescription}”
                  </div>
                ) : null}
              </div>
              {canWrite && editId !== m.id ? (
                <div className="flex shrink-0 gap-1">
                  {confirmDeleteId === m.id ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        autoFocus
                        disabled={pending}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Mégse
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={pending}
                        onClick={() => {
                          startTransition(async () => {
                            const r = await deleteSheetMaterialMapAction({
                              mapId: m.id,
                              materialId
                            })
                            if (!r.ok) {
                              toast.error(r.message)
                              return
                            }
                            setMaps((prev) => prev.filter((x) => x.id !== m.id))
                            setConfirmDeleteId(null)
                            toast.message(r.message)
                            refresh()
                          })
                        }}
                      >
                        Törlöm
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending || adding}
                        onClick={() => {
                          setEditId(m.id)
                          setAdding(false)
                          setSupplierId(m.supplierId)
                          setPickKey('')
                          setFreeText(m.key)
                          setConfirmDeleteId(null)
                        }}
                      >
                        Csere
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={pending || adding}
                        onClick={() => setConfirmDeleteId(m.id)}
                      >
                        Törlés
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canWrite && (adding || editId) ? (
        <div className="mt-2 space-y-2 rounded-md border border-border bg-subtle/40 p-3">
          <p className="text-[13px] font-medium text-ink">
            {editId ? 'Párosítás cseréje' : 'Új párosítás'}
          </p>
          {!editId ? (
            <FormField label="Beszállító" htmlFor="pw-map-sup">
              <MenuSelect
                id="pw-map-sup"
                value={supplierId}
                searchable
                placeholder="Válassz beszállítót…"
                disabled={pending || suppliers.length === 0}
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: s.name
                }))}
                onChange={(v) => {
                  setSupplierId(v)
                  setPickKey('')
                }}
              />
            </FormField>
          ) : null}

          {suggestions.length > 0 ? (
            <FormField label="Párosítandó számlatételek" htmlFor="pw-map-pick">
              <MenuSelect
                id="pw-map-pick"
                value={pickKey}
                allowEmpty
                searchable
                placeholder="Válassz a listából…"
                disabled={pending}
                options={suggestions.map((s) => ({
                  value: s.key,
                  label: s.description
                    ? `${fmtMatchKey(s.key)} — ${s.description.slice(0, 48)}`
                    : fmtMatchKey(s.key)
                }))}
                onChange={(v) => {
                  setPickKey(v)
                  if (v) setFreeText('')
                }}
              />
            </FormField>
          ) : (
            <p className="text-hint text-ink-muted">
              Nincs nyitott párosítandó tétel ennél a beszállítónál — írd be a
              számlaszöveget.
            </p>
          )}

          <FormField
            label="Vagy számlaszöveg / kulcs"
            htmlFor="pw-map-free"
            hint="Másold be a számlasort, vagy a dekor|méret kulcsot."
          >
            <Input
              id="pw-map-free"
              className="h-8"
              value={freeText}
              disabled={pending}
              placeholder="pl. H1180 … 2800*2070*18"
              onChange={(e) => {
                setFreeText(e.target.value)
                if (e.target.value.trim()) setPickKey('')
              }}
            />
          </FormField>

          {previewKey ? (
            <p className="text-hint tabular-nums text-ink-secondary">
              Kulcs: <span className="font-medium text-ink">{fmtMatchKey(previewKey)}</span>
            </p>
          ) : freeText.trim() ? (
            <p className="text-hint text-danger-ink">
              Ebből a szövegből nem tudunk kulcsot képezni (kell dekor + méret).
            </p>
          ) : null}

          <div className="flex justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={resetForm}
            >
              Mégse
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={pending || !previewKey || (!editId && !supplierId)}
              onClick={() => {
                const key = previewKey
                if (!key) return
                startTransition(async () => {
                  const r = editId
                    ? await replaceSheetMaterialMapAction({
                        mapId: editId,
                        materialId,
                        newKey: key
                      })
                    : await upsertSheetMaterialMapAction({
                        materialId,
                        supplierId,
                        key
                      })
                  if (!r.ok) {
                    toast.error(r.message)
                    return
                  }
                  toast.success(r.message)
                  resetForm()
                  refresh()
                })
              }}
            >
              {editId ? 'Cserélém' : 'Hozzáadom'}
            </Button>
          </div>
        </div>
      ) : null}

      {canWrite && !adding && !editId ? (
        <div className="mt-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={pending || suppliers.length === 0}
            onClick={() => {
              setAdding(true)
              setEditId(null)
              setConfirmDeleteId(null)
              setSupplierId(suppliers[0]?.id ?? '')
              setPickKey('')
              setFreeText('')
            }}
          >
            Párosítás hozzáadása
          </Button>
        </div>
      ) : null}
    </FormSection>
  )
}
