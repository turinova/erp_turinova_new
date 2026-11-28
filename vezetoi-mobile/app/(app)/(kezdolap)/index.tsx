import { useRouter, type Href } from 'expo-router'
import {
  ChevronDown,
  FileText,
  Gauge,
  RotateCw,
  Star,
  TriangleAlert,
  Users,
  Wallet
} from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Alert, Image, Linking, Pressable, Text, View } from 'react-native'

import { SoftHero, verdictFromDelta } from '@/components/belepok-viz'
import { FlagsPending } from '@/components/flags-pending'
import {
  FooterText,
  Group,
  MiniSpark,
  StaleStrip,
  ThinBar
} from '@/components/pulse'
import { useAuth } from '@/features/auth/auth-context'
import { usePeriod } from '@/features/period/period-context'
import { useFlags } from '@/features/tenant/flags-context'
import { getBelepokPeriodGlance, type BelepokPeriodGlance } from '@/lib/belepok'
import { formatClock, formatDelta, formatFt, joinCopy } from '@/lib/format'
import { getBentMost, type BentMost } from '@/lib/kezdolap'
import { PERIOD_OPTIONS, type MobilePulse, type Period } from '@/lib/pulse-types'
import { supabase } from '@/lib/supabase'
import { useCachedResource } from '@/lib/use-cached-resource'
import { useMobileApi } from '@/lib/use-mobile-api'
import { colors } from '@/theme'
import { Card, ListRow, Screen, SegmentedControl, Skeleton } from '@/ui'

const num = (n: number) => new Intl.NumberFormat('hu-HU').format(n)

const STALE_AFTER_MS = 15 * 60_000

const RENDELT_LABEL: Record<Period, string> = {
  ma: 'Ma rendeltek',
  het: 'E héten rendeltek',
  honap: 'E hónapban rendeltek'
}

const PERIOD_WORD: Record<Period, string> = { ma: 'ma', het: 'e héten', honap: 'e hónapban' }

const COMPARE_COUNT_WORD: Record<Period, string> = {
  ma: 'szokásos',
  het: 'múlt héten',
  honap: 'előző hónapban'
}

