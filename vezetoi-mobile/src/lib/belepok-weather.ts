import type { SupabaseClient } from '@supabase/supabase-js'

/** Lean port a modul-app `footcounter/weather.ts`-ből — nincs shared import. */

export type DayWeather = {
  dayKey: string
  tempMaxC: number | null
  tempMinC: number | null
  precipOpenMm: number | null
  precipDayMm: number | null
  rainSignificant: boolean
  windMaxKmh: number | null
  windSignificant: boolean
}

export type WeatherKind = 'dry' | 'rain' | 'wind' | 'cold'

export type WeatherBucket = {
  key: WeatherKind
  label: string
  hint: string
  days: number
  avgIn: number
  deltaPct: number
}

export type WeatherImpact = {
  buckets: WeatherBucket[]
  headline: string | null
  monthAvgIn: number
  hasAnyWeather: boolean
}

export type TodayWeatherStrip = {
  line: string
  rainSignificant: boolean
  windSignificant: boolean
  kind: WeatherKind
}

const BUCKET_META: Record<WeatherKind, { label: string; hint: string }> = {
  dry: {
    label: 'Száraz / normál',
    hint: 'Nincs jelentős eső vagy szél nyitvatartás alatt'
  },
  rain: {
    label: 'Esős nyitás',
    hint: 'Jelentős csapadék a nyitvatartási órákban'
  },
  wind: {
    label: 'Szeles nyitás',
    hint: 'Jelentős szél a nyitvatartási órákban'
  },
  cold: {
    label: 'Hideg nap',
    hint: 'Napi max ≤ 5 °C vagy min ≤ 0 °C'
  }
}

function formatSignedPct(n: number): string {
  const sign = n > 0 ? '+' : ''
  return `${sign}${new Intl.NumberFormat('hu-HU', {
    maximumFractionDigits: 0
  }).format(n)}%`
}

export function classifyWeather(w: {
  tempMaxC: number | null
  tempMinC: number | null
  rainSignificant: boolean
  windSignificant: boolean
}): WeatherKind {
  if (w.rainSignificant) return 'rain'
  if (w.windSignificant) return 'wind'
  const max = w.tempMaxC
  const min = w.tempMinC
  if (
    (max != null && Number.isFinite(max) && max <= 5) ||
    (min != null && Number.isFinite(min) && min <= 0)
  ) {
    return 'cold'
  }
  return 'dry'
}

export function formatTodayWeatherLine(w: DayWeather | null): string | null {
  if (!w) return null
  const parts: string[] = []
  if (w.tempMinC != null && w.tempMaxC != null) {
    parts.push(`${Math.round(w.tempMinC)}–${Math.round(w.tempMaxC)} °C`)
  } else if (w.tempMaxC != null) {
    parts.push(`max ${Math.round(w.tempMaxC)} °C`)
  }
  const precip = w.precipOpenMm ?? w.precipDayMm
  if (precip != null && precip > 0) {
    parts.push(
      `${precip.toLocaleString('hu-HU', { maximumFractionDigits: 1 })} mm`
    )
  }
  if (w.windMaxKmh != null && w.windMaxKmh > 0) {
    parts.push(`szél ${Math.round(w.windMaxKmh)} km/h`)
  }
  if (parts.length === 0) return null
  return parts.join(', ')
}

export function toTodayWeatherStrip(w: DayWeather | null): TodayWeatherStrip | null {
  if (!w) return null
  const line = formatTodayWeatherLine(w)
  if (!line) return null
  return {
    line,
    rainSignificant: w.rainSignificant,
    windSignificant: w.windSignificant,
    kind: classifyWeather(w)
  }
}

export type WeatherDayInput = {
  value: number
  closed?: boolean
  tempMaxC?: number | null
  tempMinC?: number | null
  precipOpenMm?: number | null
  rainSignificant?: boolean
  windSignificant?: boolean
  windMaxKmh?: number | null
}

