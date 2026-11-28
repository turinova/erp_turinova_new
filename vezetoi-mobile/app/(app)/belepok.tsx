import { useCallback, useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { ChevronLeft, ChevronRight } from 'lucide-react-native'

import {
  HourBars,
  MetaChips,
  ProgressRing,
  PropRow,
  SoftHero,
  WeatherImpactCard,
  WeatherStrip,
  verdictFromDelta
} from '@/components/belepok-viz'
import { DeviceStatus } from '@/components/device-status'
import { FlagsPending } from '@/components/flags-pending'
import { DetailSkeleton, ExplainCard } from '@/components/pulse'
import { useAuth } from '@/features/auth/auth-context'
import { useFlags } from '@/features/tenant/flags-context'
import {
  belepokShiftMonth,
  getBelepokMonth,
  getBelepokToday,
  getBelepokWeek,
  type BelepokMonth,
  type BelepokPeriod,
  type BelepokToday,
  type BelepokWeek
} from '@/lib/belepok'
import { budapestYearMonth } from '@/lib/date'
import { formatDelta, joinCopy } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useBudapestToday } from '@/lib/use-budapest-today'
import { colors } from '@/theme'
import { Card, Screen, SegmentedControl } from '@/ui'

const PERIODS: { id: BelepokPeriod; label: string }[] = [
  { id: 'today', label: 'Ma' },
  { id: 'week', label: '7 nap' },
  { id: 'month', label: 'Hónap' }
]

const fmt = (n: number) => new Intl.NumberFormat('hu-HU').format(n)
const fmtFo = (n: number) => `${fmt(n)} fő`

function dayName(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1)
}

export default function BelepokTab() {
  const { current } = useAuth()
  const { flags, ready: flagsReady } = useFlags()
  const [initial] = useState(budapestYearMonth)

  const [period, setPeriod] = useState<BelepokPeriod>('today')
  const [year, setYear] = useState(initial.year)
  const [month, setMonth] = useState(initial.month)
  const todayYmd = useBudapestToday((next, prev) => {
    const [py, pm] = prev.split('-').map(Number)
    const [ny, nm] = next.split('-').map(Number)
    if (py === ny && pm === nm) return
    if (year === py && month === pm) {
      setYear(ny)
      setMonth(nm)
    }
  })
  const [today, setToday] = useState<BelepokToday | null>(null)
  const [week, setWeek] = useState<BelepokWeek | null>(null)
  const [monthData, setMonthData] = useState<BelepokMonth | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(false)
  const [showMonthDays, setShowMonthDays] = useState(false)

  const load = useCallback(async () => {
    if (!current || !flags.footcounter) {
      setLoading(false)
      setRefreshing(false)
      return
    }
    setError(false)
    try {
      if (period === 'today') setToday(await getBelepokToday(supabase, current.tenantId))
      else if (period === 'week') setWeek(await getBelepokWeek(supabase, current.tenantId))
      else setMonthData(await getBelepokMonth(supabase, current.tenantId, year, month))
    } catch {
      setError(true)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [current, flags.footcounter, period, year, month, todayYmd])

  useEffect(() => {
    setLoading(true)
    setShowMonthDays(false)
    void load()
  }, [load])

  if (!current) return null
  if (!flagsReady) return <FlagsPending />

  if (!flags.footcounter) {
    return (
      <Screen>
        <Card>
          <Text className="text-[15px] font-semibold text-foreground">Nincs belépőszámláló</Text>
          <Text className="text-[13px] leading-[18px] text-muted-foreground">
            Ehhez a céghez nincs bekapcsolva. Kérj jogosultságot a Turinova adminisztrátortól.
          </Text>
        </Card>
      </Screen>
    )
  }

  const device =
    period === 'today' ? today?.device : period === 'week' ? week?.device : monthData?.device

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true)
        void load()
      }}
    >
      {device ? <DeviceStatus device={device} /> : null}

      <SegmentedControl options={PERIODS} value={period} onChange={setPeriod} />

      {period === 'month' ? (
        <MonthStepper
          label={monthData?.monthLabel ?? `${year}.`}
          canPrev={monthData?.canGoPrevMonth ?? false}
          canNext={monthData?.canGoNextMonth ?? false}
          onShift={(d) => {
            const next = belepokShiftMonth(year, month, d)
            setYear(next.year)
            setMonth(next.month)
          }}
        />
      ) : null}

      {loading ? <DetailSkeleton /> : null}

      {!loading && error ? (
        <Card tone="danger">
          <Text className="text-[14px] font-semibold text-destructive-foreground">
            Nem sikerült betölteni a belépőket.
          </Text>
          <Text className="text-[13px] text-muted-foreground">
            Nézd meg a hálózatot, és húzd le a frissítéshez.
          </Text>
        </Card>
      ) : null}

      {!loading && !error && period === 'today' && today ? <TodayView data={today} /> : null}
      {!loading && !error && period === 'week' && week ? <WeekView data={week} /> : null}
      {!loading && !error && period === 'month' && monthData ? (
        <MonthView
          data={monthData}
          showDays={showMonthDays}
          onToggleDays={() => setShowMonthDays((v) => !v)}
        />
      ) : null}
    </Screen>
  )
}