export default function KezdolapScreen() {
  const { current } = useAuth()
  const { flags, ready: flagsReady } = useFlags()
  const { period, setPeriod } = usePeriod()
  const router = useRouter()
  const tenantId = current?.tenantId ?? null

  const pulse = useMobileApi<MobilePulse>('kezdolap', period, true)
  const belepok = useCachedResource<BelepokPeriodGlance>(
    flags.footcounter && tenantId ? `belepok:${tenantId}:${period}` : null,
    () => getBelepokPeriodGlance(supabase, tenantId ?? '', period)
  )
  const bent = useCachedResource<BentMost | null>(
    flags.jelenlet && tenantId ? `bent:${tenantId}` : null,
    () => getBentMost(supabase, tenantId ?? '')
  )

  if (!current) return null
  if (!flagsReady) return <FlagsPending />

  const lap = pulse.data?.lapszabaszat ?? null
  const google = pulse.data?.google ?? null
  const inbox = pulse.data?.inbox ?? { partnerCount: 0, kioskCount: 0 }
  const refreshing = pulse.refreshing || belepok.refreshing || bent.refreshing
  const refreshAll = () => {
    void pulse.refresh()
    void belepok.refresh()
    void bent.refresh()
  }
  const go = (path: string) => () => router.push(path as Href)

  const rendeltDelta = lap
    ? formatDelta(lap.rendelt.gross, lap.rendelt.compare?.gross ?? null, formatFt)
    : null
  const rendeltVerdict = verdictFromDelta(rendeltDelta, {
    up: 'Erősebb',
    down: 'Gyengébb',
    flat: 'Hasonló'
  })

  const kintlevo = lap?.kintlevo
  const spark = lap?.spark ?? []
  const showFigyelem = Boolean(
    lap && (lap.elmaradas.count > 0 || (kintlevo != null && kintlevo.openDue > 0))
  )
  const showBeerkezett = inbox.partnerCount > 0 || inbox.kioskCount > 0

  return (
    <Screen contentStyle={{ gap: 20 }} refreshing={refreshing} onRefresh={refreshAll}>
      <KezdolapHeader
        updatedAt={pulse.updatedAt ?? belepok.updatedAt}
        busy={refreshing}
        onRefresh={refreshAll}
      />

      <SegmentedControl options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />

      {pulse.error && pulse.data ? <StaleStrip updatedAt={pulse.updatedAt} /> : null}

      {flags.lapszabaszat && pulse.loading ? <KezdolapSkeleton /> : null}

      {pulse.error && !pulse.data ? (
        <Card tone="danger">
          <Text className="text-[14px] font-semibold text-destructive-foreground">
            Nem sikerült betölteni a számokat.
          </Text>
          <Text className="text-[13px] text-muted-foreground">
            Nézd meg a hálózatot, és húzd le a frissítéshez.
          </Text>
        </Card>
      ) : null}

      {lap ? (
        <Pressable
          onPress={go('/rendelt')}
          accessibilityRole="button"
          accessibilityLabel={RENDELT_LABEL[period]}
          style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
        >
          <SoftHero
            value={formatFt(lap.rendelt.gross)}
            delta={rendeltDelta}
            deltaLabel={lap.rendelt.compareLabel}
            verdict={rendeltVerdict}
            meta={
              lap.rendelt.count > 0
                ? joinCopy(
                    `${num(lap.rendelt.count)} rendelés`,
                    lap.rendelt.compare
                      ? `${COMPARE_COUNT_WORD[period]} ${num(Math.round(lap.rendelt.compare.count))}`
                      : null
                  )
                : `Még nincs rendelés ${PERIOD_WORD[period]}`
            }
            trailing={
              spark.length >= 2 ? <MiniSpark values={spark} width={76} height={40} /> : null
            }
          />
        </Pressable>
      ) : null}

      {showFigyelem && lap ? (
        <Group>
          <View className="overflow-hidden rounded-xl border border-border">
            {lap.elmaradas.count > 0 ? (
              <ListRow
                leading={<TriangleAlert size={18} color={colors.warning} />}
                title="Elmaradás"
                meta={
                  lap.elmaradas.notStarted > 0
                    ? joinCopy(
                        `${num(lap.elmaradas.meters)} m`,
                        `${num(lap.elmaradas.notStarted)} el sem indult`
                      )
                    : `${num(lap.elmaradas.meters)} m csúszik`
                }
                value={`${num(lap.elmaradas.count)} rendelés`}
                valueTone="warning"
                surface="warning"
                onPress={go('/elmaradas')}
              />
            ) : null}
            {kintlevo && kintlevo.openDue > 0 ? (
              <ListRow
                leading={<Wallet size={18} color={colors.warning} />}
                title="Kintlévő"
                meta={
                  kintlevo.paidPct != null
                    ? joinCopy(
                        `${num(kintlevo.orderCount)} megrendelés`,
                        `${kintlevo.paidPct}% fizetve`
                      )
                    : `${num(kintlevo.orderCount)} megrendelés`
                }
                value={formatFt(kintlevo.openDue)}
                valueTone="warning"
                surface="warning"
                onPress={go('/rendelt')}
              />
            ) : null}
          </View>
        </Group>
      ) : null}

      {lap || bent.data || (flags.footcounter && belepok.data) ? (
        <Group>
          {lap ? (
            <View className="flex-row gap-2">
              {lap.szabas ? (
                <Pressable
                  onPress={go('/szabas')}
                  accessibilityRole="button"
                  className="min-w-0 flex-1 gap-1.5 rounded-xl border border-border bg-card px-3 py-3"
                  style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
                >
                  <View className="flex-row items-center gap-1.5">
                    <Gauge size={14} color={colors.inkMuted} />
                    <Text className="text-[12px] font-medium text-muted-foreground">Szabás</Text>
                  </View>
                  <Text
                    className="text-[22px] font-bold text-foreground"
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {lap.szabas.pct}%
                  </Text>
                  <ThinBar pct={lap.szabas.pct} />
                  <FooterText tone={lap.szabas.pct >= 100 ? 'warning' : 'muted'}>
                    {`${lap.szabas.pct >= 100 ? '⚠ ' : ''}${num(lap.szabas.usedM)} / ${num(lap.szabas.limitM)} m`}
                  </FooterText>
                </Pressable>
              ) : null}
              <Pressable
                onPress={go('/ajanlatok')}
                accessibilityRole="button"
                className="min-w-0 flex-1 gap-1.5 rounded-xl border border-border bg-card px-3 py-3"
                style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
              >
                <View className="flex-row items-center gap-1.5">
                  <FileText size={14} color={colors.inkMuted} />
                  <Text className="text-[12px] font-medium text-muted-foreground">Ajánlatok</Text>
                </View>
                <Text
                  className="text-[22px] font-bold text-foreground"
                  style={{ fontVariant: ['tabular-nums'] }}
                >
                  {`${num(lap.ajanlatok.total)} db`}
                </Text>
                <FooterText>
                  {lap.ajanlatok.partner.count > 0
                    ? `${num(lap.ajanlatok.partner.count)} partnertől`
                    : 'partnertől nem jött'}
                </FooterText>
              </Pressable>
            </View>
          ) : null}

          <View className="overflow-hidden rounded-xl border border-border">
            {bent.data ? (
              <ListRow
                leading={<Users size={18} color={colors.inkMuted} />}
                title="Bent most"
                value={`${bent.data.bentCount} / ${bent.data.activeCount}`}
                onPress={go('/jelenlet')}
              />
            ) : null}
            {flags.footcounter && belepok.data ? (
              <BelepokRow glance={belepok.data} onPress={go('/belepok')} />
            ) : null}
          </View>
        </Group>
      ) : null}

      {showBeerkezett ? (
        <Group>
          <View className="overflow-hidden rounded-xl border border-border">
            {inbox.partnerCount > 0 ? (
              <ListRow
                title="Partner ajánlatok"
                value={`${num(inbox.partnerCount)} új`}
                valueTone="default"
                onPress={go('/ajanlatok')}
              />
            ) : null}
            {inbox.kioskCount > 0 ? (
              <ListRow
                title="Kiosk ajánlatok"
                value={`${num(inbox.kioskCount)} új`}
                onPress={go('/ajanlatok')}
              />
            ) : null}
          </View>
        </Group>
      ) : null}

      {google ? (
        <Group>
          <Pressable
            onPress={() => {
              const url = google.placeId
                ? `https://search.google.com/local/reviews?placeid=${encodeURIComponent(google.placeId)}`
                : 'https://www.google.com/maps'
              void Linking.openURL(url)
            }}
            accessibilityRole="link"
            className="flex-row items-center gap-3 rounded-xl border border-border bg-card px-4 py-3"
            style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
          >
            <Star size={18} color={colors.ink} fill={colors.ink} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text
                className="text-[15px] font-semibold text-foreground"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {google.rating.toFixed(1).replace('.', ',')}
              </Text>
              <Text className="text-[12px] text-muted-foreground">
                {joinCopy(
                  `${num(google.count)} értékelés`,
                  google.delta30d != null && google.delta30d > 0
                    ? `+${num(google.delta30d)} / 30 nap`
                    : 'Google'
                )}
              </Text>
            </View>
            {google.series.length >= 2 ? (
              <MiniSpark values={google.series} width={64} height={32} />
            ) : null}
          </Pressable>
        </Group>
      ) : null}

      {!flags.lapszabaszat && !flags.footcounter && !flags.jelenlet && !google ? (
        <Card>
          <Text className="text-[14px] font-semibold text-foreground">
            Nincs megjeleníthető modul.
          </Text>
          <Text className="text-[13px] text-muted-foreground">
            Kapcsolj be lapszabászatot, belépőket vagy jelenlétet a Turinova adminban.
          </Text>
        </Card>
      ) : null}
    </Screen>
  )
}

