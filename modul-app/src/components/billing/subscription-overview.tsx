'use client'

import Link from 'next/link'
import { Phone } from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import {
  ACCESS_META,
  formatAccessDateHu,
  tenantAccessMessage,
  type DerivedAccessStatus
} from '@/lib/billing/access'
import {
  tenantPlanBlurb,
  tenantPlanLabel
} from '@/lib/billing/plan-subscription-copy'
import type { SmsUsageSummary } from '@/lib/billing/subscription-overview'
import type { PlanKey } from '@/lib/platform/plan-bundles'
import { cn } from '@/lib/utils'

const SUPPORT_PHONE_DISPLAY = '+36 30 999 2800'
const SUPPORT_PHONE_E164 = '+36309992800'
const SUPPORT_EMAIL = 'info@turinova.hu'

type Props = {
  derivedStatus: DerivedAccessStatus
  accessUntil: string | null
  planKey: PlanKey | null
  planName: string | null
  heroChips: string[]
  smsUsage: SmsUsageSummary | null
}

function smsMonthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat('hu-HU', {
    year: 'numeric',
    month: 'long',
    timeZone: 'UTC'
  }).format(new Date(Date.UTC(year, month - 1, 1)))
}

function accessDateLine(input: {
  status: DerivedAccessStatus
  accessUntil: string | null
}): string | null {
  const label = formatAccessDateHu(input.accessUntil)
  switch (input.status) {
    case 'trial':
      return label ? `Próba ${label}-ig` : null
    case 'ok':
      return label ? `Érvényes ${label}-ig` : null
    case 'grace':
    case 'expired':
      return label ? `Lejárt: ${label}` : null
    default:
      return null
  }
}

/** Plan-specifikus hero skin — egy kivételes felület (doc 02 flat alól). */
function heroSkin(input: {
  planKey: PlanKey | null
  attention: boolean
}): {
  rim: string
  glow: string
  panel: string
  chip: string
  badge: string
} {
  if (input.attention) {
    return {
      rim: 'bg-gradient-to-br from-amber-300 via-orange-500 to-stone-900',
      glow: 'shadow-[0_0_48px_rgba(251,191,36,0.28),0_24px_48px_rgba(0,0,0,0.14)]',
      panel:
        'bg-[linear-gradient(160deg,#1c1917_0%,#292524_55%,#78350f_100%)]',
      chip: 'border-amber-200/20 bg-white/5 text-amber-50/90',
      badge:
        'border border-amber-300/40 bg-amber-400/15 text-amber-100'
    }
  }

  switch (input.planKey) {
    case 'bolt_plus':
      return {
        rim: 'bg-gradient-to-br from-sky-300 via-zinc-900 to-cyan-700',
        glow: 'shadow-[0_0_48px_rgba(56,189,248,0.28),0_24px_48px_rgba(0,0,0,0.14)]',
        panel:
          'bg-[linear-gradient(160deg,#18181b_0%,#0c1929_60%,#164e63_100%)]',
        chip: 'border-sky-200/20 bg-white/5 text-sky-50/90',
        badge: 'border border-sky-300/40 bg-sky-400/15 text-sky-100'
      }
    case 'muhely':
      return {
        rim: 'bg-gradient-to-br from-orange-200 via-zinc-900 to-teal-800',
        glow: 'shadow-[0_0_48px_rgba(45,212,191,0.22),0_24px_48px_rgba(0,0,0,0.14)]',
        panel:
          'bg-[linear-gradient(160deg,#18181b_0%,#1c1917_50%,#115e59_100%)]',
        chip: 'border-teal-100/20 bg-white/5 text-teal-50/90',
        badge: 'border border-teal-300/40 bg-teal-400/15 text-teal-100'
      }
    case 'pro':
      return {
        rim: 'bg-gradient-to-br from-violet-300 via-zinc-900 to-fuchsia-800',
        glow: 'shadow-[0_0_48px_rgba(192,132,252,0.25),0_24px_48px_rgba(0,0,0,0.14)]',
        panel:
          'bg-[linear-gradient(160deg,#18181b_0%,#1e1b4b_55%,#581c87_100%)]',
        chip: 'border-violet-200/20 bg-white/5 text-violet-50/90',
        badge:
          'border border-violet-300/40 bg-violet-400/15 text-violet-100'
      }
    case 'bolt':
      return {
        rim: 'bg-gradient-to-br from-zinc-200 via-zinc-900 to-emerald-800',
        glow: 'shadow-[0_0_48px_rgba(52,211,153,0.22),0_24px_48px_rgba(0,0,0,0.14)]',
        panel:
          'bg-[linear-gradient(160deg,#18181b_0%,#14532d_100%)]',
        chip: 'border-emerald-100/20 bg-white/5 text-emerald-50/90',
        badge:
          'border border-emerald-300/40 bg-emerald-400/15 text-emerald-100'
      }
    case 'ingyenes':
    default:
      return {
        rim: 'bg-gradient-to-br from-cyan-300 via-zinc-900 to-teal-700',
        glow: 'shadow-[0_0_48px_rgba(34,211,238,0.28),0_24px_48px_rgba(0,0,0,0.14)]',
        panel:
          'bg-[linear-gradient(160deg,#18181b_0%,#0c1f1c_65%,#134e4a_100%)]',
        chip: 'border-cyan-100/20 bg-white/5 text-cyan-50/90',
        badge: 'border border-emerald-300/40 bg-emerald-400/15 text-emerald-100'
      }
  }
}

