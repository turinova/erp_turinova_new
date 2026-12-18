/**
 * Lapszabászat ajánlat PDF fájlnév.
 * Forma: ajanlat_{vevo}_{ajanlatszam}.pdf
 */

import { safeFilename } from '@/lib/safe-filename'

export type QuotePdfFilenameInput = {
  projectName?: string | null
  customerName?: string | null
  quoteNumber: string
  orderNumber?: string | null
  createdAt?: string | null
}

/** @deprecated Használd a `safeFilename`-et. */
export function slugForPdfFilename(raw: string, maxLen?: number): string {
  const s = safeFilename(raw, maxLen)
  return s === 'dokumentum' && !String(raw ?? '').trim() ? '' : s
}

/**
 * pl. ajanlat_ladanyi_sanyi_q_2026_798.pdf
 */
export function buildQuotePdfFilename(input: QuotePdfFilenameInput): string {
  const vevo = safeFilename(
    (input.customerName || input.projectName || '').trim() || 'vevo'
  )
  const szam = safeFilename((input.quoteNumber || '').trim() || 'ajanlat')
  return `ajanlat_${vevo}_${szam}.pdf`
}
