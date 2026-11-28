import { Text, View } from 'react-native'
import { Avatar } from 'panelui-native/components/avatar'

import {
  formatWorked,
  type JelenletDayRow,
  type JelenletRowKind
} from '@/lib/jelenlet'
import { joinCopy } from '@/lib/format'
import { colors } from '@/theme'
import { Card, ListRow, ListSection, type ListRowSurface, type StatusTone } from '@/ui'

type Props = {
  rows: JelenletDayRow[]
  isToday: boolean
}

type Group = {
  key: string
  kinds: JelenletRowKind[]
}

const DOT: Record<JelenletRowKind, string> = {
  bent: colors.presenceIn,
  elment: colors.presenceLeft,
  nyitott: colors.presenceLeft,
  szabadsag: colors.presenceVacation,
  beteg: colors.presenceSick,
  nincs: colors.presenceNone,
  /** Szabadnap ≠ hiányzó jelölés — halk szürke. */
  szabadnap: colors.borderStrong
}

function groupsFor(isToday: boolean): Group[] {
  return [
    ...(isToday
      ? [
          { key: 'bent', kinds: ['bent'] as JelenletRowKind[] },
          { key: 'elment', kinds: ['elment'] as JelenletRowKind[] }
        ]
      : [{ key: 'dolgozott', kinds: ['elment', 'nyitott'] as JelenletRowKind[] }]),
    { key: 'tavol', kinds: ['szabadsag', 'beteg'] },
    { key: 'nincs', kinds: ['nincs'] },
    { key: 'szabadnap', kinds: ['szabadnap'] }
  ]
}

function rowSurface(kind: JelenletRowKind): ListRowSurface {
  if (kind === 'beteg') return 'danger'
  if (kind === 'szabadsag') return 'success'
  if (kind === 'nincs') return 'warning'
  return 'default'
}

function rowValue(row: JelenletDayRow): { value: string; tone: StatusTone } {
  switch (row.kind) {
    case 'bent':
      // Időtartam a jobb oldalon (kis percek is látszanak); érkezés a metába kerül.
      if (row.workedMinutes != null) {
        if (row.workedMinutes <= 0) return { value: 'most érkezett', tone: 'success' }
        return { value: formatWorked(row.workedMinutes), tone: 'success' }
      }
      return { value: row.arrival ? `${row.arrival} óta` : 'Bent', tone: 'success' }
    case 'elment':
      return { value: `${row.arrival} – ${row.departure}`, tone: 'default' }
    case 'nyitott':
      return { value: `${row.arrival} –`, tone: 'default' }
    case 'szabadsag':
      return { value: 'Szabadság', tone: 'success' }
    case 'beteg':
      return { value: 'Beteg', tone: 'danger' }
    case 'szabadnap':
      return { value: 'Nem dolgozik', tone: 'muted' }
    default:
      return { value: 'Nincs adat', tone: 'warning' }
  }
}

function rowMeta(row: JelenletDayRow): string | null {
  const parts: string[] = []
  if (row.typeLabel) parts.push(row.typeLabel)
  if (row.kind === 'bent' && row.arrival) {
    parts.push(`${row.arrival} óta`)
  } else if (row.kind === 'elment' && row.workedMinutes != null) {
    parts.push(formatWorked(row.workedMinutes))
  } else if (row.kind === 'nyitott') {
    parts.push('távozás nincs rögzítve')
  }
  return parts.length ? joinCopy(...parts) : null
}

function PersonAvatar({ row }: { row: JelenletDayRow }) {
  const dim = row.kind === 'szabadnap' || row.kind === 'nincs'
  return (
    <View style={{ opacity: dim ? 0.55 : 1 }}>
      <Avatar size="sm" fallback={row.initials} />
      <View
        style={{
          position: 'absolute',
          right: -1,
          bottom: -1,
          width: 11,
          height: 11,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: colors.surface,
          backgroundColor: DOT[row.kind]
        }}
      />
    </View>
  )
}

/** Csoportos jelenlétlista — soft surface hordozza a jelentést, nincs szekciócím. */
export function JelenletList({ rows, isToday }: Props) {
  if (rows.length === 0) {
    return (
      <Card>
        <Text className="text-[15px] font-semibold text-foreground">Nincs aktív dolgozó</Text>
        <Text className="text-[13px] leading-[18px] text-muted-foreground">
          Ehhez a céghez még nincs felvett aktív dolgozó a Jelenlét modulban.
        </Text>
      </Card>
    )
  }

  return (
    <View className="gap-5">
      {groupsFor(isToday).map((g) => {
        const items = rows.filter((r) => g.kinds.includes(r.kind))
        if (items.length === 0) return null
        return (
          <ListSection key={g.key}>
            {items.map((row) => {
              const v = rowValue(row)
              return (
                <ListRow
                  key={row.id}
                  leading={<PersonAvatar row={row} />}
                  title={row.name}
                  meta={rowMeta(row)}
                  value={v.value}
                  valueTone={v.tone}
                  surface={rowSurface(row.kind)}
                />
              )
            })}
          </ListSection>
        )
      })}
    </View>
  )
}
