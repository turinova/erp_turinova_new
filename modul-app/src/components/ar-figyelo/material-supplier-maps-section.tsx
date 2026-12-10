'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import {
  deleteMaterialSupplierMapAction,
  upsertMaterialSupplierMapAction
} from '@/lib/ar-figyelo/actions'
import type { MaterialSupplierMapRow } from '@/lib/ar-figyelo/material-maps'
import { FormField } from '@/components/patterns/form-field'
import { FormSection } from '@/components/patterns/form-section'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MenuSelect } from '@/components/ui/menu-select'

type SupplierOpt = { id: string; name: string }

type Props = {
  materialKind: 'sheet' | 'linear' | 'accessory'
  materialId: string
  canWrite: boolean
  initialMaps: MaterialSupplierMapRow[]
  suppliers: SupplierOpt[]
}

export function MaterialSupplierMapsSection({
  materialKind,
  materialId,
  canWrite,
  initialMaps,
  suppliers
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [maps, setMaps] = useState(initialMaps)
  const [supplierId, setSupplierId] = useState('')
  const [externalCode, setExternalCode] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  useEffect(() => {
    setMaps(initialMaps)
  }, [initialMaps])

  function refreshAfter() {
    router.refresh()
  }

  return (
    <FormSection
      title="Beszállítói párosítások"
      description="Ár figyelő: melyik beszállítói cikkszám tartozik ehhez az anyaghoz. Az Ár figyelő várólistáján is párosíthatsz."
      columns={1}
    >
      {maps.length === 0 ? (
        <p className="text-[13px] text-ink-secondary">
          Még nincs párosítás. Add meg a beszállítót és a számlán lévő
          cikkszámot, vagy párosíts az{' '}
          <Link
            href="/ar-figyelo?type=unknown"
            className="font-medium text-ink underline-offset-2 hover:underline"
          >
            Ár figyelőben
          </Link>
          .
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-border text-ink-secondary">
                <th className="px-3 py-2 font-medium">Beszállító</th>
                <th className="px-3 py-2 font-medium">Cikkszám</th>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Művelet</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {maps.map((m) => (
                <tr
                  key={m.id}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-3 py-2 align-middle text-ink">
                    {m.supplierName}
                  </td>
                  <td className="px-3 py-2 align-middle font-mono text-[12px] text-ink">
                    {m.externalCode}
                  </td>
                  <td className="px-3 py-2 align-middle text-right">
                    {canWrite ? (
                      confirmDeleteId === m.id ? (
                        <span className="inline-flex items-center gap-1.5">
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
                                const r = await deleteMaterialSupplierMapAction(
                                  m.id
                                )
                                if (!r.ok) {
                                  toast.error(r.message)
                                  return
                                }
                                setMaps((prev) =>
                                  prev.filter((x) => x.id !== m.id)
                                )
                                setConfirmDeleteId(null)
                                toast.message('Párosítás törölve.')
                                refreshAfter()
                              })
                            }}
                          >
                            Törlöm
                          </Button>
                        </span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={pending}
                          onClick={() => setConfirmDeleteId(m.id)}
                        >
                          Törlés
                        </Button>
                      )
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canWrite ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <FormField label="Beszállító" htmlFor="msm-supplier">
            <MenuSelect
              id="msm-supplier"
              value={supplierId}
              allowEmpty
              searchable
              placeholder="Válassz beszállítót…"
              disabled={pending || suppliers.length === 0}
              options={suppliers.map((s) => ({
                value: s.id,
                label: s.name
              }))}
              onChange={setSupplierId}
            />
          </FormField>
          <FormField label="Beszállítói cikkszám" htmlFor="msm-code">
            <Input
              id="msm-code"
              className="h-8"
              value={externalCode}
              disabled={pending}
              placeholder="SKU / EAN a számláról"
              onChange={(e) => setExternalCode(e.target.value)}
            />
          </FormField>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8"
            disabled={pending || !supplierId || !externalCode.trim()}
            onClick={() => {
              const sid = supplierId
              const code = externalCode.trim()
              startTransition(async () => {
                const r = await upsertMaterialSupplierMapAction({
                  materialKind,
                  materialId,
                  supplierId: sid,
                  externalCode: code
                })
                if (!r.ok) {
                  toast.error(r.message)
                  return
                }
                const supplierName =
                  suppliers.find((s) => s.id === sid)?.name ?? 'Beszállító'
                setMaps((prev) => {
                  const nextCode = code.toLowerCase()
                  const without = prev.filter(
                    (x) =>
                      !(
                        x.supplierId === sid &&
                        x.externalCode.toLowerCase() === nextCode
                      )
                  )
                  return [
                    {
                      id: `local-${sid}-${nextCode}`,
                      supplierId: sid,
                      supplierName,
                      externalCode: nextCode,
                      createdAt: new Date().toISOString(),
                      isPrimary: !prev.some(
                        (x) => x.isPrimary && x.supplierId !== sid
                      )
                    },
                    ...without
                  ]
                })
                setExternalCode('')
                toast.success('Párosítás mentve.')
                refreshAfter()
              })
            }}
          >
            Párosítás mentése
          </Button>
        </div>
      ) : null}
    </FormSection>
  )
}