export function SubscriptionOverview({
  derivedStatus,
  accessUntil,
  planKey,
  planName,
  heroChips,
  smsUsage
}: Props) {
  const statusMeta = ACCESS_META[derivedStatus]
  const dateLine = accessDateLine({ status: derivedStatus, accessUntil })
  const needsAttention =
    derivedStatus === 'grace' ||
    derivedStatus === 'expired' ||
    derivedStatus === 'unset'

  const planTitle =
    planName?.trim() ||
    (planKey ? tenantPlanLabel(planKey) : null) ||
    'Nincs csomag'

  const skin = heroSkin({ planKey, attention: needsAttention })

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-14">
      <div className={cn('rounded-2xl p-px', skin.rim, skin.glow)}>
        <section
          className={cn(
            'rounded-[15px] px-6 py-8 text-white sm:px-8 sm:py-10',
            skin.panel
          )}
          aria-labelledby="active-plan-title"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2
              id="active-plan-title"
              className="text-[2.35rem] font-semibold leading-none tracking-tight sm:text-[2.75rem]"
            >
              {planTitle}
            </h2>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium',
                skin.badge
              )}
            >
              <span className="size-1.5 rounded-full bg-current opacity-90" />
              {statusMeta.tenantLabel}
            </span>
          </div>

          {dateLine ? (
            <p className="mt-5 text-[1.05rem] font-medium text-white/95">
              {dateLine}
            </p>
          ) : needsAttention ? (
            <p className="mt-5 text-[1.05rem] font-medium text-white/95">
              {tenantAccessMessage({
                status: derivedStatus,
                accessUntil
              })}
            </p>
          ) : null}

          <p className="mt-2 max-w-xl text-[13.5px] leading-snug text-white/60">
            {tenantPlanBlurb(planKey)}
          </p>

          {heroChips.length > 0 ? (
            <ul className="mt-8 flex flex-wrap gap-2">
              {heroChips.map((chip) => (
                <li
                  key={chip}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[12.5px] font-medium',
                    skin.chip
                  )}
                >
                  {chip}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-9 flex flex-wrap gap-2">
            <a
              href={`tel:${SUPPORT_PHONE_E164}`}
              className={cn(
                buttonVariants({ variant: 'secondary', size: 'sm' }),
                'inline-flex h-9 items-center gap-2 border-0 bg-white text-[13px] font-semibold text-zinc-900 hover:bg-white/90'
              )}
            >
              <Phone className="size-3.5 shrink-0" aria-hidden />
              {needsAttention ? 'Rendezzük' : 'Kapcsolat'}
              <span className="text-zinc-500">·</span>
              {SUPPORT_PHONE_DISPLAY}
            </a>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Előfizetés — Turinova')}`}
              className="inline-flex h-9 items-center rounded-md px-3 text-[13px] font-medium text-white/75 underline-offset-2 hover:text-white hover:underline"
            >
              Írj nekünk
            </a>
          </div>
        </section>
      </div>

      {smsUsage ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-hint text-ink-secondary">
          <p>
            SMS · {smsMonthLabel(smsUsage.year, smsUsage.month)} ·{' '}
            <span className="tabular-nums text-ink">{smsUsage.sentCount} db</span>
          </p>
          <Link
            href="/beallitasok/elofizetes/sms"
            className="font-medium text-ink underline-offset-2 hover:underline"
          >
            SMS napló
          </Link>
        </div>
      ) : null}
    </div>
  )
}
