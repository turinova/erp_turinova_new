import { Text, View } from 'react-native'

import type { BelepokDevice } from '@/lib/belepok'
import { colors } from '@/theme'

function ago(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000))
  if (min < 1) return 'most'
  if (min < 60) return `${min} perce`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} órája`
  return `${Math.round(h / 24)} napja`
}

/**
 * Belépőszámláló állapot — halk sor.
 * Nincs „nem aktív / nem küldött” warning: a kamera csak nyitvatartásban mér,
 * zárás után a last_seen elöregedése normális.
 */
export function DeviceStatus({ device }: { device: BelepokDevice }) {
  if (device.status === 'none') {
    return (
      <Text className="px-1 text-[12px] text-muted-foreground">
        Nincs bekötött belépőszámláló.
      </Text>
    )
  }

  const live = device.status === 'live'
  return (
    <View className="flex-row items-center gap-1.5 px-1">
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: live ? colors.presenceIn : colors.borderStrong
        }}
      />
      <Text
        className={
          live
            ? 'text-[12px] font-medium text-foreground'
            : 'text-[12px] text-muted-foreground'
        }
      >
        {live ? 'Élő' : 'Számláló'}
      </Text>
      {device.lastSeenAt ? (
        <Text className="text-[12px] text-muted-foreground">
          {ago(device.lastSeenAt)} frissült
        </Text>
      ) : null}
    </View>
  )
}
