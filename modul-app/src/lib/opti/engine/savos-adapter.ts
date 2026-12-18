/** Híd a meglévő Opti API és a sávos optimalizáló között. Ugyanazt a választ adja, mint eddig, plusz a levágható tervet. */
import type { MaterialData, OptimizationResult, Placement } from '@/lib/opti/optimization-types'
import { HATAROK, type Hatarok } from './ellenorzes'
import { savosOptimalizalas } from './savos'
import { elhelyez, type Beallitas, type Tabla } from './szabasterkep'

/** A motor változata. A tervvel együtt mentendő, hogy látszódjon, melyik motorral készült. */
export const MOTOR_VERZIO = '2026-12-18.8'

export type SavosResult = OptimizationResult & {
  motorVerzio: string
  /** tábla → sáv → szelet → darab. Ezt mentsd el: ebből készül a vágástérkép, a szerkesztő és a gépfájl. */
  terv: Tabla[]
  beallitas: Beallitas
  /** Amilyen határokkal a terv készült. Mentsd a tervvel, és ezt add a `tervHibak`-nak. */
  hatarok: Hatarok
  /** true: hosszú darab miatt 10 mm-es szélezéssel készült. Jelezd a felületen. */
  szelezesCsokkentve: boolean
  /** Ennyi táblát spórolt a 10 mm-es szélezés. 0, ha nem ezért csökkent. Írd ki: "10 mm szélezés, 1 táblával kevesebb". */
  szelezesselSporolt: number
  /** Táblánként hány szeletet vagy sort kell elfordítva újra beadni. */
  forgatasok: number[]
}

