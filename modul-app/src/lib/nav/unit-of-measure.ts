/**
 * NAV Online Számla: unitOfMeasure enum + unitOfMeasureOwn.
 * OWN esetén a saját szöveges MEG a forrásigazság — ne tárold „OWN”-ként.
 */
export function resolveNavUnitOfMeasure(
  unitOfMeasure: string | null | undefined,
  unitOfMeasureOwn: string | null | undefined
): string | null {
  const std = (unitOfMeasure ?? '').trim()
  const own = (unitOfMeasureOwn ?? '').trim()
  if (!std && !own) return null
  if (!std) return own || null
  if (/^own$/i.test(std)) return own || 'OWN'
  return std
}
