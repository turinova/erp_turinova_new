import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { AppShell } from '@/components/shell/app-shell'
import { countPriceWatchBadge } from '@/lib/price-watch/queries'
import { AR_FIGYELO_PAGE } from '@/lib/ar-figyelo/types'
import { getSessionUser } from '@/lib/auth/session'
import {
  normalizeHostname,
  resolveAuthSurface,
  staffLoginPath
} from '@/lib/auth/surface'
import { pathIsAllowed } from '@/lib/permissions/pages'
import { getTopbarGoogleRating } from '@/lib/reviews/google-rating'
import { createClient } from '@/lib/supabase/server'

export default async function AppLayout({
  children
}: {
  children: React.ReactNode
}) {
  const user = await getSessionUser()
  const headerStore = await headers()
  const surface = resolveAuthSurface(
    normalizeHostname(headerStore.get('host'))
  )

  if (!user) {
    redirect(staffLoginPath(surface))
  }

  if (!user.hasMembership) {
    redirect('/no-access')
  }

  const pathname = headerStore.get('x-pathname') ?? '/home'

  if (!pathIsAllowed(pathname, user.allowedPages)) {
    redirect('/nincs-hozzaferes')
  }

  const supabase = user.tenantId ? await createClient() : null
  const googleRating =
    supabase && user.tenantId
      ? await getTopbarGoogleRating(supabase, user.tenantId).catch(() => null)
      : null

  const arFigyeloBadge =
    supabase &&
    user.tenantId &&
    user.allowedPages.includes(AR_FIGYELO_PAGE)
      ? await countPriceWatchBadge(supabase, user.tenantId).catch(() => 0)
      : 0

  return (
    <AppShell
      user={user}
      googleRating={googleRating}
      navBadges={
        arFigyeloBadge > 0 ? { 'ar-figyelo': arFigyeloBadge } : undefined
      }
    >
      {children}
    </AppShell>
  )
}
