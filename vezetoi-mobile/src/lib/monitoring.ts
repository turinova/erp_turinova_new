import * as Sentry from '@sentry/react-native'
import type { ComponentType } from 'react'

const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN || '').trim()

let initialized = false

/** Ha van DSN (EAS / .env), elindul a Sentry; különben no-op. */
export function initMonitoring(): void {
  if (initialized) return
  initialized = true

  if (dsn) {
    Sentry.init({
      dsn,
      enableAutoSessionTracking: true,
      tracesSampleRate: 0.15,
      sendDefaultPii: false
    })
  }

  // Nem kezelt JS hibák — DSN nélkül is console-ra.
  const g = globalThis as typeof globalThis & {
    ErrorUtils?: {
      getGlobalHandler?: () => ((e: Error, isFatal?: boolean) => void) | undefined
      setGlobalHandler?: (h: (e: Error, isFatal?: boolean) => void) => void
    }
  }
  const eu = g.ErrorUtils
  if (eu?.setGlobalHandler) {
    const prev = eu.getGlobalHandler?.()
    eu.setGlobalHandler((error, isFatal) => {
      captureException(error, { isFatal: Boolean(isFatal) })
      prev?.(error, isFatal)
    })
  }
}

export function captureException(
  error: unknown,
  context?: Record<string, unknown>
): void {
  if (!dsn) {
    console.error('[monitoring]', error, context)
    return
  }
  Sentry.captureException(error, context ? { extra: context } : undefined)
}

export function wrapRoot<P extends Record<string, unknown>>(
  Component: ComponentType<P>
): ComponentType<P> {
  if (!dsn) return Component
  return Sentry.wrap(Component) as ComponentType<P>
}

export const isMonitoringEnabled = Boolean(dsn)
