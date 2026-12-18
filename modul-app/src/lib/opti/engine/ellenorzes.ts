/**
 * Minden gépi és műhelykorlát egy helyen. A motor terve mindig átmegy rajta.
 * A kézzel átrendezett tervnél ez dönti el, letölthető-e a gépfájl, és mit kell pirossal jelezni.
 */
import { tablaBeallitas, type Beallitas, type Tabla } from './szabasterkep'

export type Hatarok = { maxForgatas: number; maxUjraVagas: number; maxSavMag: number; maxProgramSor: number }
export const HATAROK: Hatarok = { maxForgatas: 99, maxUjraVagas: 1500, maxSavMag: 2070, maxProgramSor: 100 }

/** hiba: nem vágható le jól, a gépfájl letöltése tiltva. figyelmeztetes: vágható, de a műhely szabályán kívül esik. */
export type TervHiba = { tabla: number; suly: 'hiba' | 'figyelmeztetes'; szoveg: string }

const E = 0.06

export function tervHibak(tablak: Tabla[], anyag: Beallitas, o: Partial<Hatarok> = {}): TervHiba[] {
  const h = { ...HATAROK, ...o }
  const K = anyag.furesz
  const ki: TervHiba[] = []
  const volt = new Set<string>()
  tablak.forEach((t, i) => {
    const b = tablaBeallitas(t, anyag)
    const add = (suly: TervHiba['suly'], szoveg: string) => {
      if (!ki.some((q) => q.tabla === i + 1 && q.szoveg === szoveg)) ki.push({ tabla: i + 1, suly, szoveg })
    }
    let y = b.szelezes
    let forgatas = 0
    const szelez = b.szelezes > 0
    let sorok = szelez ? 1 : 0
    if (!t.savok.length) add('hiba', 'Üres tábla')
    for (const s of t.savok) {
      if (!s.szeletek.length || s.szeletek.some((z) => !z.darabok.length)) {
        add('hiba', 'Üres sáv vagy szelet')
        continue
      }
      const mag = Math.max(...s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + K, -K)))
      let x = b.szelezes
      sorok += szelez ? 2 : 1
      if (t.allo && mag > h.maxSavMag + E) add('figyelmeztetes', `${Math.round(mag)} mm magas sáv álló táblán, a határ ${h.maxSavMag}`)
      for (const z of s.szeletek) {
        const szel = Math.max(...z.darabok.map((d) => d.szel))
        const teli = z.darabok.length === 1 && z.darabok[0].mag > mag - E
        sorok += 1 + (teli ? Number(s.szeletek.length > 1) : 0)
        if (!teli) {
          forgatas++
          if (szel > h.maxUjraVagas + E) add('figyelmeztetes', `${Math.round(szel)} mm hosszú vágás elfordított darabon, a határ ${h.maxUjraVagas}`)
        }
        for (const d of z.darabok) {
          if (volt.has(d.id)) add('hiba', `Ez a darab kétszer szerepel: ${d.id}`)
          volt.add(d.id)
          const keskeny = d.szel < szel - E
          if (!teli) sorok += keskeny || z.darabok.length > 1 ? 2 : 1
          if (!keskeny) continue
          forgatas++
          if (d.mag > h.maxUjraVagas + E) add('figyelmeztetes', `${Math.round(d.mag)} mm hosszú vágás elfordított darabon, a határ ${h.maxUjraVagas}`)
        }
        x += szel + K
      }
      if (x - K > b.hossz - (szelez ? Math.max(b.hatsoSzelezes, K) : b.hatsoSzelezes) + E) add('hiba', 'A sáv nem fér el a szélezésen belül')
      y += mag + K
    }
    if (y - K > b.szel - (szelez ? Math.max(b.felsoSzelezes ?? 0, K) : (b.felsoSzelezes ?? 0)) + E) add('hiba', 'A sávok együtt nem férnek el a táblán a szélezéssel')
    const egy = t.savok.length === 1 && t.savok[0].szeletek.length === 1 && t.savok[0].szeletek[0].darabok.length === 1 ? t.savok[0].szeletek[0].darabok[0] : null
    if (egy && egy.szel > b.hossz - E && egy.mag > b.szel - E) add('figyelmeztetes', 'Egész tábla, nincs rajta vágás')
    if (forgatas > h.maxForgatas) add('figyelmeztetes', `${forgatas} forgatás, a határ ${h.maxForgatas}`)
    if (sorok > h.maxProgramSor) add('figyelmeztetes', `${sorok} soros program, a határ ${h.maxProgramSor}`)
  })
  return ki
}
