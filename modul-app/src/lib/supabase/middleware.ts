import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

import {
  APP_SESSION_NONCE_COOKIE,
  DEV_SESSION_COOKIE,
  IMPERSONATION_SESSION_COOKIE,
  SESSION_SNAPSHOT_COOKIE,
  isDevBypassEnabled,
  isSupabaseConfigured
} from '@/lib/auth/config'
import { checkAppSession } from '@/lib/auth/app-session'
import {
  appSessionCookieOptions,
  clearAppAuthCookies,
  logSessionKick,
  type SessionKickReason
} from '@/lib/auth/session-cookies'
import {
  cookieValues,
  duplicatedAppCookies,
  expireSharedDomainCookies
} from '@/lib/auth/shared-cookies'
import { snapshotMatchesRequest } from '@/lib/auth/session-snapshot'
import {
  getPlatformPublicOrigin,
  isPartnerContext,
  isPartnerPath,
  isPlatformPath,
  isStaffOnlyPath,
  isTenantAppPath,
  normalizeHostname,
  partnerCleanToInternal,
  partnerInternalToClean,
  platformCleanToInternal,
  platformInternalToClean,
  PARTNER_HOME_PATH,
  PARTNER_INTERNAL_PREFIX,
  PARTNER_LOGIN_PATH,
  PARTNER_REGISTER_PATH,
  PARTNER_FORGOT_PASSWORD_PATH,
  PARTNER_RESET_PASSWORD_PATH,
  resolveAuthSurface,
  staffLoginPath,
  loginPathForKick,
  STAFF_LOGIN_ON_PARTNER_HOST,
  STAFF_LOGIN_PATH,
  type AuthSurface
} from '@/lib/auth/surface'
import { handleStorefrontRequest } from '@/lib/storefront/middleware'
import { STOREFRONT_SITE_HEADER } from '@/lib/storefront/site'

function withSurfaceHeaders(
  request: NextRequest,
  pathname: string,
  surfaceLabel: 'staff' | 'partner' | 'platform',
  init?: { rewriteUrl?: URL }
) {
  const requestHeaders = new Headers(request.headers)
  requestHeaders.delete(STOREFRONT_SITE_HEADER)
  requestHeaders.set('x-pathname', pathname)
  requestHeaders.set('x-modul-surface', surfaceLabel)

  if (init?.rewriteUrl) {
    return NextResponse.rewrite(init.rewriteUrl, {
      request: { headers: requestHeaders }
    })
  }
  return NextResponse.next({
    request: { headers: requestHeaders }
  })
}

function redirectTo(request: NextRequest, pathname: string, reason?: string) {
  const url = request.nextUrl.clone()
  const fromPath = request.nextUrl.pathname
  url.pathname = pathname
  if (reason) url.searchParams.set('reason', reason)
  else url.searchParams.delete('reason')
  // PDA A2HS: session lejárat után vissza /pos/pda-ra
  if (
    (pathname === '/login' || pathname.endsWith('/login')) &&
    fromPath.startsWith('/pos/pda')
  ) {
    url.searchParams.set('next', '/pos/pda')
  }
  return noStore(NextResponse.redirect(url))
}

function redirectExternal(origin: string, pathname: string) {
  const url = new URL(pathname, origin)
  return noStore(NextResponse.redirect(url))
}