function TodayView({ data }: { data: BelepokToday }) {
  if (data.closed) {
    return (
      <>
        <SoftHero
          value="Zárva"
          delta={null}
          deltaLabel={null}
          verdict={null}
          meta="Ma nincs nyitvatartás."
        />
        {data.weather ? <WeatherStrip weather={data.weather} /> : null}
        <ExplainCard
          lines={[
            'A belépő a számláló által mért belépés nyitvatartási órákban.',
            'Zárva napokon nem számolunk forgalmat.'
          ]}
        />
      </>
    )
  }

  const until = data.todayIn
  const baseline = data.typicalUntil
  const delta =
    baseline != null
      ? formatDelta(until, baseline, fmtFo)
      : data.mood
        ? { text: data.mood.text, tone: data.mood.tone }
        : null

  const progressPct =
    baseline != null && baseline > 0 ? Math.round((until / baseline) * 100) : null

  const verdict = verdictFromDelta(delta, {
    up: 'Erősebb a tipikusnál',
    down: 'Gyengébb a tipikusnál',
    flat: 'Tipikus szint'
  })

  const openHours = data.hours.filter((h) => h.value != null || h.isNow)

  return (
    <>
      <SoftHero
        value={fmtFo(data.todayIn)}
        delta={delta}
        deltaLabel={baseline != null ? 'tipikus ilyenkor' : null}
        verdict={verdict}
        meta={data.typicalLine}
        trailing={progressPct != null ? <ProgressRing pct={progressPct} /> : null}
      />

      {data.weather ? <WeatherStrip weather={data.weather} /> : null}

      <MetaChips
        items={[
          { label: 'Bent most', value: `≈ ${fmt(data.insideNow)}` },
          {
            label: 'Csúcs',
            value:
              data.peakHour != null
                ? `${data.peakHour}–${data.peakHour + 1}, ${fmt(data.peakCount)} fő`
                : '—'
          }
        ]}
      />

      {openHours.length > 0 ? (
        <View className="overflow-hidden rounded-xl border border-border bg-card px-4 py-3">
          <HourBars hours={openHours} peakHour={data.peakHour} />
        </View>
      ) : null}

      <ExplainCard
        lines={[
          'Belépő = mért belépés a nyitvatartásban.',
          'Bent most = belépők − kilépők (becslés).',
          'A tipikus érték az elmúlt hasonló hétköznapok átlaga ugyaneddig az óráig.',
          'Az időjárás a nyitvatartási órákra vonatkozik.'
        ]}
      />
    </>
  )
}

function WeekView({ data }: { data: BelepokWeek }) {
  const delta = formatDelta(data.total, data.prevTotal > 0 ? data.prevTotal : null, fmtFo)
  const verdict = verdictFromDelta(delta, {
    up: 'Erősebb hét',
    down: 'Gyengébb hét',
    flat: 'Hasonló hét'
  })
  const max = Math.max(...data.days.map((d) => d.value), 1)

  return (
    <>
      <SoftHero
        value={fmtFo(data.total)}
        delta={delta}
        deltaLabel="előző 7 nap"
        verdict={verdict}
        meta={
          joinCopy(
            data.avgOpenDay > 0 ? `Átlag ${fmtFo(data.avgOpenDay)} / nyitvatartási nap` : null,
            data.weatherHint,
            data.best ? `Legerősebb: ${data.best.title.replace(/^Ma, /, '')}` : null,
            data.worst && data.worst.ymd !== data.best?.ymd
              ? `Leggyengébb: ${data.worst.title.replace(/^Ma, /, '')}`
              : null
          ) || null
        }
      />

      <View className="px-1">
        {[...data.days].reverse().map((d, i) => (
          <PropRow
            key={d.ymd}
            first={i === 0}
            name={d.title.replace(/^Ma, /, 'Ma, ')}
            value={d.value}
            display={fmtFo(d.value)}
            max={max}
            strong={data.best?.ymd === d.ymd}
            weatherKind={d.weatherKind}
          />
        ))}
      </View>

      <ExplainCard
        lines={[
          '7 nap = ma + az előző 6 naptári nap.',
          'Az összevetés az azt megelőző 7 nap összesen.',
          'Az ikonok a jelentős esőt / szelet / hideget jelzik.'
        ]}
      />
    </>
  )
}

