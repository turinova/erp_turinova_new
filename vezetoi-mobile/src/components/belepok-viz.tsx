import * as Haptics from 'expo-haptics'
import { useMemo, useState, type ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import Svg, { Circle, G } from 'react-native-svg'
import { CloudRain, Snowflake, Sun, Wind } from 'lucide-react-native'

import type { TodayWeatherStrip, WeatherBucket, WeatherImpact, WeatherKind } from '@/lib/belepok-weather'
import type { Delta } from '@/lib/format'
import { joinCopy } from '@/lib/format'
import { colors } from '@/theme'
import { Badge, type Tone } from '@/ui/badge'

const NUM = { fontVariant: ['tabular-nums' as const] }

const WEATHER_ICON = {
  dry: Sun,
  rain: CloudRain,
  wind: Wind,
  cold: Snowflake
} as const

function weatherBarColor(kind: WeatherKind | null | undefined, strong?: boolean): string {
  if (kind === 'rain') return colors.weatherRain
  if (kind === 'wind') return colors.weatherWind
  if (strong) return colors.belepok
  return colors.belepokSoft
}

/** Soft charcoal hero — szám + delta + verdict (+ opcionális ring). */
export function SoftHero({
  value,
  delta,
  deltaLabel,
  verdict,
  meta,
  trailing
}: {
  value: string
  delta: Delta | null
  deltaLabel: string | null
  verdict: { label: string; tone: Tone } | null
  meta?: string | null
  trailing?: ReactNode
}) {
  return (
    <View
      className="flex-row items-center gap-4 rounded-xl border border-border px-4 py-4"
      style={{ backgroundColor: colors.app }}
    >
      <View className="min-w-0 flex-1 gap-1.5">
        {verdict ? <Badge label={verdict.label} tone={verdict.tone} /> : null}
        <Text
          className="text-[40px] font-bold text-foreground"
          style={{ ...NUM, letterSpacing: -1 }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.55}
        >
          {value}
        </Text>
        {delta ? (
          <View className="gap-0.5">
            <Text
              className={
                delta.tone === 'success'
                  ? 'text-[13px] font-medium text-success-foreground'
                  : delta.tone === 'warning'
                    ? 'text-[13px] font-medium text-warning-foreground'
                    : 'text-[13px] font-medium text-muted-foreground'
              }
              style={NUM}
              numberOfLines={1}
            >
              {delta.text}
            </Text>
            {deltaLabel && delta.text !== 'Nincs összevetési adat' ? (
              <Text className="text-[12px] text-muted-foreground" numberOfLines={1}>
                {deltaLabel}
              </Text>
            ) : null}
          </View>
        ) : null}
        {meta ? (
          <Text className="text-[12px] text-muted-foreground" numberOfLines={2}>
            {meta}
          </Text>
        ) : null}
      </View>
      {trailing ? <View className="shrink-0">{trailing}</View> : null}
    </View>
  )
}

/** Progress ring: tipikus % — charcoal / warning ha 100%+. */
export function ProgressRing({
  pct,
  size = 72,
  stroke = 7
}: {
  pct: number
  size?: number
  stroke?: number
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(pct, 100))
  const offset = c * (1 - clamped / 100)
  const over = pct >= 100
  const color = over ? colors.warning : colors.ink

  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`${Math.round(pct)}%`}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.border}
          strokeWidth={stroke}
          fill="none"
        />
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </G>
      </Svg>
      <View className="absolute inset-0 items-center justify-center">
        <Text className="text-[15px] font-bold text-foreground" style={NUM}>
          {Math.round(pct)}%
        </Text>
      </View>
    </View>
  )
}

