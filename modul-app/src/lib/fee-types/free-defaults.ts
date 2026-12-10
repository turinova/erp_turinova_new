/** Ingyenes alap díjtípusok — nettó Ft / db, ÁFA 27%. */
export const FREE_DEFAULT_FEE_TYPES = [
  { name: 'Szállítás', priceNet: 8000, unitShortform: 'db' },
  { name: 'Csomagolás', priceNet: 2500, unitShortform: 'db' },
  { name: 'Raklap', priceNet: 3500, unitShortform: 'db' }
] as const
