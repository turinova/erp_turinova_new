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

export function fmtMargin(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return '—'
  return `×${n.toLocaleString('hu-HU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`
}

/** Mai eladás ÷ új beszerzés → milyen árrés jönne ki. */
export function impliedMarginFactor(
  sellNet: number | null | undefined,
  newPurchaseNet: number
): number | null {
  if (sellNet == null || !Number.isFinite(sellNet) || sellNet <= 0) return null
  if (!Number.isFinite(newPurchaseNet) || newPurchaseNet <= 0) return null
  return sellNet / newPurchaseNet
}

/**
 * Arrow/chip: up = danger, down = success.
 * Gyengébb implied árrés → danger (`up`).
 */
export function marginChipTone(
  setFactor: number | null | undefined,
  implied: number | null | undefined,
  eps = 0.02
): 'up' | 'down' | 'same' | 'none' {
  if (
    setFactor == null ||
    implied == null ||
    !Number.isFinite(setFactor) ||
    !Number.isFinite(implied)
  ) {
    return 'none'
  }
  const d = implied - setFactor
  if (Math.abs(d) <= eps) return 'same'
  // implied alacsonyabb = rosszabb → danger
  return d < 0 ? 'up' : 'down'
}

export function fmtAmount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return Math.round(n).toLocaleString('hu-HU').replace(/ /g, '\u00a0')
}

/** Beszerzés a cellában: `3 050 Ft/m² nettó`. */
export function fmtNetM2(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${fmtAmount(n)}\u00a0Ft/m²\u00a0nettó`
}

/** Eladás a cellában: `4 820 Ft/m² bruttó`. */
export function fmtGrossM2(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return `${fmtAmount(n)}\u00a0Ft/m²\u00a0bruttó`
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
  return fmtGrossM2(grossFromNet(net, vatPercent))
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
