import { lineGroupKey, primaryProductCode } from '@/lib/ar-figyelo/engine'

/**
 * supplier_material_maps.external_code — UI nélkül a számlasorból.
 * Preferencia: cikkszám → group_key (code:/desc:).
 */
export function resolveExternalMapCode(input: {
  productCodes?: string[] | null
  description?: string | null
  groupKey?: string | null
}): string | null {
  const fromCodes = primaryProductCode({
    lineIndex: 0,
    description: input.description ?? null,
    quantity: null,
    unitOfMeasure: null,
    unitPriceNet: null,
    lineNetHuf: null,
    productCodes: input.productCodes ?? []
  })
  if (fromCodes) return fromCodes.trim().toLowerCase()

  const gk =
    input.groupKey?.trim() ||
    lineGroupKey({
      description: input.description,
      productCodes: input.productCodes ?? []
    })
  if (!gk || gk === 'unknown') return null
  return gk.toLowerCase()
}
