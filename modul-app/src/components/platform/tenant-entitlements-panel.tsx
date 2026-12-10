'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { StatusBadge } from '@/components/patterns/status-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  setTenantAddon,
  setTenantPlan
} from '@/lib/platform/entitlement-actions'
import type {
  ProductAddon,
  ProductPlan
} from '@/lib/platform/entitlements'
import {
  bundledAddonKeysForPlan,
  INGYENES_MAG_LABELS,
  planBundleHint,
  PLAN_KEY
} from '@/lib/platform/plan-bundles'
import { WEBSHOP_ENABLED } from '@/lib/webshop/enabled'
import { cn } from '@/lib/utils'

/** Extrák sor sorrend — ismeretlen kulcsok a végére. */
const EXTRA_ADDON_ORDER = [
  'lapszabaszat',
  'pda_pos',
  'jelenlet',
  'footcounter',
  'partner_orders',
  'quote_ready_sms',
  'webshop',
  'kezi_rendelesek',
  'beszerzes',
  'pos',
  'product_labels'
] as const

/** Magban lévő / free feature add-on — Extrák listából kihagyjuk. */
const HIDE_FROM_EXTRAS = new Set(['product_labels', 'pos'])

type PlanOption = ProductPlan & { featureKeys: string[]; tenantCount: number }

type Props = {
  tenantId: string
  plans: PlanOption[]
  currentPlanId: string | null
  entitledCount: number
  addons: Array<ProductAddon & { featureKeys: string[]; enabled: boolean }>
}

