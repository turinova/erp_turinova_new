import type { MaterialKind, PriceUnit } from '@/lib/ar-figyelo/types'

export function kindLabel(k: MaterialKind | null | undefined): string {
  if (k === 'sheet') return 'táblás'
  if (k === 'linear') return 'szálas'
  if (k === 'accessory') return 'termék'
  return 'anyag'
}

export function fmtDate(ymd: string | null | undefined): string {
  if (!ymd) return '—'
  return new Date(`${ymd.slice(0, 10)}T12:00:00`).toLocaleDateString('hu-HU')
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('hu-HU', {
    timeZone: 'Europe/Budapest',
    dateStyle: 'short',
    timeStyle: 'short'
  })
}

export function unitLabel(unit: PriceUnit): string {
  if (unit === 'ft_m2') return 'Ft/m²'
  if (unit === 'ft_m') return 'Ft/m'
  if (unit === 'ft_db') return 'Ft/db'
  return 'Ft'
}

export function fmtPrice(n: number | null | undefined, unit: PriceUnit): string {
  if (n == null) return '—'
  return `${n.toLocaleString('hu-HU')} ${unitLabel(unit)}`
}

/** „12,4%-kal drágább” — szín nélkül is érthető. */
export function deltaSentence(delta: number | null): string {
  if (delta == null) return 'új ár'
  const abs = Math.abs(delta).toLocaleString('hu-HU', { maximumFractionDigits: 1 })
  if (delta > 0) return `${abs}%-kal drágább`
  if (delta < 0) return `${abs}%-kal olcsóbb`
  return 'ugyanannyi'
}