/** Időjárás strip Lucide szimbólumokkal + badge. */
export function WeatherStrip({ weather }: { weather: TodayWeatherStrip }) {
  const Icon = WEATHER_ICON[weather.kind]
  return (
    <View className="gap-2 rounded-xl border border-border bg-card px-4 py-3">
      <View className="flex-row items-center gap-2">
        <Icon size={16} color={colors.inkMuted} />
        <Text className="flex-1 text-[13px] text-foreground" numberOfLines={2}>
          Ma: {weather.line}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {weather.rainSignificant ? (
          <View className="flex-row items-center gap-1 rounded-md border border-warning/20 bg-warning-soft px-2 py-0.5">
            <CloudRain size={12} color={colors.warning} />
            <Text className="text-[11px] font-semibold text-warning-foreground">Esős nyitás</Text>
          </View>
        ) : null}
        {weather.windSignificant ? (
          <View className="flex-row items-center gap-1 rounded-md border border-warning/20 bg-warning-soft px-2 py-0.5">
            <Wind size={12} color={colors.warning} />
            <Text className="text-[11px] font-semibold text-warning-foreground">Szeles</Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}

const BAR_TRACK_H = 96

function barPx(value: number, max: number, trackH: number, empty = 3): number {
  if (value <= 0) return empty
  return Math.max(6, Math.round((value / max) * trackH))
}

function selectBar(id: string) {
  void Haptics.selectionAsync()
}

/** Órai barchart — fix track px + tap readout. */
export function HourBars({
  hours,
  peakHour
}: {
  hours: { hour: number; value: number | null; isNow: boolean }[]
  peakHour: number | null
}) {
  const defaultId = useMemo(() => {
    const now = hours.find((h) => h.isNow && h.value != null)
    if (now) return String(now.hour)
    if (peakHour != null && hours.some((h) => h.hour === peakHour && h.value != null)) {
      return String(peakHour)
    }
    for (let i = hours.length - 1; i >= 0; i--) {
      if (hours[i]!.value != null) return String(hours[i]!.hour)
    }
    return hours[0] != null ? String(hours[0].hour) : '0'
  }, [hours, peakHour])

  const [selectedId, setSelectedId] = useState(defaultId)
  const past = hours.filter((h) => h.value != null)
  if (past.length === 0) return null

  const max = Math.max(...past.map((h) => h.value ?? 0), 1)
  const selected =
    hours.find((h) => String(h.hour) === selectedId) ??
    hours.find((h) => String(h.hour) === defaultId)

  const readout = selected
    ? selected.value == null
      ? `${selected.hour}:00–${selected.hour + 1}:00, még nincs adat`
      : joinCopy(
          `${selected.hour}:00–${selected.hour + 1}:00`,
          `${new Intl.NumberFormat('hu-HU').format(selected.value)} fő`,
          selected.isNow ? 'most' : null,
          peakHour === selected.hour ? 'csúcs' : null
        )
    : null

  return (
    <View className="gap-2 overflow-hidden">
      {readout ? (
        <Text className="text-[13px] font-medium text-foreground" style={NUM} numberOfLines={2}>
          {readout}
        </Text>
      ) : null}

      <View className="flex-row items-end gap-[3px]" style={{ height: BAR_TRACK_H }}>
        {hours.map((h) => {
          const id = String(h.hour)
          const v = h.value
          const future = v == null
          const selectedBar = id === selectedId
          const isPeak = peakHour != null && h.hour === peakHour && (v ?? 0) > 0
          const hPx = future ? 6 : barPx(v ?? 0, max, BAR_TRACK_H)
          const bg = future
            ? colors.border
            : selectedBar || isPeak
              ? colors.ink
              : colors.inkSecondary

          return (
            <Pressable
              key={h.hour}
              disabled={future}
              onPress={() => {
                selectBar(id)
                setSelectedId(id)
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedBar }}
              accessibilityLabel={
                future ? `${h.hour} óra: még nincs` : `${h.hour} óra: ${v} fő`
              }
              className="min-w-0 flex-1"
              style={{ height: BAR_TRACK_H, justifyContent: 'flex-end' }}
              hitSlop={4}
            >
              <View
                className="w-full overflow-hidden rounded-t-sm"
                style={{
                  height: hPx,
                  backgroundColor: bg,
                  opacity: future ? 0.4 : selectedBar ? 1 : 0.85
                }}
              />
            </Pressable>
          )
        })}
      </View>

      <View className="flex-row gap-[3px]">
        {hours.map((h) => (
          <View key={`l-${h.hour}`} className="min-w-0 flex-1 items-center">
            <Text
              className={
                String(h.hour) === selectedId
                  ? 'text-[10px] font-semibold text-foreground'
                  : 'text-[10px] text-muted-foreground'
              }
              style={NUM}
            >
              {h.hour}
            </Text>
          </View>
        ))}
      </View>
    </View>
  )
}

export function MetaChips({
  items
}: {
  items: { label: string; value: string }[]
}) {
  return (
    <View className="flex-row gap-2">
      {items.map((it) => (
        <View
          key={it.label}
          className="min-w-0 flex-1 rounded-lg border border-border bg-card px-3 py-2.5"
        >
          <Text className="text-[11px] font-medium text-muted-foreground" numberOfLines={1}>
            {it.label}
          </Text>
          <Text className="text-[16px] font-semibold text-foreground" style={NUM} numberOfLines={1}>
            {it.value}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** Sor proportional bar-ral + opcionális weather ikon. */
export function PropRow({
  name,
  value,
  display,
  max,
  note,
  strong,
  first,
  weatherKind
}: {
  name: string
  value: number
  display: string
  max: number
  note?: string
  strong?: boolean
  first?: boolean
  weatherKind?: WeatherKind | null
}) {
  const pct = max > 0 ? Math.max(value > 0 ? 6 : 0, Math.round((value / max) * 100)) : 0
  const Icon =
    weatherKind && weatherKind !== 'dry' ? WEATHER_ICON[weatherKind] : null
  return (
    <View
      className="gap-1.5 py-2.5"
      style={first ? undefined : { borderTopWidth: 1, borderTopColor: colors.border }}
    >
      <View className="flex-row items-baseline justify-between gap-3">
        <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
          {Icon ? <Icon size={14} color={colors.inkMuted} /> : null}
          <View className="min-w-0 flex-1">
            <Text
              className={
                strong ? 'text-[15px] font-semibold text-foreground' : 'text-[15px] text-foreground'
              }
              numberOfLines={1}
            >
              {name}
            </Text>
            {note ? (
              <Text className="text-[12px] text-muted-foreground" numberOfLines={1}>
                {note}
              </Text>
            ) : null}
          </View>
        </View>
        <Text
          className={
            strong
              ? 'text-[15px] font-semibold text-foreground'
              : 'text-[14px] font-medium text-foreground'
          }
          style={NUM}
        >
          {display}
        </Text>
      </View>
      <View
        className="h-1.5 overflow-hidden rounded-full"
        style={{ backgroundColor: colors.belepokTrack }}
      >
        <View
          style={{
            width: `${pct}%`,
            height: '100%',
            borderRadius: 999,
            backgroundColor: weatherBarColor(weatherKind, strong)
          }}
        />
      </View>
    </View>
  )
}

/** Hónap: időjárás-hatás diverging bar + szimbólum. */
export function WeatherImpactCard({
  impact,
  monthLabel
}: {
  impact: WeatherImpact
  monthLabel: string
}) {
  if (!impact.hasAnyWeather || impact.buckets.length === 0) return null

  return (
    <View className="gap-3 rounded-xl border border-border bg-card px-4 py-3">
      <View className="gap-0.5">
        <Text className="text-[14px] font-semibold text-foreground">
          Látogatottság időjárás szerint
        </Text>
        <Text className="text-[12px] text-muted-foreground">
          {monthLabel}, eltérés a havi átlagtól ({impact.monthAvgIn} fő / nap)
        </Text>
        {impact.headline ? (
          <Text className="mt-1.5 text-[13px] font-medium leading-[18px] text-foreground">
            {impact.headline}
          </Text>
        ) : null}
      </View>

      <View className="gap-2">
        {impact.buckets.map((b) => (
          <WeatherBucketRow key={b.key} bucket={b} />
        ))}
      </View>
    </View>
  )
}

function WeatherBucketRow({ bucket: b }: { bucket: WeatherBucket }) {
  const Icon = WEATHER_ICON[b.key]
  const negative = b.deltaPct < 0
  const width = Math.min(Math.abs(b.deltaPct) * 3.2, 50)
  const barColor = negative
    ? b.key === 'rain'
      ? colors.weatherRain
      : b.key === 'wind'
        ? colors.weatherWind
        : colors.chartCompare
    : colors.ink
  const signed =
    b.deltaPct === 0
      ? '0%'
      : `${b.deltaPct > 0 ? '+' : ''}${new Intl.NumberFormat('hu-HU').format(b.deltaPct)}%`

  return (
    <View className="gap-1.5 rounded-lg border border-border px-3 py-2.5">
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
          <Icon size={14} color={colors.inkMuted} />
          <Text className="text-[13px] font-semibold text-foreground" numberOfLines={1}>
            {b.label}
          </Text>
          <View className="rounded border border-border px-1.5 py-0.5">
            <Text className="text-[10px] text-muted-foreground">{b.days} nap</Text>
          </View>
        </View>
        <Text className="text-[13px] text-muted-foreground" style={NUM}>
          <Text className="font-semibold text-foreground">{b.avgIn}</Text>
          {' / nap'}
        </Text>
      </View>

      <View className="flex-row items-center gap-2">
        <View
          className="relative h-2.5 min-w-0 flex-1 overflow-hidden rounded-sm"
          style={{ backgroundColor: colors.belepokTrack }}
        >
          <View
            className="absolute inset-y-0"
            style={{ left: '50%', width: 1, backgroundColor: colors.borderStrong }}
          />
          <View
            className="absolute top-0 h-full rounded-sm"
            style={{
              ...(negative ? { right: '50%' } : { left: '50%' }),
              width: `${width}%`,
              backgroundColor: barColor
            }}
          />
        </View>
        <Text
          className={
            negative
              ? 'w-12 text-right text-[12px] font-semibold text-muted-foreground'
              : 'w-12 text-right text-[12px] font-semibold text-foreground'
          }
          style={NUM}
        >
          {signed}
        </Text>
      </View>
      <Text className="text-[11px] text-muted-foreground">{b.hint}</Text>
    </View>
  )
}

export function verdictFromDelta(
  delta: Delta | null,
  labels: { up: string; down: string; flat: string }
): { label: string; tone: Tone } | null {
  if (!delta || delta.text === 'Nincs összevetési adat') return null
  if (delta.tone === 'success') return { label: labels.up, tone: 'success' }
  if (delta.tone === 'warning') return { label: labels.down, tone: 'warning' }
  return { label: labels.flat, tone: 'default' }
}