function sortPlans(plans: PlanOption[]): PlanOption[] {
  const order = [
    PLAN_KEY.INGYENES,
    PLAN_KEY.BOLT,
    PLAN_KEY.BOLT_PLUS,
    PLAN_KEY.MUHELY,
    PLAN_KEY.PRO
  ]
  return [...plans].sort((a, b) => {
    const ia = order.indexOf(a.key as (typeof order)[number])
    const ib = order.indexOf(b.key as (typeof order)[number])
    if (ia === -1 && ib === -1) return a.name.localeCompare(b.name, 'hu')
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
}

function sortExtras(
  addons: Array<ProductAddon & { featureKeys: string[]; enabled: boolean }>
) {
  return [...addons].sort((a, b) => {
    const ia = EXTRA_ADDON_ORDER.indexOf(
      a.key as (typeof EXTRA_ADDON_ORDER)[number]
    )
    const ib = EXTRA_ADDON_ORDER.indexOf(
      b.key as (typeof EXTRA_ADDON_ORDER)[number]
    )
    if (ia === -1 && ib === -1) return a.name.localeCompare(b.name, 'hu')
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
}

export function TenantEntitlementsPanel({
  tenantId,
  plans,
  currentPlanId,
  entitledCount,
  addons
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [planOpen, setPlanOpen] = useState(false)
  const [selectedPlanId, setSelectedPlanId] = useState(currentPlanId ?? '')
  const [togglingAddonId, setTogglingAddonId] = useState<string | null>(null)

  const orderedPlans = useMemo(() => sortPlans(plans), [plans])
  const currentPlan =
    orderedPlans.find((p) => p.id === currentPlanId) ?? null
  const planKey = currentPlan?.key ?? null
  const bundledKeys = useMemo(
    () => new Set(bundledAddonKeysForPlan(planKey)),
    [planKey]
  )

  const boltIncluded = Boolean(planKey && planKey !== PLAN_KEY.INGYENES)
  const boltPlan = orderedPlans.find((p) => p.key === PLAN_KEY.BOLT)

  const extras = useMemo(
    () =>
      sortExtras(
        addons.filter((a) => {
          if (!a.active) return false
          if (HIDE_FROM_EXTRAS.has(a.key)) return false
          if (a.key === 'webshop' && !WEBSHOP_ENABLED) return false
          return true
        })
      ),
    [addons]
  )

  function openPlanDialog() {
    setSelectedPlanId(currentPlanId ?? '')
    setPlanOpen(true)
  }

  function handlePlanSave() {
    if (!selectedPlanId || selectedPlanId === currentPlanId) {
      setPlanOpen(false)
      return
    }
    startTransition(async () => {
      const res = await setTenantPlan({
        tenantId,
        planId: selectedPlanId
      })
      if (!res.ok) {
        toast.error(res.message ?? 'Plan váltás sikertelen.')
        return
      }
      toast.success(res.message ?? 'Plan beállítva.')
      setPlanOpen(false)
      router.refresh()
    })
  }

  function handleAddonToggle(
    addon: ProductAddon & { enabled: boolean },
    next: boolean
  ) {
    if (bundledKeys.has(addon.key) && addon.enabled) {
      toast.message('Plan része — válts plan-t, vagy használd a Haladó tabot.')
      return
    }
    setTogglingAddonId(addon.id)
    startTransition(async () => {
      const res = await setTenantAddon({
        tenantId,
        addonId: addon.id,
        enabled: next
      })
      setTogglingAddonId(null)
      if (!res.ok) {
        toast.error(res.message ?? 'Add-on mentés sikertelen.')
        return
      }
      toast.success(res.message ?? (next ? 'Bekapcsolva.' : 'Kikapcsolva.'))
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-hint text-ink-secondary">
          {entitledCount} aktív feature ·{' '}
          {currentPlan?.name ?? 'Nincs plan'}
        </p>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={openPlanDialog}
          disabled={pending}
        >
          Plan váltása
        </Button>
      </div>

      <section className="rounded-md border border-border bg-surface px-3 py-3">
        <h3 className="text-body font-semibold text-ink">Mag · Ingyenes</h3>
        <p className="mt-1 text-hint text-ink-secondary">
          A csomag része — ki nem kapcsolható a magból. Ritka tiltás: Haladó.
        </p>
        <p className="mt-2 text-[13px] leading-snug text-ink">
          {INGYENES_MAG_LABELS.join(' · ')}
        </p>
      </section>

      <section className="overflow-hidden rounded-md border border-border bg-surface">
        <div className="border-b border-border px-3 py-2.5">
          <h3 className="text-body font-semibold text-ink">Extrák</h3>
          <p className="mt-0.5 text-hint text-ink-secondary">
            Modul kapcsoló azonnali mentéssel. Plan bundel = Planben.
          </p>
        </div>

        <div className="divide-y divide-border">
          <div className="flex items-center justify-between gap-3 px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-label font-medium text-ink">Bolt csomag</p>
              <p className="mt-0.5 text-hint text-ink-secondary">
                Készlet · számla · forgalom · beszerzés · ÜR
              </p>
            </div>
            {boltIncluded ? (
              <StatusBadge tone="neutral">Planben</StatusBadge>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={() => {
                  if (boltPlan) setSelectedPlanId(boltPlan.id)
                  setPlanOpen(true)
                }}
              >
                Plan váltással
              </Button>
            )}
          </div>

          {extras.map((addon) => {
            const inBundle = bundledKeys.has(addon.key)
            const busy = pending && togglingAddonId === addon.id
            const switchLocked = inBundle && addon.enabled

            return (
              <div
                key={addon.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-label font-medium text-ink">
                      {addon.name}
                    </p>
                    {inBundle && addon.enabled ? (
                      <StatusBadge tone="neutral">Planben</StatusBadge>
                    ) : null}
                    {addon.enabled && !inBundle ? (
                      <StatusBadge tone="success">Bekapcsolva</StatusBadge>
                    ) : null}
                  </div>
                  {addon.description ? (
                    <p className="mt-0.5 text-hint text-ink-secondary">
                      {addon.description.slice(0, 90)}
                      {addon.description.length > 90 ? '…' : ''}
                    </p>
                  ) : null}
                </div>
                <Switch
                  id={`addon-${addon.key}`}
                  checked={addon.enabled}
                  disabled={busy || pending || switchLocked}
                  label={addon.enabled ? 'Be' : 'Ki'}
                  title={
                    switchLocked
                      ? 'Plan része — válts plan-t vagy Haladó'
                      : undefined
                  }
                  className="shrink-0 [&_label]:sr-only"
                  onCheckedChange={(next) => handleAddonToggle(addon, next)}
                />
              </div>
            )
          })}

          {extras.length === 0 ? (
            <p className="px-3 py-3 text-hint text-ink-secondary">
              Nincs elérhető add-on.
            </p>
          ) : null}
        </div>
      </section>

      <Dialog open={planOpen} onOpenChange={setPlanOpen}>
        <DialogContent className="max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Plan váltása</DialogTitle>
            <DialogDescription>
              Bundelt add-onok a plan szerint szinkronizálódnak.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[320px] space-y-1 overflow-y-auto">
            {orderedPlans.map((plan) => {
              const selected = selectedPlanId === plan.id
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={cn(
                    'flex w-full items-start gap-2 rounded-md border px-3 py-2.5 text-left transition-colors',
                    selected
                      ? 'border-primary bg-subtle'
                      : 'border-border hover:bg-subtle'
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-label font-medium text-ink">
                      {plan.name}
                      {plan.id === currentPlanId ? (
                        <span className="ml-1.5 text-hint font-normal text-ink-muted">
                          (jelenlegi)
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-hint text-ink-secondary">
                      {planBundleHint(plan.key) || plan.description || '—'}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setPlanOpen(false)}
            >
              Mégse
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={pending}
              disabled={
                !selectedPlanId || selectedPlanId === currentPlanId || pending
              }
              onClick={handlePlanSave}
            >
              Plan beállítása
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
