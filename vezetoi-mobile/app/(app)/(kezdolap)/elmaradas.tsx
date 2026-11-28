import { Linking, View } from 'react-native'

import { SoftHero } from '@/components/belepok-viz'
import { DetailSkeleton, ExplainCard, StaleStrip } from '@/components/pulse'
import { WEB_ORIGIN } from '@/lib/api'
import { shortDateHu } from '@/lib/date'
import { joinCopy } from '@/lib/format'
import type { ElmaradasDetail } from '@/lib/pulse-types'
import { useMobileApi } from '@/lib/use-mobile-api'
import { Button, ListRow, Screen } from '@/ui'

const num = (n: number) => new Intl.NumberFormat('hu-HU').format(n)

export default function ElmaradasScreen() {
  const res = useMobileApi<ElmaradasDetail>('elmaradas', null)
  const d = res.data

  return (
    <Screen stacked refreshing={res.refreshing} onRefresh={() => void res.refresh()}>
      {res.error ? <StaleStrip updatedAt={d ? res.updatedAt : null} /> : null}
      {res.loading ? <DetailSkeleton /> : null}

      {d ? (
        <>
          <SoftHero
            value={d.summary.count > 0 ? `${num(d.summary.count)} rendelés` : 'Nincs'}
            delta={null}
            deltaLabel={null}
            verdict={
              d.summary.count > 0
                ? { label: 'Csúszik', tone: 'warning' }
                : { label: 'Időben', tone: 'success' }
            }
            meta={
              d.summary.count > 0
                ? joinCopy(
                    `${num(d.summary.meters)} m`,
                    `${num(d.summary.notStarted)} el sem indult`
                  )
                : 'Minden rendelés időben van'
            }
          />

          {d.rows.length > 0 ? (
            <View className="overflow-hidden rounded-xl border border-border">
              {d.rows.map((r) => (
                <ListRow
                  key={r.id}
                  title={r.orderNumber}
                  meta={joinCopy(
                    r.customerName,
                    `gyártás ${shortDateHu(r.productionDate)}`,
                    `${num(r.meters)} m`,
                    r.notStarted ? 'el sem indult' : null
                  )}
                  warning={r.notStarted}
                  value={`${num(r.daysLate)} napja`}
                  valueTone="warning"
                  surface="warning"
                />
              ))}
            </View>
          ) : null}

          {d.summary.count > 0 ? (
            <Button
              variant="secondary"
              onPress={() => void Linking.openURL(`${WEB_ORIGIN}${d.webPath}`)}
            >
              Összes megnyitása a weben
            </Button>
          ) : null}

          <ExplainCard
            lines={[
              'Elmaradás = Megrendelve vagy Gyártásban státuszú rendelés, aminek a gyártási dátuma az előző munkanapnál is korábbi (egy munkanap türelmi idő), és még nincs Kész-nek jelölve.',
              '„El sem indult” = még Megrendelve státuszban van, gyártásba sem került.',
              'Az archivált rendelés nem számít — ugyanez a szám, mint a webes kezdőlapon és a Megrendelések „Csúszásban” szűrőjén.'
            ]}
          />
        </>
      ) : null}
    </Screen>
  )
}
