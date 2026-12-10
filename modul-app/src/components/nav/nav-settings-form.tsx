'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition } from 'react'

import { FormField } from '@/components/patterns/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  backfillNavInboundYearAction,
  backfillNavOutboundYearAction,
  saveNavSettingsAction,
  syncNavNowAction,
  testNavConnectionAction
} from '@/lib/nav/actions'
import { budapestNowParts } from '@/lib/nav/forgalom-range'
import type { TenantNavSettings } from '@/lib/nav/types'

type Props = {
  initial: TenantNavSettings
  canWrite: boolean
}

function formatTs(iso: string | null): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleString('hu-HU', {
      timeZone: 'Europe/Budapest',
      dateStyle: 'short',
      timeStyle: 'short'
    })
  } catch {
    return iso
  }
}

export function NavSettingsForm({ initial, canWrite }: Props) {
  const router = useRouter()
  const [login, setLogin] = useState(initial.login ?? '')
  const [password, setPassword] = useState('')
  const [signKey, setSignKey] = useState('')
  const [taxNumber, setTaxNumber] = useState(initial.tax_number ?? '')
  const [osaEnabled, setOsaEnabled] = useState(initial.osa_enabled)
  const [opgEnabled, setOpgEnabled] = useState(initial.opg_enabled)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const [busy, setBusy] = useState<null | 'save' | 'sync' | 'backfill'>(null)
  const [backfillOut, setBackfillOut] = useState(true)
  const [backfillIn, setBackfillIn] = useState(true)

  const hasPassword = Boolean(initial.password?.trim())
  const hasSignKey = Boolean(initial.sign_key?.trim())

  useEffect(() => {
    setLogin(initial.login ?? '')
    setTaxNumber(initial.tax_number ?? '')
    setOsaEnabled(initial.osa_enabled)
    setOpgEnabled(initial.opg_enabled)
    setPassword('')
    setSignKey('')
  }, [initial])

  return (
    <div className="max-w-xl space-y-4">
      <div className="rounded-md border border-border bg-surface p-3.5 space-y-3">
        <div>
          <h2 className="text-h3 text-ink">Technikai felhasználó</h2>
          <p className="mt-0.5 text-hint text-ink-secondary">
            Online Számla → Felhasználók → technikai user. A jelszó és az
            aláírókulcs csak mentéskor kerül be; a felület nem mutatja vissza.
          </p>
        </div>

        <FormField label="Adószám" htmlFor="nav-tax" required>
          <Input
            id="nav-tax"
            value={taxNumber}
            disabled={!canWrite || pending}
            onChange={(e) => setTaxNumber(e.target.value)}
            placeholder="12345678"
            autoComplete="off"
          />
        </FormField>

        <FormField label="Technikai login" htmlFor="nav-login" required>
          <Input
            id="nav-login"
            value={login}
            disabled={!canWrite || pending}
            onChange={(e) => setLogin(e.target.value)}
            autoComplete="off"
          />
        </FormField>

        <FormField
          label="Jelszó"
          htmlFor="nav-password"
          required={!hasPassword}
          hint={
            hasPassword
              ? 'Üresen hagyva a mentett jelszó megmarad.'
              : undefined
          }
        >
          <Input
            id="nav-password"
            type="password"
            value={password}
            disabled={!canWrite || pending}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder={hasPassword ? '••••••••' : undefined}
          />
        </FormField>

        <FormField
          label="Aláírókulcs"
          htmlFor="nav-sign"
          required={!hasSignKey}
          hint={
            hasSignKey
              ? 'Üresen hagyva a mentett kulcs megmarad.'
              : undefined
          }
        >
          <Input
            id="nav-sign"
            type="password"
            value={signKey}
            disabled={!canWrite || pending}
            onChange={(e) => setSignKey(e.target.value)}
            autoComplete="new-password"
            placeholder={hasSignKey ? '••••••••' : undefined}
          />
        </FormField>

        <label className="flex items-start gap-2 text-body text-ink">
          <input
            type="checkbox"
            checked={osaEnabled}
            disabled={!canWrite || pending}
            onChange={(e) => setOsaEnabled(e.target.checked)}
            className="mt-0.5 size-4 rounded border-border"
          />
          <span>
            Online számla lekérdezés (OSA)
            <span className="block text-hint text-ink-secondary">
              Kimenő számlák napi forgalomhoz.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2 text-body text-ink">
          <input
            type="checkbox"
            checked={opgEnabled}
            disabled={!canWrite || pending}
            onChange={(e) => setOpgEnabled(e.target.checked)}
            className="mt-0.5 size-4 rounded border-border"
          />
          <span>
            Pénztárgép napló (OPG)
            <span className="block text-hint text-ink-secondary">
              Kell a NAV Felhasználókezelőben: „OPG napló lekérdezés” pipa.
            </span>
          </span>
        </label>

        {error ? (
          <p className="text-hint text-danger-ink break-words" role="alert">
            {error}
          </p>
        ) : null}
        {message ? (
          <p
            className="text-hint text-success-ink break-words whitespace-pre-wrap"
            role="status"
          >
            {message}
          </p>
        ) : null}

        <div className="flex justify-end pt-1">
          <Button
            type="button"
            disabled={!canWrite || pending}
            loading={busy === 'save'}
            onClick={() => {
              setError(null)
              setMessage(null)
              setBusy('save')
              startTransition(async () => {
                const save = await saveNavSettingsAction({
                  login,
                  password,
                  signKey,
                  taxNumber,
                  osaEnabled,
                  opgEnabled
                })
                if (!save.ok) {
                  setBusy(null)
                  setError(save.message)
                  return
                }
                const test = await testNavConnectionAction()
                setBusy(null)
                if (!test.ok) {
                  setError(`Mentettük, de a NAV nem fogadta el: ${test.message}`)
                  router.refresh()
                  return
                }
                setMessage(`Mentve, a kapcsolat működik. ${test.message ?? ''}`.trim())
                router.refresh()
              })
            }}
          >
            Mentés és ellenőrzés
          </Button>
        </div>
      </div>

      {hasPassword && hasSignKey ? (
        <div className="rounded-md border border-border bg-surface p-3.5 space-y-3">
          <div>
            <h2 className="text-h3 text-ink">Automatikus letöltés</h2>
            <p className="mt-0.5 text-hint text-ink-secondary">
              Minden reggel magától letöltjük az elmúlt 2 hét számláit és a
              pénztárgép adatait, és lefut az Ár figyelő is. Nincs teendőd vele.
            </p>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
            <dt className="text-ink-secondary">Számlák (kimenő + bejövő)</dt>
            <dd className="text-ink">{formatTs(initial.last_osa_sync_at)}</dd>
            <dt className="text-ink-secondary">Pénztárgép</dt>
            <dd className="text-ink">{formatTs(initial.last_opg_sync_at)}</dd>
          </dl>
          {initial.last_error ? (
            <p className="text-hint text-danger-ink break-words" role="status">
              Legutóbbi hiba ({formatTs(initial.last_error_at)}): {initial.last_error}
            </p>
          ) : null}
          {canWrite ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                loading={busy === 'sync'}
                onClick={() => {
                  setError(null)
                  setMessage(null)
                  setBusy('sync')
                  startTransition(async () => {
                    const result = await syncNavNowAction()
                    setBusy(null)
                    if (!result.ok) {
                      setError(result.message)
                      return
                    }
                    setMessage(result.message ?? 'Letöltve.')
                    router.refresh()
                  })
                }}
              >
                Frissítés most
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {canWrite && hasPassword && hasSignKey ? (
        <details className="rounded-md border border-border bg-surface p-3.5">
          <summary className="cursor-pointer text-h3 text-ink">
            Régi számlák letöltése
          </summary>
          <div className="mt-3 space-y-3">
            <p className="text-hint text-ink-secondary">
              Csak egyszer kell, az elején — hogy a Forgalom és a bejövő számla
              riportok az év elejétől teljesek legyenek. Néhány percig tarthat.
              (Az Ár figyelő régi számláit az Ár figyelő → Beállítások oldalon
              töltheted be.)
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-body text-ink">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={backfillOut}
                  onChange={(e) => setBackfillOut(e.target.checked)}
                />
                Kimenő számlák
              </label>
              <label className="flex items-center gap-2 text-body text-ink">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={backfillIn}
                  onChange={(e) => setBackfillIn(e.target.checked)}
                />
                Bejövő számlák
              </label>
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={pending || (!backfillOut && !backfillIn)}
                loading={busy === 'backfill'}
                onClick={() => {
                  setError(null)
                  setMessage(null)
                  setBusy('backfill')
                  startTransition(async () => {
                    const y = budapestNowParts().year
                    const parts: string[] = []
                    if (backfillOut) {
                      const r = await backfillNavOutboundYearAction(y)
                      if (!r.ok) {
                        setBusy(null)
                        setError(`Kimenő: ${r.message}`)
                        return
                      }
                      parts.push(r.message ?? 'Kimenő kész.')
                    }
                    if (backfillIn) {
                      const r = await backfillNavInboundYearAction(y)
                      if (!r.ok) {
                        setBusy(null)
                        setError(`Bejövő: ${r.message}`)
                        return
                      }
                      parts.push(r.message ?? 'Bejövő kész.')
                    }
                    setBusy(null)
                    setMessage(parts.join(' '))
                    router.refresh()
                  })
                }}
              >
                {budapestNowParts().year} letöltése
              </Button>
            </div>
          </div>
        </details>
      ) : null}
    </div>
  )
}
