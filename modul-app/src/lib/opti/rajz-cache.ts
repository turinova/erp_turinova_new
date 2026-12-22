import {
  elhelyez,
  type Beallitas,
  type Rajz,
  type Tabla
} from '@/lib/opti/engine/szabasterkep'

const byTabla = new WeakMap<Tabla, WeakMap<Beallitas, Rajz>>()

/** Ugyanaz a táblaobjektum + beállításobjektum: egyszer számol. */
export function elhelyezCached(tabla: Tabla, beallitas: Beallitas): Rajz {
  let inner = byTabla.get(tabla)
  if (!inner) {
    inner = new WeakMap()
    byTabla.set(tabla, inner)
  }
  const hit = inner.get(beallitas)
  if (hit) return hit
  const rajz = elhelyez(tabla, beallitas)
  inner.set(beallitas, rajz)
  return rajz
}