function MonthView({
  data,
  showDays,
  onToggleDays
}: {
  data: BelepokMonth
  showDays: boolean
  onToggleDays: () => void
}) {
  const isCurrent = !data.canGoNextMonth
  const delta = formatDelta(data.total, data.prevTotal > 0 ? data.prevTotal : null, fmtFo)
  const verdict = verdictFromDelta(delta, {
    up: 'Erősebb hónap',
    down: 'Gyengébb hónap',
    flat: 'Hasonló hónap'
  })
  const ranked = data.weekdays.filter((w) => w.samples > 0).sort((a, b) => b.avg - a.avg)
  const weekdayBars = data.weekdays.filter((w) => w.samples > 0)
  const wdMax = Math.max(...weekdayBars.map((w) => w.avg), 1)
  const dayMax = Math.max(...data.days.map((d) => d.value), 1)

  return (
    <>
      <SoftHero
        value={fmtFo(data.total)}
        delta={delta}
        deltaLabel={isCurrent ? 'teljes előző hónap' : 'előző hónap'}
        verdict={verdict}
        meta={
          data.openDays > 0
            ? joinCopy(`${data.openDays} nap`, `átlag ${fmtFo(data.avgOpenDay)}`)
            : null
        }
      />

      {data.best ? (
        <Text className="px-1 text-[13px] text-muted-foreground">
          {joinCopy(
            `Legjobb nap: ${data.best.title}`,
            fmtFo(data.best.value),
            data.peakHour != null ? `csúcsóra ${data.peakHour}–${data.peakHour + 1}` : null
          )}
        </Text>
      ) : null}

      {weekdayBars.length > 0 ? (
        <View className="rounded-xl border border-border bg-card px-4 py-1">
          {weekdayBars.map((w, i) => (
            <PropRow
              key={w.weekday}
              first={i === 0}
              name={dayName(w.name)}
              value={w.avg}
              display={fmtFo(w.avg)}
              max={wdMax}
              note={`${w.samples} nap alapján`}
              strong={ranked[0]?.weekday === w.weekday}
            />
          ))}
        </View>
      ) : null}

      <WeatherImpactCard impact={data.weatherImpact} monthLabel={data.monthLabel} />

      {data.days.length > 0 ? (
        <Pressable onPress={onToggleDays} accessibilityRole="button" className="px-1 py-1">
          <Text className="text-[13px] font-medium text-muted-foreground">
            {showDays ? 'Napi lista elrejtése' : 'Napi lista mutatása'}
          </Text>
        </Pressable>
      ) : null}

      {showDays ? (
        <View className="px-1">
          {[...data.days]
            .filter((d) => d.value > 0)
            .sort((a, b) => b.value - a.value)
            .map((d, i) => (
              <PropRow
                key={d.ymd}
                first={i === 0}
                name={d.title}
                value={d.value}
                display={fmtFo(d.value)}
                max={dayMax}
                strong={data.best?.ymd === d.ymd}
                weatherKind={d.weatherKind}
              />
            ))}
        </View>
      ) : null}

      <ExplainCard
        lines={[
          'Havi összesen: a hónap elejétől máig (vagy a hónap végéig).',
          'Hétköznap-átlag: csak napokból, ahol volt legalább 1 belépő.',
          'Időjárás-hatás: nyitvatartási napok bucketjei a havi átlaghoz képest.',
          'Előző hónap: teljes naptári hónap összesen.'
        ]}
      />
    </>
  )
}

function MonthStepper({
  label,
  canPrev,
  canNext,
  onShift
}: {
  label: string
  canPrev: boolean
  canNext: boolean
  onShift: (d: -1 | 1) => void
}) {
  return (
    <View className="flex-row items-center justify-between px-1">
      <Pressable
        disabled={!canPrev}
        onPress={() => onShift(-1)}
        className="h-9 w-9 items-center justify-center"
        style={{ opacity: canPrev ? 1 : 0.3 }}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Előző hónap"
      >
        <ChevronLeft size={20} color={colors.ink} />
      </Pressable>
      <Text className="text-[15px] font-semibold text-foreground">{label}</Text>
      <Pressable
        disabled={!canNext}
        onPress={() => onShift(1)}
        className="h-9 w-9 items-center justify-center"
        style={{ opacity: canNext ? 1 : 0.3 }}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Következő hónap"
      >
        <ChevronRight size={20} color={colors.ink} />
      </Pressable>
    </View>
  )
}