/** vVagas: egy szeletben különböző széles darabok. Mindkét gép tudja. */
export function savosEredmeny(m: MaterialData, o: { idoMs?: number; vVagas?: boolean; kisSzelezes?: number; szelezesTablaert?: boolean; jobbSzelezes?: number; forgatasMm?: number; maxForgatas?: number; maxForgatasTablaert?: number; maxUjraVagas?: number; maxSavMag?: number; maxProgramSor?: number; allas?: 'fekvo' | 'allo' | 'vegyes'; alloMm?: number } = {}): SavosResult {
  const { params } = m
  const board = { ...m.board, h_mm: Number(m.board.h_mm), w_mm: Number(m.board.w_mm) }
  // Szövegként érkező szám is jó. Ami nem értelmes méret, az a kimaradt darabok közé kerül, nem tűnik el.
  const osszes = m.parts.map((p) => ({ ...p, w_mm: Number(p.w_mm), h_mm: Number(p.h_mm), qty: Number(p.qty ?? 1) }))
  const ervenyes = (p: (typeof osszes)[number]) => p.w_mm > 0 && p.h_mm > 0 && Number.isFinite(p.w_mm * p.h_mm) && Number.isInteger(p.qty) && p.qty > 0
  const parts = osszes.filter(ervenyes)
  const hibas = osszes.filter((p) => !ervenyes(p) && p.qty !== 0)
  const ismetelt = m.parts.find((p, i) => m.parts.findIndex((q) => q.id === p.id) !== i)
  if (ismetelt) throw new Error(`Ugyanaz az alkatrész-azonosító kétszer szerepel: ${ismetelt.id}`)
  // A gépek korlátja: vágáshossz legfeljebb 3300, a tolásirányú mélység legfeljebb 3200 mm.
  const fekveJo = board.h_mm <= 3300 && board.w_mm <= 3200
  const allvaJo = board.w_mm <= 3300 && board.h_mm <= 3200
  // A gép mindig az egyik oldalon szélez először. A két szemközti érték közül a nagyobb az első szélezés.
  const t = { f: board.trim_top_mm ?? 0, a: board.trim_bottom_mm ?? 0, b: board.trim_left_mm ?? 0, j: board.trim_right_mm ?? 0 }
  const furesz = params.kerf_mm || 5
  // Csak kifejezett kérésre: ha a szélezés egyszerűen hiányzik a kérésből, az hiba.
  const nelkul = (params as { szelezes_nelkul?: boolean }).szelezes_nelkul === true
  if (!nelkul && Math.max(t.f, t.a, t.b, t.j) <= 0) throw new Error('Nincs megadva szélezés. Ha szándékos, add meg: params.szelezes_nelkul = true')
  const forgathato = !parts.some((p) => p.grain_locked || !p.allow_rot_90)
  const beallitas: Beallitas = {
    hossz: board.h_mm,
    szel: board.w_mm,
    furesz,
    szelezes: Math.max(t.f, t.a, t.b, t.j),
    hatsoSzelezes: Math.max(Math.min(t.f, t.a), Math.min(t.b, t.j), furesz),
    forgathato,
    vVagas: o.vVagas ?? true
  }
  // Szélezési fokozatok: [alul és balra, felül, jobbra]. Az első, amelyikkel a legtöbb darab felfér.
  // A lefutott Korpusz-tervek szabálya: felül ugyanannyi marad, mint alul, jobbra legalább 10 mm.
  const kicsi = Math.min(o.kisSzelezes ?? 10, beallitas.szelezes)
  const jobb = Math.max(o.jobbSzelezes ?? 10, beallitas.hatsoSzelezes)
  const fokozatok = nelkul ? [[0, 0, 0]] : [
    [beallitas.szelezes, Math.max(beallitas.szelezes, furesz), jobb],
    [kicsi, Math.max(kicsi, furesz), Math.min(jobb, Math.max(kicsi, furesz))],
    [kicsi, Math.max(kicsi, furesz), furesz]
  ]
  const kert = o.allas ?? 'vegyes'
  const allas = kert === 'vegyes' && !allvaJo ? 'fekvo' : kert === 'vegyes' && !fekveJo ? 'allo' : kert
  const gepreJo = allas === 'allo' ? allvaJo : allas === 'fekvo' ? fekveJo : true
  const belefer = ([sz, felso, jobbra]: number[]) => {
    // [a tábla hossza mentén, a szélessége mentén] hasznos méret fekvő és álló táblán
    const hasznos = [
      ...(allas !== 'allo' ? [[beallitas.hossz - sz - jobbra, beallitas.szel - sz - felso]] : []),
      ...(allas !== 'fekvo' ? [[Math.min(beallitas.hossz - sz - felso, o.maxSavMag ?? 2070), beallitas.szel - sz - jobbra]] : [])
    ]
    return parts.filter((p) => hasznos.some(([h, w]) => (p.h_mm <= h && p.w_mm <= w) || (forgathato && p.w_mm <= h && p.h_mm <= w))).length
  }
  const legtobb = Math.max(...fokozatok.map(belefer))
  let fokozat = fokozatok.find((f) => belefer(f) === legtobb)!

  const futtat = ([szelezes, felsoSzelezes, hatsoSzelezes]: number[], idoMs = o.idoMs ?? 1000) => savosOptimalizalas(
    gepreJo ? parts.map((p) => ({ id: p.id, hossz: p.h_mm, szel: p.w_mm, db: p.qty })) : [],
    {
      tablaHossz: board.h_mm,
      tablaSzel: board.w_mm,
      furesz,
      szelezesAlul: szelezes,
      szelezesBal: szelezes,
      szelezesFelul: felsoSzelezes,
      szelezesJobb: hatsoSzelezes,
      forgathato,
      vVagas: beallitas.vVagas,
      idoMs,
      forgatasMm: o.forgatasMm,
      maxForgatas: o.maxForgatas,
      maxForgatasTablaert: o.maxForgatasTablaert,
      maxUjraVagas: o.maxUjraVagas,
      maxSavMag: o.maxSavMag,
      maxProgramSor: o.maxProgramSor,
      allas,
      alloMm: o.alloMm
    }
  )

  let terv = futtat(fokozat)
  // Egész tábla megspórolásáért 10 mm-es szélezéssel is megpróbálja. Csak akkor fut le, ha területre eggyel kevesebb tábla is elég lehet.
  let szelezesselSporolt = 0
  const darabTer = parts.reduce((a, p) => a + p.w_mm * p.h_mm * p.qty, 0) / (board.w_mm * board.h_mm)
  if (!nelkul && (o.szelezesTablaert ?? true) && fokozat === fokozatok[0] && kicsi < beallitas.szelezes && darabTer <= (terv.tablak.length - 1) * 0.975) {
    const kisebb = futtat(fokozatok[1], (o.idoMs ?? 1000) / 2)
    if (kisebb.tablak.length < terv.tablak.length && kisebb.kimaradt.length <= terv.kimaradt.length) {
      szelezesselSporolt = terv.tablak.length - kisebb.tablak.length
      terv = kisebb
      fokozat = fokozatok[1]
    }
  }
  const szelezesCsokkentve = fokozat !== fokozatok[0]
  ;[beallitas.szelezes, beallitas.felsoSzelezes, beallitas.hatsoSzelezes] = fokozat

  const { tablak } = terv
  const unplaced = [
    ...terv.kimaradt.map((k) => ({ id: k.id, w_mm: k.szel, h_mm: k.hossz, reason: nelkul ? 'Nem fér rá a táblára' : 'Szélezéssel nem fér rá a táblára' })),
    ...(gepreJo ? [] : parts.flatMap((p) => Array.from({ length: p.qty }, (_, i) => ({ id: `${p.id}-${i + 1}`, w_mm: p.w_mm, h_mm: p.h_mm, reason: 'A tábla nagyobb, mint amit a gép kezelni tud' })))),
    ...hibas.map((p) => ({ id: p.id, w_mm: p.w_mm || 0, h_mm: p.h_mm || 0, reason: 'Hibás méret vagy darabszám' }))
  ]
  const placements: Placement[] = []
  const board_cut_lengths: Record<number, number> = {}
  let used = 0
  tablak.forEach((tabla, i) => {
    const rajz = elhelyez(tabla, beallitas)
    board_cut_lengths[i + 1] = rajz.vagasM * 1000
    for (const d of rajz.darabok) {
      used += d.szel * d.mag
      // A régi felület felülről méri az Y-t, a gép alulról.
      // Az álló táblát is fekve adja vissza, mert a régi felület csak azt ismeri.
      placements.push(
        tabla.allo
          ? { id: d.id, x_mm: d.y, y_mm: board.w_mm - d.x - d.szel, w_mm: d.mag, h_mm: d.szel, rot_deg: 0, board_id: i + 1 }
          : { id: d.id, x_mm: d.x, y_mm: board.w_mm - d.y - d.mag, w_mm: d.szel, h_mm: d.mag, rot_deg: 0, board_id: i + 1 }
      )
    }
  })
  const area = board.w_mm * board.h_mm * tablak.length
  return {
    material_id: m.id,
    material_name: m.name,
    placements,
    unplaced,
    metrics: {
      used_area_mm2: used,
      board_area_mm2: area,
      waste_pct: area ? Math.round(((area - used) / area) * 10000) / 100 : 0,
      placed_count: placements.length,
      unplaced_count: unplaced.length,
      boards_used: tablak.length,
      total_cut_length_mm: Object.values(board_cut_lengths).reduce((a, b) => a + b, 0)
    },
    board_cut_lengths,
    debug: {
      board_width: board.h_mm,
      board_height: board.w_mm,
      usable_width: board.h_mm - beallitas.szelezes - beallitas.hatsoSzelezes,
      usable_height: board.w_mm - beallitas.szelezes - (beallitas.felsoSzelezes ?? 0),
      bins_count: tablak.length,
      panels_count: placements.length + unplaced.length
    },
    motorVerzio: MOTOR_VERZIO,
    terv: tablak,
    beallitas,
    hatarok: {
      maxForgatas: o.maxForgatasTablaert ?? HATAROK.maxForgatas,
      maxUjraVagas: o.maxUjraVagas ?? HATAROK.maxUjraVagas,
      maxSavMag: o.maxSavMag ?? HATAROK.maxSavMag,
      maxProgramSor: o.maxProgramSor ?? HATAROK.maxProgramSor
    },
    szelezesCsokkentve,
    szelezesselSporolt,
    forgatasok: tablak.map((t) => forgatasokSzama(t, furesz))
  }
}

export function forgatasokSzama(t: Tabla, furesz: number): number {
  let n = 0
  for (const sav of t.savok) {
    const mag = sav.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + furesz, -furesz))
    const teljes = Math.max(...mag)
    sav.szeletek.forEach((z, i) => {
      if (z.darabok.length > 1 || mag[i] < teljes - 0.05) n++
      const szel = Math.max(...z.darabok.map((d) => d.szel))
      n += z.darabok.filter((d) => d.szel < szel - 0.05).length
    })
  }
  return n
}
