'use client'

import Link from 'next/link'
import { useActionState, useEffect, useState } from 'react'

import { FormField } from '@/components/patterns/form-field'
import { PhoneInput } from '@/components/patterns/phone-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  registerSelfServeTenantAction,
  type RegisterState
} from '@/lib/auth/self-serve-register'

const initialState: RegisterState = {}

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(
    registerSelfServeTenantAction,
    initialState
  )
  const [openedAt] = useState(() => Date.now())
  const [phone, setPhone] = useState('+36')

  useEffect(() => {
    if (state.ok) {
      // honeypot — no-op
    }
  }, [state.ok])

  return (
    <form action={formAction} className="flex w-full flex-col gap-3.5">
      <input type="hidden" name="formOpenedAt" value={openedAt} />
      {/* honeypot */}
      <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
        <label htmlFor="website">Website</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <FormField
        label="Cégnév"
        htmlFor="companyName"
        required
        error={state.fieldErrors?.companyName}
      >
        <Input
          id="companyName"
          name="companyName"
          type="text"
          autoComplete="organization"
          required
          minLength={2}
          maxLength={160}
          placeholder="Példa Kft."
        />
      </FormField>

      <FormField
        label="E-mail"
        htmlFor="email"
        required
        error={state.fieldErrors?.email}
      >
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="nev@ceg.hu"
        />
      </FormField>

      <FormField
        label="Jelszó"
        htmlFor="password"
        required
        error={state.fieldErrors?.password}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="Legalább 8 karakter"
        />
      </FormField>

      <FormField
        label="Telefonszám"
        htmlFor="phone"
        required
        error={state.fieldErrors?.phone}
      >
        <PhoneInput
          id="phone"
          name="phone"
          required
          value={phone}
          onValueChange={(v) => setPhone(v.trim() === '' ? '+36' : v)}
        />
      </FormField>

      <label className="flex items-start gap-2 text-hint text-ink-secondary">
        <input
          type="checkbox"
          name="acceptTerms"
          className="mt-0.5 size-3.5 shrink-0 rounded border-border"
          required
        />
        <span>
          Elfogadom az ÁSZF-et és az adatkezelési tájékoztatót. A Turinova nem
          pénztárgép — a hivatalos nyugtát a NAV által engedélyezett eszközöd
          adja.
        </span>
      </label>
      {state.fieldErrors?.acceptTerms ? (
        <p className="text-hint text-danger-ink" role="alert">
          {state.fieldErrors.acceptTerms}
        </p>
      ) : null}

      {state.error ? (
        <p
          className="border border-danger/30 bg-danger-soft px-2.5 py-1.5 text-hint text-danger-ink"
          role="alert"
        >
          {state.error}
        </p>
      ) : null}

      <p className="text-hint text-ink-muted">
        Ingyenes csomag: 1 bolt, 1 adminisztrátor, határidő nélkül. Az adószámot
        a belépés után a Cégadatoknál adod meg.
      </p>

      <Button type="submit" loading={pending} className="w-full" size="md">
        Ingyenes fiók létrehozása
      </Button>

      <p className="text-center text-hint text-ink-secondary">
        Már van fiókod?{' '}
        <Link href="/login" className="font-medium text-ink underline-offset-2 hover:underline">
          Belépés
        </Link>
      </p>
    </form>
  )
}
