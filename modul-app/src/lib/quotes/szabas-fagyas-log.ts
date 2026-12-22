/**
 * Szabástérkép főszál-mérés. A 200 ms fölötti blokkot a konzolra és
 * a localStorage gyűrűbe írja. Teljes böngészőfagyás után a bejegyzés
 * csak akkor jelenik meg, ha a szál újra fut.
 */

export const FAGYAS_LOG_KEY = 'turinova-fagyas-log'
export const FAGYAS_LOG_MAX = 50
export const FAGYAS_KUSZOB_MS = 200

export type FagyasEsemeny =
  | 'idle'
  | 'gepvaltas'
  | 'terv-betoltes'
  | 'optimalizalas'
  | 'mentes'
  | 'gyartasba'
  | 'mappa'
  | 'nyomtatas'
  | 'frissites'

export type FagyasBejegyzes = {
  at: string
  ms: number
  esemeny: FagyasEsemeny
  fajta: 'longtask' | 'long-animation-frame'
}

export type FagyasValtasJel = {
  valtas_start: number
  terv_betoltve?: number
  elso_rajz_kesz?: number
}

let esemeny: FagyasEsemeny = 'idle'
let figyeloDb = 0
let observers: PerformanceObserver[] = []
let valtas: FagyasValtasJel | null = null

export function fagyasEsemenyAllit(next: FagyasEsemeny): void {
  esemeny = next
}

export function fagyasEsemenyMost(): FagyasEsemeny {
  return esemeny
}

function olvasGyuru(): FagyasBejegyzes[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(FAGYAS_LOG_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as FagyasBejegyzes[]) : []
  } catch {
    return []
  }
}

function irGyuru(rows: FagyasBejegyzes[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(
      FAGYAS_LOG_KEY,
      JSON.stringify(rows.slice(-FAGYAS_LOG_MAX))
    )
  } catch {
    /* quota / private mode */
  }
}

export function fagyasLogOlvas(): FagyasBejegyzes[] {
  return olvasGyuru()
}

export function fagyasRogzit(
  ms: number,
  fajta: FagyasBejegyzes['fajta'],
  most = esemeny
): FagyasBejegyzes | null {
  if (!(ms > FAGYAS_KUSZOB_MS)) return null
  const row: FagyasBejegyzes = {
    at: new Date().toISOString(),
    ms: Math.round(ms),
    esemeny: most,
    fajta
  }
  if (typeof console !== 'undefined') {
    console.warn('[fagyas]', row.ms, row.esemeny, row.fajta)
  }
  irGyuru([...olvasGyuru(), row])
  return row
}

function observeType(
  type: string,
  fajta: FagyasBejegyzes['fajta']
): PerformanceObserver | null {
  if (typeof PerformanceObserver === 'undefined') return null
  try {
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        fagyasRogzit(entry.duration, fajta)
      }
    })
    obs.observe({ type, buffered: false } as PerformanceObserverInit)
    return obs
  } catch {
    return null
  }
}

export function fagyasFigyeloIndit(): () => void {
  figyeloDb += 1
  if (figyeloDb === 1) {
    const longtask = observeType('longtask', 'longtask')
    const loaf = observeType('long-animation-frame', 'long-animation-frame')
    observers = [longtask, loaf].filter(
      (o): o is PerformanceObserver => o != null
    )
    if (typeof window !== 'undefined') {
      ;(
        window as unknown as {
          __turinovaFagyasLog?: () => FagyasBejegyzes[]
        }
      ).__turinovaFagyasLog = fagyasLogOlvas
    }
  }
  return () => {
    figyeloDb = Math.max(0, figyeloDb - 1)
    if (figyeloDb > 0) return
    for (const obs of observers) obs.disconnect()
    observers = []
  }
}

function nowMs(): number {
  if (
    typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
  ) {
    return performance.now()
  }
  return Date.now()
}

export function fagyasValtasStart(): void {
  valtas = { valtas_start: nowMs() }
  fagyasEsemenyAllit('gepvaltas')
}

export function fagyasValtasTervBetoltve(): void {
  if (!valtas || valtas.terv_betoltve != null) return
  valtas.terv_betoltve = nowMs()
}

export function fagyasValtasElsoRajz(): void {
  if (!valtas || valtas.elso_rajz_kesz != null) return
  valtas.elso_rajz_kesz = nowMs()
  const start = valtas.valtas_start
  const loaded = valtas.terv_betoltve ?? start
  const drawn = valtas.elso_rajz_kesz
  if (typeof console !== 'undefined') {
    console.info('[fagyas-valtas]', {
      terv_betoltve: Math.round(loaded - start),
      elso_rajz_kesz: Math.round(drawn - start)
    })
  }
  if (typeof window !== 'undefined') {
    ;(
      window as unknown as { __turinovaLastFagyasValtas?: FagyasValtasJel }
    ).__turinovaLastFagyasValtas = { ...valtas }
  }
  valtas = null
  fagyasEsemenyAllit('idle')
}

export function fagyasResetForTest(): void {
  esemeny = 'idle'
  valtas = null
  figyeloDb = 0
  for (const obs of observers) obs.disconnect()
  observers = []
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(FAGYAS_LOG_KEY)
    } catch {
      /* ignore */
    }
  }
}
