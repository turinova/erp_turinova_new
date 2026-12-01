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

        <div className="rounded-md border border-border bg-subtle/40 px-3 py-2 text-hint text-ink-secondary space-y-0.5">
          <p>
            Online számla sync:{' '}
            <span className="text-ink">{formatTs(initial.last_osa_sync_at)}</span>
          </p>
          <p>
            Pénztárgép sync:{' '}
            <span className="text-ink">{formatTs(initial.last_opg_sync_at)}</span>
          </p>
          {initial.last_error ? (
            <p className="text-danger-ink" role="status">
              Utolsó hiba: {initial.last_error}
            </p>
          ) : null}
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

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            disabled={!canWrite || pending}
            onClick={() => {
              setError(null)
              setMessage(null)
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
                  setError(save.message)
                  return
                }
                const test = await testNavConnectionAction()
                if (!test.ok) {
                  setError(test.message)
                  setMessage('Mentve, de a kapcsolat teszt sikertelen.')
                  return
                }
                setMessage(test.message ?? 'OK')
                router.refresh()
              })
            }}
          >
            Mentés és teszt
          </Button>
          <Button
            type="button"
            disabled={!canWrite || pending}
            onClick={() => {
              setError(null)
              setMessage(null)
              startTransition(async () => {
                const result = await saveNavSettingsAction({
                  login,
                  password,
                  signKey,
                  taxNumber,
                  osaEnabled,
                  opgEnabled
                })
                if (!result.ok) {
                  setError(result.message)
                  return
                }
                setMessage(result.message ?? 'Mentve.')
                router.refresh()
              })
            }}
          >
            Mentés
          </Button>
        </div>
      </div>

      {canWrite && hasPassword && hasSignKey ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setError(null)
              setMessage(null)
              startTransition(async () => {
                const y = budapestNowParts().year
                const result = await backfillNavOutboundYearAction(y)
                if (!result.ok) {
                  setError(result.message)
                  return
                }
                setMessage(result.message ?? 'Éves feltöltés kész.')
                router.refresh()
              })
            }}
          >
            Kimenő számlák feltöltése ({budapestNowParts().year})
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setError(null)
              setMessage(null)
              startTransition(async () => {
                const y = budapestNowParts().year
                const result = await backfillNavInboundYearAction(y)
                if (!result.ok) {
                  setError(result.message)
                  return
                }
                setMessage(result.message ?? 'Bejövő feltöltés kész.')
                router.refresh()
              })
            }}
          >
            Bejövő számlák feltöltése ({budapestNowParts().year})
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => {
              setError(null)
              setMessage(null)
              startTransition(async () => {
                const result = await syncNavNowAction()
                if (!result.ok) {
                  setError(result.message)
                  return
                }
                setMessage(result.message ?? 'Szinkron kész.')
                router.refresh()
              })
            }}
          >
            Frissítés most (14 nap + OPG)
          </Button>
        </div>
      ) : null}
    </div>
  )
}