export function buildWeatherImpact(days: WeatherDayInput[]): WeatherImpact {
  const open = days.filter((d) => !d.closed && d.value > 0)
  const withWeather = open.filter(
    (d) =>
      d.tempMaxC != null ||
      d.tempMinC != null ||
      d.precipOpenMm != null ||
      d.rainSignificant ||
      d.windSignificant
  )
  const monthAvgIn =
    open.length > 0
      ? Math.round(open.reduce((s, d) => s + d.value, 0) / open.length)
      : 0

  if (withWeather.length === 0 || monthAvgIn <= 0) {
    return { buckets: [], headline: null, monthAvgIn, hasAnyWeather: false }
  }

  const groups: Record<WeatherKind, number[]> = {
    dry: [],
    rain: [],
    wind: [],
    cold: []
  }

  for (const d of withWeather) {
    const kind = classifyWeather({
      tempMaxC: d.tempMaxC ?? null,
      tempMinC: d.tempMinC ?? null,
      rainSignificant: Boolean(d.rainSignificant),
      windSignificant: Boolean(d.windSignificant)
    })
    groups[kind].push(d.value)
  }

  const order: WeatherKind[] = ['dry', 'rain', 'wind', 'cold']
  const buckets: WeatherBucket[] = []
  for (const key of order) {
    const counts = groups[key]
    if (counts.length === 0) continue
    const avgIn = Math.round(counts.reduce((a, b) => a + b, 0) / counts.length)
    const deltaPct = Math.round(((avgIn - monthAvgIn) / monthAvgIn) * 100)
    buckets.push({
      key,
      label: BUCKET_META[key].label,
      hint: BUCKET_META[key].hint,
      days: counts.length,
      avgIn,
      deltaPct
    })
  }

  const impactful = buckets
    .filter((b) => b.key !== 'dry' && b.days >= 2)
    .sort((a, b) => a.deltaPct - b.deltaPct)
  const top = impactful[0]
  let headline: string | null = null
  if (top) {
    headline =
      top.deltaPct === 0
        ? `${top.label} napokon a belépő közel a havi átlaghoz (${top.days} nap).`
        : `${top.label} napokon átlag ${formatSignedPct(top.deltaPct)} a belépő a havi átlaghoz képest (${top.days} nap).`
  }

  return { buckets, headline, monthAvgIn, hasAnyWeather: true }
}

/** Lean select — hiányzó tábla / RLS → üres Map. */
export async function loadWeatherByDay(
  supabase: SupabaseClient,
  dayKeys: string[]
): Promise<Map<string, DayWeather>> {
  const unique = [...new Set(dayKeys.filter(Boolean))]
  const out = new Map<string, DayWeather>()
  if (unique.length === 0) return out

  type WeatherRow = {
    day: string | null
    temp_max_c: number | null
    temp_min_c: number | null
    precipitation_mm: number | null
    precip_open_hours_mm: number | null
    is_significant_rain_open: boolean | null
    wind_speed_10m_max_kmh: number | null
    wind_speed_open_max_kmh: number | null
    is_significant_wind_open: boolean | null
  }

  const { data, error } = await supabase
    .from('footcounter_daily_weather')
    .select(
      [
        'day',
        'temp_max_c',
        'temp_min_c',
        'precipitation_mm',
        'precip_open_hours_mm',
        'is_significant_rain_open',
        'wind_speed_10m_max_kmh',
        'wind_speed_open_max_kmh',
        'is_significant_wind_open'
      ].join(', ')
    )
    .in('day', unique)

  if (error) {
    const missing =
      error.code === 'PGRST205' ||
      /schema cache|does not exist|not find the table/i.test(error.message)
    if (!missing) console.error('loadWeatherByDay', error.message)
    return out
  }

  for (const row of (data ?? []) as unknown as WeatherRow[]) {
    const dayKey = String(row.day ?? '').slice(0, 10)
    if (!dayKey) continue
    const precipOpen =
      row.precip_open_hours_mm != null ? Number(row.precip_open_hours_mm) : null
    const precipDay =
      row.precipitation_mm != null ? Number(row.precipitation_mm) : null
    const windOpen =
      row.wind_speed_open_max_kmh != null
        ? Number(row.wind_speed_open_max_kmh)
        : null
    const windDay =
      row.wind_speed_10m_max_kmh != null
        ? Number(row.wind_speed_10m_max_kmh)
        : null
    out.set(dayKey, {
      dayKey,
      tempMaxC:
        row.temp_max_c != null && Number.isFinite(Number(row.temp_max_c))
          ? Number(row.temp_max_c)
          : null,
      tempMinC:
        row.temp_min_c != null && Number.isFinite(Number(row.temp_min_c))
          ? Number(row.temp_min_c)
          : null,
      precipOpenMm:
        precipOpen != null && Number.isFinite(precipOpen) ? precipOpen : null,
      precipDayMm:
        precipDay != null && Number.isFinite(precipDay) ? precipDay : null,
      rainSignificant: Boolean(row.is_significant_rain_open),
      windMaxKmh:
        windOpen != null && Number.isFinite(windOpen)
          ? windOpen
          : windDay != null && Number.isFinite(windDay)
            ? windDay
            : null,
      windSignificant: Boolean(row.is_significant_wind_open)
    })
  }

  return out
}

export function monthDayKeys(year: number, month: number): string[] {
  const dim = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = `${year}-${String(month).padStart(2, '0')}`
  return Array.from({ length: dim }, (_, i) => {
    const day = i + 1
    return `${prefix}-${String(day).padStart(2, '0')}`
  })
}
