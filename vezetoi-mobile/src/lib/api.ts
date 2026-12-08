import { supabase } from '@/lib/supabase'
import { withTimeout } from '@/lib/with-timeout'

/** Staff webes host — a mobil API és a „Megnyitás a weben” linkek innen mennek. */
export const WEB_ORIGIN = (process.env.EXPO_PUBLIC_API_URL || 'https://app.optinova.hu').replace(/\/$/, '')

const TIMEOUT_MS = 15_000
const AUTH_TIMEOUT_MS = 12_000

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

async function call(path: string, query: string, token: string): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    return await fetch(`${WEB_ORIGIN}/api/m/v1/${path}?${query}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
}

/** GET a modul-app mobil API-ról a bejelentkezett user tokenjével; 401-nél egyszer frissít. */
export async function apiGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const query = new URLSearchParams(params).toString()
  const { data } = await withTimeout(
    supabase.auth.getSession(),
    AUTH_TIMEOUT_MS,
    'api getSession timeout'
  )
  let token = data.session?.access_token
  if (!token) throw new ApiError(401, 'Nincs bejelentkezve.')

  let res = await call(path, query, token)
  if (res.status === 401) {
    const refreshed = await withTimeout(
      supabase.auth.refreshSession(),
      AUTH_TIMEOUT_MS,
      'api refreshSession timeout'
    )
    token = refreshed.data.session?.access_token
    if (!token) throw new ApiError(401, 'Lejárt a munkamenet.')
    res = await call(path, query, token)
  }
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) {
    console.warn(`[api] ${path}: ${res.status} (${WEB_ORIGIN})`)
    throw new ApiError(res.status, 'A szerver most nem érhető el. Próbáld újra később.')
  }
  return (await res.json()) as T
}