/** Safari különben a háttér (RSC) kérés átirányítását is eltárolja → nyers payload jelenik meg. */
function noStore(response: NextResponse) {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

/** Előtöltés: soha ne jelentkeztessünk ki miatta — a valódi kattintás úgyis átmegy a kapun. */
function prefetchMiss() {
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}

function isPublicMarketingPath(pathname: string) {
  return (
    pathname === '/' ||
    pathname === '/hamarosan' ||
    pathname === '/arak' ||
    pathname === '/kapcsolat' ||
    pathname === '/hogyan-mukodik' ||
    pathname === '/lapszabaszat' ||
    pathname === '/egyedi-modulok' ||
    pathname === '/jelenleti-iv' ||
    pathname === '/beleposzamlalo' ||
    pathname === '/a-tortenetunk' ||
    pathname === '/esettanulmany' ||
    pathname.startsWith('/esettanulmany/') ||
    pathname === STAFF_LOGIN_ON_PARTNER_HOST ||
    pathname === '/impresszum' ||
    pathname === '/aszf' ||
    pathname === '/adatkezelesi-tajekoztato' ||
    pathname.startsWith('/r/') ||
    pathname.startsWith('/g/') ||
    pathname.startsWith('/k/')
  )
}

/** Partner home: clean /home on partner host; /partner/home on staff (path-mode). */
function partnerHomePathname(
  surface: ReturnType<typeof resolveAuthSurface>
): string {
  return surface === 'partner'
    ? PARTNER_HOME_PATH
    : `${PARTNER_INTERNAL_PREFIX}${PARTNER_HOME_PATH}`
}

/** Staff session kick: clear nonce cookies + surface-aware tenant login. */
function redirectStaffSessionReplaced(
  request: NextRequest,
  surface: AuthSurface,
  reason: SessionKickReason = 'session_replaced',
  userId?: string | null
) {
  logSessionKick({
    reason,
    userId,
    host: request.headers.get('host'),
    ua: request.headers.get('user-agent')
  })
  const path = loginPathForKick({ surface, kind: 'staff' })
  const response = redirectTo(request, path, reason)
  clearAppAuthCookies(response.cookies)
  expireSharedDomainCookies(response.headers, normalizeHostname(request.headers.get('host')))
  return response
}

/** Dupla nonce esetén a DB-vel egyező érték; host-only cookie-ként visszaírjuk. */
const resolvedNonce = new WeakMap<NextRequest, string>()

export async function updateSession(request: NextRequest) {
  const rawCookies = request.headers.get('cookie')
  const duplicated = duplicatedAppCookies(rawCookies)
  const response = await handleSession(request)
  if (duplicated.length === 0) return response

  const nonce = resolvedNonce.get(request)
  if (nonce && response.status < 300) {
    response.cookies.set(APP_SESSION_NONCE_COOKIE, nonce, appSessionCookieOptions())
  }
  // A nyers Set-Cookie-kat a cookies.set után fűzzük hozzá (az újraírná a fejlécet).
  expireSharedDomainCookies(response.headers, normalizeHostname(request.headers.get('host')), duplicated)
  return response
}

async function handleSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  const isPrefetch = request.headers.has('next-router-prefetch')
  const hostname = normalizeHostname(request.headers.get('host'))

  const storefront = await handleStorefrontRequest(request, hostname)
  if (storefront) return storefront

  const surface = resolveAuthSurface(hostname)

  let rewriteTarget: string | null = null
  let surfaceLabel: 'staff' | 'partner' | 'platform' =
    surface === 'partner'
      ? 'partner'
      : surface === 'platform'
        ? 'platform'
        : 'staff'

  // --- Platform host (admin.): clean URLs + block tenant app ---
  if (surface === 'platform') {
    // API routes (impersonation complete, etc.) must pass through
    if (pathname.startsWith('/api/')) {
      // fall through to auth / public handoff handling below
    } else {
      if (isPlatformPath(pathname) && pathname !== '/platform') {
        const clean = platformInternalToClean(pathname)
        if (clean !== null) return redirectTo(request, clean === '' ? '/' : clean)
      }
      if (pathname === '/platform') {
        return redirectTo(request, '/')
      }
      if (isTenantAppPath(pathname) && pathname !== '/login') {
        return redirectTo(request, '/')
      }
      // `/` is marketing-public on partner only. On admin, rewrite `/` → `/platform`
      // (never skip rewrite for `/` — that caused `/` ⇄ `/platform` redirect loops).
      if (pathname !== '/login') {
        if (isPublicMarketingPath(pathname) && pathname !== '/') {
          return redirectTo(request, '/')
        }
        rewriteTarget = platformCleanToInternal(pathname)
        if (!rewriteTarget && !isPlatformPath(pathname)) {
          return redirectTo(request, '/')
        }
      }
    }
  }

  // --- Partner host: clean URLs + block staff-only ---
  if (surface === 'partner') {
    if (pathname.startsWith('/api/')) {
      // allow API (shared PDF/optimize + impersonation complete)
    } else {
      if (isPartnerPath(pathname)) {
        const clean = partnerInternalToClean(pathname)
        if (clean) return redirectTo(request, clean)
      }
      if (pathname === '/hamarosan') {
        return redirectTo(request, '/')
      }
      // Staff-only paths: allow through; after auth we gate (staff session OK).
      // Marketing pages stay at app routes (no /partner rewrite)
      if (isPublicMarketingPath(pathname)) {
        rewriteTarget = null
      } else {
        rewriteTarget = partnerCleanToInternal(pathname)
      }
    }
  }

  // Staff host: optional redirect /platform → admin origin
  if (surface === 'staff' && isPlatformPath(pathname)) {
    const platformOrigin = getPlatformPublicOrigin()
    if (platformOrigin) {
      const clean = platformInternalToClean(pathname) ?? '/'
      return redirectExternal(platformOrigin, clean === '' ? '/' : clean)
    }
  }

  const partnerCtx =
    surface === 'partner' || isPartnerContext(hostname, pathname)
  if (partnerCtx) surfaceLabel = 'partner'
  else if (surface === 'platform' || isPlatformPath(pathname)) {
    surfaceLabel = 'platform'
  }

  function buildResponse() {
    if (rewriteTarget) {
      const url = request.nextUrl.clone()
      url.pathname = rewriteTarget
      return withSurfaceHeaders(request, pathname, surfaceLabel, {
        rewriteUrl: url
      })
    }
    return withSurfaceHeaders(request, pathname, surfaceLabel)
  }

  let supabaseResponse = buildResponse()

  const isPublicAsset =
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.includes('.')

  const isPublicPartnerApi =
    pathname === '/api/partner/companies' ||
    pathname.startsWith('/api/partner/companies/')

  const isPublicImpersonationHandoff =
    pathname.startsWith('/api/platform/impersonation/complete')

  /** Pi → cloud sync: Bearer / x-footcounter-secret, no user session. */
  const isPublicFootcounterSync = pathname === '/api/footcounter/sync'

  /** Pi → jelenlét terminál: Bearer / x-jelenlet-secret. */
  const isPublicJelenletTerminalScan =
    pathname.startsWith('/api/jelenlet/terminal/')

  const isPublicStorefrontApi = pathname.startsWith('/api/storefront/')

  /** Bolti kiosk: device token / dev bypass a route-ban. */
  const isPublicKioskApi = pathname.startsWith('/api/kiosk/')

  /** Vercel Cron: Bearer CRON_SECRET, a route ellenőrzi. */
  const isPublicCron = pathname.startsWith('/api/cron/')

  /** Vezetői mobil app: Supabase access token Bearer-ben, a route ellenőrzi (lib/mobile/auth). */
  const isPublicMobileApi = pathname.startsWith('/api/m/')

  /** Termékfeed (ChatGPT): titkos token az URL-ben, a route ellenőrzi. */
  const isPublicFeed = pathname.startsWith('/api/feeds/')

  const isPublicAuth =
    (surface !== 'platform' && isPublicMarketingPath(pathname)) ||
    ((surface === 'staff' || surface === 'platform') &&
      pathname === '/login') ||
    (surface === 'staff' && pathname === '/register') ||
    pathname === '/auth/confirm' ||
    pathname.startsWith('/auth/confirm/') ||
    pathname === '/auth/session-bootstrap' ||
    pathname.startsWith('/auth/session-bootstrap/') ||
    (surface === 'partner' &&
      (pathname === PARTNER_LOGIN_PATH ||
        pathname === PARTNER_REGISTER_PATH ||
        pathname === PARTNER_FORGOT_PASSWORD_PATH ||
        pathname === PARTNER_RESET_PASSWORD_PATH)) ||
    (surface === 'staff' &&
      (pathname === '/partner/login' ||
        pathname === '/partner/register' ||
        pathname === '/partner/elfelejtett-jelszo' ||
        pathname === '/partner/uj-jelszo'))

  if (
    isPublicAsset ||
    isPublicPartnerApi ||
    isPublicImpersonationHandoff ||
    isPublicFootcounterSync ||
    isPublicJelenletTerminalScan ||
    isPublicStorefrontApi ||
    isPublicKioskApi ||
    isPublicCron ||
    isPublicMobileApi ||
    isPublicFeed
  ) {
    return supabaseResponse
  }

  let isAuthenticated = false
  let isPartnerUser = false
  let hasStaffMembership = false
  let isPlatformAdmin = false

  if (isSupabaseConfigured()) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(
            cookiesToSet: {
              name: string
              value: string
              options?: Record<string, unknown>
            }[]
          ) {
            cookiesToSet.forEach(({ name, value }) => {
              request.cookies.set(name, value)
            })
            supabaseResponse = buildResponse()
            cookiesToSet.forEach(({ name, value, options }) => {
              supabaseResponse.cookies.set(name, value, options)
            })
          }
        }
      }
    )

    const {
      data: { user }
    } = await supabase.auth.getUser()

    const nonceValues = cookieValues(request.headers.get('cookie'), APP_SESSION_NONCE_COOKIE)
    if (user && nonceValues.length > 1) {
      const { data: row } = await supabase
        .from('app_user_sessions')
        .select('session_nonce')
        .eq('user_id', user.id)
        .maybeSingle()
      const current =
        nonceValues.find((v) => v === row?.session_nonce) ?? nonceValues[nonceValues.length - 1]!
      resolvedNonce.set(request, current)
      request.cookies.set(APP_SESSION_NONCE_COOKIE, current)
      const prevCookies = supabaseResponse.cookies.getAll()
      supabaseResponse = buildResponse()
      for (const cookie of prevCookies) supabaseResponse.cookies.set(cookie)
    }

    const isKeresoApi =
      pathname === '/api/kereso' || pathname.startsWith('/api/kereso/')
    /** Exact barcode → ID (kereső / termékek wedge) — same lean skip as kereső. */
    const isBarcodeLookupApi =
      pathname === '/api/barcode-lookup' ||
      pathname.startsWith('/api/barcode-lookup/')
    /** POS wedge exact scan — lean skip; staff-only API (not partner-shared). */
    const isPosBarcodeLookupApi =
      pathname === '/api/pos/barcode-lookup' ||
      pathname.startsWith('/api/pos/barcode-lookup/')
    /** POS mount bootstrap (shift + tiles) — same lean skip; staff-only. */
    const isPosBootstrapApi =
      pathname === '/api/pos/bootstrap' ||
      pathname.startsWith('/api/pos/bootstrap/')
    /** POS typeahead — lean skip; staff-only (not partner-shared). */
    const isPosSearchApi =
      pathname === '/api/pos/search' || pathname.startsWith('/api/pos/search/')
    /** CSO / PO termék typeahead — lean skip; staff-only. */
    const isCsoProductSearchApi =
      pathname === '/api/cso/product-search' ||
      pathname.startsWith('/api/cso/product-search/')
    /** A4 vonalkód lap termék typeahead — lean skip; staff-only. */
    const isA4SheetProductSearchApi =
      pathname === '/api/vonalkod-lap/product-search' ||
      pathname.startsWith('/api/vonalkod-lap/product-search/')

    const isPartnerSharedApi =
      pathname === '/api/optimize' ||
      pathname.startsWith('/api/optimize/') ||
      isKeresoApi ||
      isBarcodeLookupApi ||
      /^\/api\/ajanlatok\/[^/]+\/pdf$/.test(pathname)

    if (user) {
      // Kereső / catalog barcode / POS barcode+bootstrap+search / CSO product: skip membership waterfall.
      // Az API lean auth + RLS dönt (POS/CSO: staff membership only).
      if (
        isKeresoApi ||
        isBarcodeLookupApi ||
        isPosBarcodeLookupApi ||
        isPosBootstrapApi ||
        isPosSearchApi ||
        isCsoProductSearchApi ||
        isA4SheetProductSearchApi
      ) {
        isAuthenticated = true
      } else if (partnerCtx) {
        const { data: partnerRow } = await supabase
          .from('partner_profiles')
          .select('user_id, status')
          .eq('user_id', user.id)
          .maybeSingle()

        if (partnerRow && partnerRow.status === 'disabled') {
          if (isPrefetch) return prefetchMiss()
          await supabase.auth.signOut({ scope: 'local' })
          return redirectTo(request, PARTNER_LOGIN_PATH, 'disabled')
        }

        if (partnerRow) {
          isAuthenticated = true
          isPartnerUser = true
        } else if (!isPublicAuth) {
          // Céges belépés a partner marketing hoston (MODUL_AUTH_SURFACE=partner)
          const nonce = request.cookies.get(APP_SESSION_NONCE_COOKIE)?.value
          const impersonationId = request.cookies.get(
            IMPERSONATION_SESSION_COOKIE
          )?.value

          // Support impersonation: nincs app-session nonce a handoff előtt/után —
          // ugyanaz a bypass mint a staff ágon (különben → /ceges-belepes).
          let impersonationOk = false
          if (impersonationId) {
            const { data: imp } = await supabase
              .from('platform_impersonation_sessions')
              .select('id, target_user_id, expires_at, ended_at')
              .eq('id', impersonationId)
              .maybeSingle()

            if (
              imp &&
              !imp.ended_at &&
              imp.target_user_id === user.id &&
              new Date(imp.expires_at).getTime() > Date.now()
            ) {
              impersonationOk = true
              isAuthenticated = true
              hasStaffMembership = true
              isPartnerUser = false
            }
          }

          if (!impersonationOk) {
            const snapshotToken = request.cookies.get(SESSION_SNAPSHOT_COOKIE)
              ?.value
            const snap = await snapshotMatchesRequest({
              token: snapshotToken,
              userId: user.id,
              nonce
            })

            if (snap?.hasMembership) {
              const check = await checkAppSession(supabase, user.id, nonce)
              if (check.ok) {
                isAuthenticated = true
                hasStaffMembership = true
                isPlatformAdmin = snap.isPlatformAdmin
                isPartnerUser = false
              } else {
                if (isPrefetch) return prefetchMiss()
                await supabase.auth.signOut({ scope: 'local' })
                return redirectStaffSessionReplaced(
                  request,
                  surface,
                  check.reason,
                  user.id
                )
              }
            } else if (snap?.isPlatformAdmin && isPlatformPath(pathname)) {
              const check = await checkAppSession(supabase, user.id, nonce)
              if (check.ok) {
                isAuthenticated = true
                isPlatformAdmin = true
                isPartnerUser = false
              } else {
                if (isPrefetch) return prefetchMiss()
                await supabase.auth.signOut({ scope: 'local' })
                return redirectStaffSessionReplaced(
                  request,
                  surface,
                  check.reason,
                  user.id
                )
              }
            } else {
              const [{ data: memberships }, check] = await Promise.all([
                supabase
                  .from('tenant_memberships')
                  .select('id')
                  .eq('user_id', user.id)
                  .eq('status', 'active')
                  .limit(1),
                checkAppSession(supabase, user.id, nonce)
              ])
              hasStaffMembership = (memberships?.length ?? 0) > 0
              if (hasStaffMembership && check.ok) {
                isAuthenticated = true
                isPartnerUser = false
              } else if (
                isPlatformPath(pathname) &&
                check.ok &&
                !hasStaffMembership
              ) {
                const { data: platformRow } = await supabase
                  .from('platform_admins')
                  .select('user_id')
                  .eq('user_id', user.id)
                  .eq('active', true)
                  .maybeSingle()
                if (platformRow) {
                  isAuthenticated = true
                  isPlatformAdmin = true
                  isPartnerUser = false
                } else {
                  if (isPrefetch) return prefetchMiss()
                  await supabase.auth.signOut({ scope: 'local' })
                  return redirectTo(request, staffLoginPath(surface))
                }
              } else {
                if (isPrefetch) return prefetchMiss()
                await supabase.auth.signOut({ scope: 'local' })
                return redirectTo(request, staffLoginPath(surface))
              }
            }
          }
        }
      } else {
        const nonce = request.cookies.get(APP_SESSION_NONCE_COOKIE)?.value
        const snapshotToken = request.cookies.get(SESSION_SNAPSHOT_COOKIE)
          ?.value
        const snap = await snapshotMatchesRequest({
          token: snapshotToken,
          userId: user.id,
          nonce
        })

        // Snapshot + nonce↔DB: remove/disable azonnal érvényesüljön (ne 15 perc stale)
        if (snap) {
          const check = await checkAppSession(supabase, user.id, nonce)
          if (check.ok) {
            isAuthenticated = true
            hasStaffMembership = snap.hasMembership
            isPlatformAdmin = snap.isPlatformAdmin
            isPartnerUser = false
          } else {
            if (isPrefetch) return prefetchMiss()
            await supabase.auth.signOut({ scope: 'local' })
            return redirectStaffSessionReplaced(
              request,
              surface,
              check.reason,
              user.id
            )
          }
        } else {
          const [{ data: partnerRow }, { data: memberships }] =
            await Promise.all([
              supabase
                .from('partner_profiles')
                .select('user_id, status')
                .eq('user_id', user.id)
                .maybeSingle(),
              supabase
                .from('tenant_memberships')
                .select('id')
                .eq('user_id', user.id)
                .eq('status', 'active')
                .limit(1)
            ])

          if (partnerRow && partnerRow.status !== 'disabled') {
            isPartnerUser = true
          }
          hasStaffMembership = (memberships?.length ?? 0) > 0

          if (isPlatformPath(pathname) && !hasStaffMembership) {
            const { data: platformRow } = await supabase
              .from('platform_admins')
              .select('user_id')
              .eq('user_id', user.id)
              .eq('active', true)
              .maybeSingle()
            isPlatformAdmin = Boolean(platformRow)
          }

          const impersonationId = request.cookies.get(
            IMPERSONATION_SESSION_COOKIE
          )?.value

          let impersonationOk = false
          if (impersonationId) {
            const { data: imp } = await supabase
              .from('platform_impersonation_sessions')
              .select('id, target_user_id, expires_at, ended_at')
              .eq('id', impersonationId)
              .maybeSingle()

            if (
              imp &&
              !imp.ended_at &&
              imp.target_user_id === user.id &&
              new Date(imp.expires_at).getTime() > Date.now()
            ) {
              impersonationOk = true
              isAuthenticated = true
            }
          }

          if (!impersonationOk) {
            const check = await checkAppSession(supabase, user.id, nonce)

            if (check.ok) {
              isAuthenticated = true
            } else if (isPartnerUser && !hasStaffMembership) {
              isAuthenticated = true
            } else if (isPartnerSharedApi && isPartnerUser) {
              isAuthenticated = true
            } else if (isPartnerSharedApi) {
              if (isPrefetch) return prefetchMiss()
              await supabase.auth.signOut({ scope: 'local' })
              return redirectStaffSessionReplaced(
                request,
                surface,
                check.reason,
                user.id
              )
            } else {
              if (isPrefetch) return prefetchMiss()
              await supabase.auth.signOut({ scope: 'local' })
              return redirectStaffSessionReplaced(
                request,
                surface,
                check.reason,
                user.id
              )
            }
          }
        }
      }
    }
  } else if (isDevBypassEnabled()) {
    isAuthenticated = Boolean(
      request.cookies.get(DEV_SESSION_COOKIE)?.value
    )
    if (isAuthenticated) {
      hasStaffMembership = true
    }
  }

  if (!isAuthenticated && !isPublicAuth) {
    const loginPath =
      partnerCtx && !isStaffOnlyPath(pathname)
        ? loginPathForKick({ surface, kind: 'partner' })
        : partnerCtx && isStaffOnlyPath(pathname)
          ? staffLoginPath(surface)
          : surface === 'platform'
            ? loginPathForKick({ surface, kind: 'platform' })
            : staffLoginPath(surface)
    return redirectTo(request, loginPath)
  }

  const canAccessStaffOnly =
    hasStaffMembership || (isPlatformAdmin && isPlatformPath(pathname))

  // Staff / platform-admin session on partner marketing host → no /partner rewrite
  if (
    surface === 'partner' &&
    isAuthenticated &&
    canAccessStaffOnly &&
    !isPartnerUser
  ) {
    rewriteTarget = null
    surfaceLabel = hasStaffMembership ? 'staff' : 'platform'
    const prevCookies = supabaseResponse.cookies.getAll()
    supabaseResponse = buildResponse()
    for (const cookie of prevCookies) {
      supabaseResponse.cookies.set(cookie)
    }
  } else if (
    surface === 'partner' &&
    isStaffOnlyPath(pathname) &&
    !(isAuthenticated && canAccessStaffOnly)
  ) {
    return redirectTo(
      request,
      isAuthenticated && isPartnerUser ? PARTNER_HOME_PATH : staffLoginPath(surface)
    )
  }

  const partnerHome = partnerHomePathname(surface)

  // Bejelentkezett partner a marketing főoldalon → app home
  if (
    isAuthenticated &&
    isPartnerUser &&
    surface === 'partner' &&
    (pathname === '/' || pathname === '')
  ) {
    return redirectTo(request, partnerHome)
  }

  // Partner-only: ne ragadjon staff /home ↔ /no-access loopba (path-mód)
  if (
    isAuthenticated &&
    isPartnerUser &&
    !hasStaffMembership &&
    surface === 'staff' &&
    (pathname === '/home' ||
      pathname === '/no-access' ||
      pathname === '/nincs-hozzaferes')
  ) {
    return redirectTo(request, partnerHome)
  }

  if (
    isAuthenticated &&
    (pathname === PARTNER_LOGIN_PATH ||
      pathname === PARTNER_REGISTER_PATH ||
      pathname === PARTNER_FORGOT_PASSWORD_PATH ||
      pathname === '/partner/login' ||
      pathname === '/partner/register' ||
      pathname === '/partner/elfelejtett-jelszo' ||
      pathname === STAFF_LOGIN_PATH ||
      pathname === STAFF_LOGIN_ON_PARTNER_HOST ||
      pathname === '/register')
  ) {
    if (hasStaffMembership && !isPartnerUser) {
      return redirectTo(request, '/home')
    }
    if (isPartnerUser && !hasStaffMembership) {
      return redirectTo(request, partnerHome)
    }
    if (surface === 'partner' || partnerCtx) {
      return redirectTo(request, partnerHome)
    }
    if (surface === 'platform') {
      return redirectTo(request, '/')
    }
    if (surface === 'staff') {
      return redirectTo(request, '/home')
    }
  }

  return supabaseResponse
}