function BelepokRow({
  glance,
  onPress
}: {
  glance: BelepokPeriodGlance
  onPress: () => void
}) {
  if (glance.closed) {
    return (
      <ListRow
        title="Belépők"
        value="Zárva"
        meta="ma nincs nyitva"
        onPress={onPress}
      />
    )
  }
  const delta = formatDelta(glance.value, glance.compare)
  return (
    <ListRow
      title="Belépők"
      value={`${num(glance.value)} fő`}
      meta={
        delta.text !== 'Nincs összevetési adat'
          ? joinCopy(delta.text, glance.compareLabel)
          : glance.compareLabel
      }
      onPress={onPress}
    />
  )
}

function KezdolapHeader({
  updatedAt,
  busy,
  onRefresh
}: {
  updatedAt: number | null
  busy: boolean
  onRefresh: () => void
}) {
  const { current, memberships, selectTenant } = useAuth()
  const multi = memberships.length > 1
  const stale = updatedAt != null && Date.now() - updatedAt > STALE_AFTER_MS
  const logoUrl = current?.logoUrl ?? null
  const [logoFailed, setLogoFailed] = useState(false)

  useEffect(() => {
    setLogoFailed(false)
  }, [logoUrl, current?.tenantId])

  const showLogo = Boolean(logoUrl) && !logoFailed

  const pickTenant = () => {
    Alert.alert('Cég váltása', undefined, [
      ...memberships.map((m) => ({
        text: m.tenantId === current?.tenantId ? `✓ ${m.tenantName}` : m.tenantName,
        onPress: () => {
          if (m.tenantId !== current?.tenantId) void selectTenant(m.tenantId)
        }
      })),
      { text: 'Mégse', style: 'cancel' as const }
    ])
  }

  return (
    <View className="flex-row items-center gap-3 px-1">
      <Pressable
        onPress={multi ? pickTenant : undefined}
        disabled={!multi}
        accessibilityRole={multi ? 'button' : 'header'}
        accessibilityLabel={multi ? `Cég: ${current?.tenantName}. Váltás` : current?.tenantName}
        className="min-w-0 flex-1 flex-row items-center gap-1.5"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        {showLogo && logoUrl ? (
          <Image
            source={{ uri: logoUrl }}
            accessibilityIgnoresInvertColors
            resizeMode="contain"
            onError={() => setLogoFailed(true)}
            style={{ height: 28, width: 160, maxWidth: '100%' }}
          />
        ) : (
          <Text
            className="shrink text-[22px] font-bold text-foreground"
            style={{ letterSpacing: -0.4 }}
            numberOfLines={1}
          >
            {current?.tenantName ?? ''}
          </Text>
        )}
        {multi ? <ChevronDown size={18} color={colors.inkMuted} strokeWidth={2.25} /> : null}
      </Pressable>
      <Pressable
        onPress={onRefresh}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Frissítés"
        className="flex-row items-center gap-1.5"
        hitSlop={8}
      >
        <Text
          className={
            stale
              ? 'text-[13px] font-medium text-warning-foreground'
              : 'text-[13px] text-muted-foreground'
          }
          style={{ fontVariant: ['tabular-nums'] }}
        >
          {updatedAt ? formatClock(updatedAt) : '—'}
        </Text>
        <RotateCw size={14} color={stale ? colors.warning : colors.inkMuted} />
      </Pressable>
    </View>
  )
}

function KezdolapSkeleton() {
  return (
    <View className="gap-3">
      <Skeleton className="h-36 w-full rounded-xl" label="Kezdőlap betöltése" />
      <Skeleton className="h-16 w-full rounded-xl" />
      <View className="flex-row gap-2">
        <Skeleton className="h-28 flex-1 rounded-xl" />
        <Skeleton className="h-28 flex-1 rounded-xl" />
      </View>
    </View>
  )
}
