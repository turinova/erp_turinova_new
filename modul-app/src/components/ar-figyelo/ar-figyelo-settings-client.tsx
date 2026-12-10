'use client'

import { ArrowLeft, X } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'

import { PageHeaderWithNav as PageHeader } from '@/components/patterns/page-header-with-nav'
import { Button, buttonVariants } from '@/components/ui/button'
import { MenuSelect } from '@/components/ui/menu-select'
import {
  backfillArFigyeloYearAction,
  deleteIgnorePatternAction,
  saveArFigyeloSettingsAction,
  setSupplierArProfileAction
} from '@/lib/ar-figyelo/actions'
import type { ArFigyeloSupplierSetup } from '@/lib/ar-figyelo/queries'
import type { ArFigyeloSettings } from '@/lib/ar-figyelo/settings'
import { cn } from '@/lib/utils'

import { fmtDate } from './ar-figyelo-format'

type Props = {
  settings: ArFigyeloSettings
  suppliers: ArFigyeloSupplierSetup[]
  profiles: Array<{ key: string; label: string }>
  canWrite: boolean
  currentYear: number
}

export function ArFigyeloSettingsClient({
  settings,
  suppliers,
  profiles,
  canWrite,
  currentYear
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<null | 'save' | 'backfill' | string>(null)
  const [recalcSell, setRecalcSell] = useState(settings.recalcSellDefault)
  const [year, setYear] = useState(String(currentYear))
  const [backfillMsg, setBackfillMsg] = useState<string | null>(null)
  const [openSupplier, setOpenSupplier] = useState<string | null>(null)

  useEffect(() => {
    setRecalcSell(settings.recalcSellDefault)
  }, [settings])

  function act(
    key: string,
    fn: () => Promise<{ ok: boolean; message?: string }>,
    onDone?: (r: { ok: boolean; message?: string }) => void
  ) {
    setBusy(key)
    startTransition(async () => {
      const r = await fn()
      setBusy(null)
      if (!r?.ok) toast.error(r?.message ?? 'Nem sikerült.')
      else if (r.message) toast.success(r.message)
      onDone?.(r)
      router.refresh()
    })
  }

  const disabled = !canWrite || pending

  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader
        title="Ár figyelő beállítások"
        description="Ezt egyszer kell beállítani. A mindennapi munka az Ár figyelő oldalon van."
        actions={
          <Link
            href="/ar-figyelo"
            className={cn(buttonVariants({ variant: 'ghost' }), 'no-underline')}
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Vissza az Ár figyelőhöz
          </Link>
        }
      />

      <section className="space-y-3 rounded-md border border-border bg-surface p-3.5">
        <div>
          <h2 className="text-h3 text-ink">Árfrissítés</h2>
          <p className="mt-0.5 text-hint text-ink-secondary">
            Minden reggel megnézzük az új számlákat, és kigyűjtjük, hol változott a
            beszállító ára. Árat soha nem írunk át magunktól — mindig te döntesz.
          </p>
        </div>

        <label className="flex items-start gap-2 text-body text-ink">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={recalcSell}
            disabled={disabled}
            onChange={(e) => setRecalcSell(e.target.checked)}
          />
          <span>
            Frissítéskor az eladási árat is számoljuk újra (alapból)
            <span className="block text-hint text-ink-secondary">
              A megszokott haszonnal (árrés szorzó). Frissítéskor soronként is
              átállíthatod.
            </span>
          </span>
        </label>

        <div className="flex justify-end">
          <Button
            disabled={disabled}
            loading={busy === 'save'}
            onClick={() =>
              act('save', () =>
                saveArFigyeloSettingsAction({ recalcSellDefault: recalcSell })
              )
            }
          >
            Mentés
          </Button>
        </div>
      </section>

      <section className="space-y-3 rounded-md border border-border bg-surface p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-h3 text-ink">Figyelt beszállítók</h2>
            <p className="mt-0.5 text-hint text-ink-secondary">
              Minden beszállító másképp írja a számlát. A „Számla típusa” mondja meg,
              hogyan olvassuk — általában magától felismerjük.
            </p>
          </div>
          <Link
            href="/beszallitok"
            className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'no-underline')}
          >
            Beszállító hozzáadása
          </Link>
        </div>

        {suppliers.length === 0 ? (
          <p className="text-body text-ink-secondary">
            Még egy beszállítót sem figyelünk. Nyisd meg a beszállítót, és kapcsold
            be rajta az „Ár figyelő” jelölőt.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border text-ink-secondary">
                  <th className="px-3 py-2 font-medium">Beszállító</th>
                  <th className="px-3 py-2 font-medium">Számla típusa</th>
                  <th className="px-3 py-2 text-right font-medium tabular-nums">Megtanult tétel</th>
                  <th className="px-3 py-2 text-right font-medium tabular-nums">Ismeretlen</th>
                  <th className="px-3 py-2 font-medium">Utolsó számla</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <SupplierRows
                    key={s.id}
                    supplier={s}
                    profiles={profiles}
                    open={openSupplier === s.id}
                    disabled={disabled}
                    busyKey={busy}
                    onToggle={() => setOpenSupplier(openSupplier === s.id ? null : s.id)}
                    onProfile={(profile) =>
                      act(`profile:${s.id}`, () =>
                        setSupplierArProfileAction({ supplierId: s.id, profile })
                      )
                    }
                    onDeleteIgnore={(id) =>
                      act(`ignore:${id}`, () => deleteIgnorePatternAction(id))
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-md border border-border bg-surface p-3.5">
        <div>
          <h2 className="text-h3 text-ink">Régi számlák betöltése</h2>
          <p className="mt-0.5 text-hint text-ink-secondary">
            Csak egyszer kell, az elején. Letöltjük az év számláit, és megtanuljuk
            belőlük a tételeket. Árat csak a legutolsó számlából javaslunk; régi
            számla nem ír át semmit magától. Néhány percig is eltarthat.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-28">
            <label className="mb-1 block text-hint text-ink-secondary" htmlFor="af-year">
              Év
            </label>
            <MenuSelect
              id="af-year"
              value={year}
              allowEmpty={false}
              disabled={disabled}
              options={[currentYear, currentYear - 1].map((y) => ({
                value: String(y),
                label: String(y)
              }))}
              onChange={setYear}
            />
          </div>
          <Button
            variant="secondary"
            disabled={disabled}
            loading={busy === 'backfill'}
            onClick={() => {
              setBackfillMsg(null)
              act('backfill', () => backfillArFigyeloYearAction(Number(year)), (r) =>
                setBackfillMsg(r.message ?? null)
              )
            }}
          >
            Régi számlák betöltése
          </Button>
        </div>
        {busy === 'backfill' ? (
          <p className="text-hint text-ink-secondary" role="status">
            Dolgozunk rajta… ne zárd be az oldalt.
          </p>
        ) : backfillMsg ? (
          <p className="text-hint text-ink-secondary" role="status">
            {backfillMsg}
          </p>
        ) : null}
      </section>
    </div>
  )
}

function SupplierRows({
  supplier: s,
  profiles,
  open,
  disabled,
  busyKey,
  onToggle,
  onProfile,
  onDeleteIgnore
}: {
  supplier: ArFigyeloSupplierSetup
  profiles: Array<{ key: string; label: string }>
  open: boolean
  disabled: boolean
  busyKey: string | null
  onToggle: () => void
  onProfile: (profile: string | null) => void
  onDeleteIgnore: (id: string) => void
}) {
  const value = s.profileExplicit ? s.profileKey : 'auto'
  return (
    <>
      <tr className="border-b border-border">
        <td className="px-3 py-2 align-top">
          <div className="font-medium text-ink">{s.name}</div>
          <button
            type="button"
            className="text-hint text-ink-muted underline hover:text-ink"
            onClick={onToggle}
            aria-expanded={open}
          >
            {open ? 'Kevesebb' : `Kihagyott minták (${s.ignores.length})`}
          </button>
        </td>
        <td className="px-3 py-2 align-top">
          <div className="w-[13rem]">
            <MenuSelect
              id={`af-profile-${s.id}`}
              value={value}
              allowEmpty={false}
              disabled={disabled || busyKey === `profile:${s.id}`}
              options={[
                {
                  value: 'auto',
                  label: s.profileExplicit ? 'Automatikus' : `Automatikus (${s.profileLabel})`
                },
                ...profiles.map((p) => ({ value: p.key, label: p.label }))
              ]}
              onChange={(v) => onProfile(v === 'auto' ? null : v)}
            />
          </div>
          <div className="mt-1 max-w-[18rem] text-hint text-ink-muted">{s.profileNote}</div>
        </td>
        <td className="px-3 py-2 text-right align-top tabular-nums">{s.mapCount}</td>
        <td className="px-3 py-2 text-right align-top tabular-nums">
          {s.unknownCount > 0 ? (
            <Link
              href={`/ar-figyelo?type=unknown&supplier=${s.id}`}
              className="text-ink underline"
            >
              {s.unknownCount}
            </Link>
          ) : (
            0
          )}
        </td>
        <td className="px-3 py-2 align-top">{fmtDate(s.lastInvoiceDate)}</td>
      </tr>
      {open ? (
        <tr className="border-b border-border bg-subtle/40">
          <td colSpan={5} className="px-3 py-2">
            {s.ignores.length === 0 ? (
              <p className="text-hint text-ink-secondary">
                Nincs kihagyott minta. Az Ár figyelőben az „Ezzel nem foglalkozunk”
                gomb ide tesz bejegyzést.
              </p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {s.ignores.map((ig) => (
                  <li key={ig.id}>
                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[12px] text-ink">
                      {ig.pattern.replace(/^(desc|code):/, '')}
                      <button
                        type="button"
                        disabled={disabled || busyKey === `ignore:${ig.id}`}
                        className="rounded p-0.5 text-ink-muted hover:bg-subtle hover:text-ink"
                        aria-label={`Újra figyeljük: ${ig.pattern}`}
                        onClick={() => onDeleteIgnore(ig.id)}
                      >
                        <X className="size-3" aria-hidden />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      ) : null}
    </>
  )
}
