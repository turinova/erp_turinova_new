import { grossFromNet } from '@/lib/sheet-materials/parse'
import { sellNetFromPurchase } from '@/lib/pricing/margin'
import type { PriceUnit } from '@/lib/price-watch/types'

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

export function fmtFt(n: number | null | undefined): string {
  if (n == null) return '—'
  return `${Math.round(n).toLocaleString('hu-HU')} Ft`
}

export function fmtPrice(n: number | null | undefined, unit: PriceUnit): string {
  if (n == null) return '—'
  const u = unit === 'ft_m2' ? 'Ft/m²' : 'Ft/m'
  // NBSP: szám + egység ne törjön külön sorba
  const amount = Math.round(n).toLocaleString('hu-HU').replace(/ /g, '\u00a0')
  return `${amount}\u00a0${u}`
}

export function fmtPct(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${sign}${Math.abs(n).toLocaleString('hu-HU', { maximumFractionDigits: 1 })}%`
}

/** Kulcs: `dekor|2800x2070x18` → emberibb szöveg. */
export function fmtMatchKey(key: string): string {
  const [decor, dims] = key.split('|')
  if (!dims) return key
  return `${decor} · ${dims.replace(/x/gi, '×')}`
}

export function fmtGrossFromNet(
  net: number | null | undefined,
  vatPercent: number
): string {
  if (net == null) return '—'
  return `${grossFromNet(net, vatPercent).toLocaleString('hu-HU')} Ft/m² br.`
}

/** Új eladási bruttó: új beszerzés × szorzó + ÁFA. */
export function projectedSellGross(
  purchaseNet: number,
  marginFactor: number | null | undefined,
  vatPercent: number
): number | null {
  if (marginFactor == null || marginFactor <= 0) return null
  return grossFromNet(sellNetFromPurchase(purchaseNet, marginFactor), vatPercent)
}
