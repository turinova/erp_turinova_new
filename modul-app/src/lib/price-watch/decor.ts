import { extractDekorCandidates, dekorKey } from '@/lib/ar-figyelo/dekor-key'
import { parseDimsFromDescription } from '@/lib/ar-figyelo/dims-parse'
import { dimsKey } from '@/lib/price-watch/normalize'

/** Első értelmes dekorkód a számlasorból. */
export function primaryDecor(
  description: string | null | undefined,
  productCodes: string[] = []
): string | null {
  const cands = extractDekorCandidates({ description, productCodes })
  return cands[0] ?? null
}

export function parseDims(description: string | null | undefined) {
  const d = parseDimsFromDescription(description)
  return {
    lengthMm: d.lengthMm,
    widthMm: d.widthMm,
    thicknessMm: d.thicknessMm
  }
}

export function decorDimsKey(
  description: string | null | undefined,
  productCodes: string[] = []
): { key: string | null; decor: string | null; lengthMm: number | null; widthMm: number | null; thicknessMm: number | null } {
  const decor = primaryDecor(description, productCodes)
  const dims = parseDims(description)
  const dk = dimsKey(dims.lengthMm, dims.widthMm, dims.thicknessMm)
  if (!decor || !dk) {
    return { key: null, decor, ...dims }
  }
  return {
    key: `${dekorKey(decor)}|${dk}`,
    decor,
    ...dims
  }
}
