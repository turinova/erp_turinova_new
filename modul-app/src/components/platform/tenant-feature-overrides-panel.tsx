'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { setTenantFeatureOverrides } from '@/lib/platform/entitlement-actions'
import type { TenantFeatureRow } from '@/lib/platform/entitlement-queries'
import { cn } from '@/lib/utils'

type Props = {
  tenantId: string
  features: TenantFeatureRow[]
}

function entitledMap(features: TenantFeatureRow[]): Record<string, boolean> {
  const init: Record<string, boolean> = {}
  for (const f of features) init[f.key] = f.entitled
  return init
}

export function TenantFeatureOverridesPanel({ tenantId, features }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [draft, setDraft] = useState<Record<string, boolean>>(() =>
    entitledMap(features)
  )

  useEffect(() => {
    setDraft(entitledMap(features))
  }, [features])

  const byCategory = useMemo(() => {
    const map = new Map<string, TenantFeatureRow[]>()
    for (const f of features) {
      const list = map.get(f.category) ?? []
      list.push(f)
      map.set(f.category, list)
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b, 'hu'))
  }, [features])

  const dirtyCount = useMemo(() => {
    let n = 0
    for (const f of features) {
      if ((draft[f.key] ?? f.entitled) !== f.entitled) n += 1
    }
    return n
  }, [draft, features])

  function handleSave() {
    const desired: Record<string, boolean> = {}
    for (const f of features) {
      desired[f.key] = draft[f.key] ?? f.entitled
    }
    startTransition(async () => {
      const res = await setTenantFeatureOverrides({ tenantId, desired })
      if (!res.ok) {
        toast.error(res.message ?? 'Override mentés sikertelen.')
        return
      }
      toast.success(res.message ?? 'Feature override mentve.')
      router.refresh()
    })
  }

  function resetToEntitled() {
    const next: Record<string, boolean> = {}
    for (const f of features) next[f.key] = f.entitled
    setDraft(next)
  }

  return (
    <section className="rounded-md border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-body font-semibold text-ink">
            Feature override
          </h2>
          <p className="mt-1 text-hint text-ink-secondary">
            Nyers oldal / feature ki-be. Napi ops: Extrák az Előfizetés tabon.
            /home nem kapcsolható ki.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={pending || dirtyCount === 0}
            onClick={resetToEntitled}
          >
            Visszaállítás
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={pending}
            disabled={dirtyCount === 0}
            onClick={handleSave}
          >
            Mentés{dirtyCount > 0 ? ` (${dirtyCount})` : ''}
          </Button>
        </div>
      </div>

      <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
        {byCategory.map(([category, rows]) => (
          <div key={category}>
            <p className="mb-1.5 text-hint font-medium text-ink-secondary">
              {category}
            </p>
            <ul className="space-y-1">
              {rows.map((f) => {
                const checked = draft[f.key] ?? f.entitled
                const locked = f.key === '/home'
                const overridden = f.override !== null
                return (
                  <li key={f.key}>
                    <label
                      className={cn(
                        'flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 hover:bg-subtle',
                        locked && 'cursor-not-allowed opacity-60'
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        disabled={locked || pending}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            [f.key]: e.target.checked
                          }))
                        }
                      />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-ink">
                          {f.label}
                          {overridden ? (
                            <span className="ml-1 text-hint text-ink-muted">
                              (override)
                            </span>
                          ) : null}
                        </span>
                        <span className="block font-mono text-[11px] text-ink-muted">
                          {f.key}
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
