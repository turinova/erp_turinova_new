/**
 * Sávos táblaoptimalizáló a Turinova Opti motorhoz.
 *
 * Olyan tervet ad, amit az automata táblafelosztó le tud vágni:
 *   tábla → sáv (Y, teljes hossz) → szelet (X) → egymás fölötti darabok (U), keskenyebb darabnál még egy keresztvágás (V).
 *
 * Cél: 1. kevesebb tábla. 2. Azonos táblaszámnál kevesebb forgatás és nagyobb egybefüggő maradék az utolsó táblán.
 * Forgatás: ahányszor egy szeletet (U) vagy egy sort (V) elfordítva újra be kell adni a gépbe.
 * Módszer: nyalábkeresés (beam search) növekvő szélességgel, az időkeret végéig. Nincs függősége.
 */

export type Alkatresz = { id: string; hossz: number; szel: number; db: number }; // hossz: a szálirány mentén
export type SavosBeallitas = {
  tablaHossz: number; // 2800
  tablaSzel: number; // 2070
  furesz: number; // Gabbiani 5, Sigma 4.4
  szelezesAlul: number; // 20, a fűrészréssel együtt
  szelezesBal: number; // 20, a fűrészréssel együtt, minden sáv elején
  szelezesJobb?: number; // ha nincs megadva, elég a fűrészrés
  szelezesFelul?: number;
  forgathato: boolean; // szálirányos anyagnál false
  vVagas: boolean; // tudja-e a gépfájl-író a V vágást
  idoMs?: number; // alapból 1000
  /** A tábla állása: 'fekvo' a sávok a hosszú oldallal futnak, 'allo' a röviddel, 'vegyes' táblánként a jobbik. Alapból 'fekvo'. */
  allas?: 'fekvo' | 'allo' | 'vegyes';
  /** Ennyi sornál hosszabb vágási program ne legyen egy táblára. A Sigma kézikönyve szerint a program 1–100 soros lehet. Alapból 100. */
  maxProgramSor?: number;
  /** Álló táblán ennél magasabb sáv nem lehet, mert a sávot egészben kell elfordítani. Alapból 2070: fekvő tábláról sem jön le nagyobb. A gépek oldalsó igazítója 2200-ig ér. */
  maxSavMag?: number;
  /** Vegyes módban: hány mm-rel több maradékot kell hoznia az utolsó táblán egy álló táblának, hogy megérje. Ha egész táblát spórol, mindig megéri. Alapból 2000, vagyis álló tábla gyakorlatilag csak táblaspórolásért van. */
  alloMm?: number;
  /** Hány mm maradékot ér meg egy forgatás elkerülése az utolsó táblán. 0: nem számít a forgatás. Alapból 40. */
  forgatasMm?: number;
  /** Egy táblán rendesen legfeljebb ennyi forgatás lehet. Alapból 3. */
  maxForgatas?: number;
  /** Táblánkénti forgatáskorlát. Alapból 99, vagyis nincs. A műhely 3-as határa darabonként értendő (sáv → szelet → sor → darab, azaz Y-X-U-V), ezt a motor szerkezete eleve betartja: 4. forgatás (Z-szint) nem lehet. */
  maxForgatasTablaert?: number;
  /** Kemény határ: ennél hosszabb vágás nem lehet elfordított, újra beadott darabon (U). Alapból 1500. A Sigma 2200-ig tud oldalról igazítani, de a régi tervek 99%-a 1500 alatt marad. */
  maxUjraVagas?: number;
};
export type Darab = { id: string; szel: number; mag: number }; // ahogy a rajzon áll
export type Szelet = { darabok: Darab[] };
export type Sav = { szeletek: Szelet[] };
export type Tabla = { savok: Sav[]; allo?: boolean };
export type SavosTerv = { tablak: Tabla[]; kimaradt: { id: string; hossz: number; szel: number }[] };

type Tipus = { hossz: number; szel: number; idk: string[] };
type Allas = { t: number; w: number; h: number };
/** Részleges terv. A lánc (szulo) mentén visszafejthető, melyik darab hova került. */
type Csomo = {
  szulo: Csomo | null;
  a: number; // állás sorszáma
  op: 0 | 1 | 2 | 3; // 0 szeletbe, 1 új szelet, 2 új sáv, 3 új tábla
  tabla: number;
  o: 0 | 1; // a tábla állása
  yS: number; // az aktuális sáv alja
  hS: number; // az aktuális sáv magassága
  xC: number; // az aktuális szelet bal széle
  wC: number; // az aktuális szelet szélessége
  yR: number; // meddig van tele a szelet
  ter: number; // eddig elhasznált terület (fűrészréssel, hulladékkal)
  dar: number; // ebből a darabok területe
  fZ: number; // forgatások a már lezárt sávokban és szeletekben (V)
  f0: number; // forgatások az előző táblákon
  nA: number; // eddig hány álló tábla van
  nC: number; // szeletek száma az aktuális sávban
  tS: number; // ezek közül hány egyetlen, teljes magasságú darab (ezt nem kell forgatni)
  wT: number; // ezek közül a legszélesebb
  pC: number; // darabok az aktuális szeletben
  eC: number; // ezek közül hány teljes szélességű
  nL: number; // programsorok az aktuális táblán (felső becslés)
  mC: number; // a legmagasabb darab az aktuális szeletben
  mK: number; // a legmagasabb olyan darab, ami keskenyebb a szeletnél (ennyi a V vágás hossza)
  hash: number;
  jo: number; // rangsor, kisebb a jobb
  db: Uint16Array | null; // hátralévő darabszámok; csak a nyalábban maradó csomóknál készül el
};

const E = 1e-6;
const VALTOZATOK = [[1, 0], [1, 1], [0.5, 0], [0.5, 1], [1.5, 0], [1.5, 1], [0, 0], [0, 1]] as const;

/** Hányszor kell valamit elfordítva újra beadni. */
const forgatas = (n: { fZ: number; nC: number; tS: number; pC: number; eC: number }) => n.fZ + n.nC - n.tS + n.pC - n.eC;
/** Két terv összevetése: tábla, aztán a felhasznált magasság az utolsó táblán. */
const ertek = (n: { tabla: number; yS: number; hS: number; o: 0 | 1 }, H: number[]) => n.tabla * H[0] + ((n.yS + n.hS) * H[0]) / H[n.o];

/** celTabla: csak ennyi vagy kevesebb táblás terv érdekel. Ha nincs ilyen, null. */
function vegosszeg(tipusok: Tipus[], allasokO: Allas[][], b: SavosBeallitas, Ws: number[], Hs: number[], celTabla = Infinity): Csomo | null {
  const K = b.furesz;
  const A = Hs[0] * (Ws[0] + K);
  const n = tipusok.reduce((s, t) => s + t.idk.length, 0);
  const kezd = new Uint16Array(tipusok.map((t) => t.idk.length));
  const teljes = tipusok.reduce((s, t) => s + t.idk.length * t.hossz * t.szel, 0);
  let z = 2463534242;
  const zob = tipusok.map(() => ((z ^= z << 13), (z ^= z >>> 17), (z ^= z << 5), (z >>> 0) % 1000003) + 1);
  const vege = Date.now() + (b.idoMs ?? 1000);
  let legjobb: Csomo | null = null;
  let legErtek = Infinity; // magasság + a forgatások ára
  const F = b.forgatasMm ?? 40;
  const S = b.alloMm ?? 2000;
  const MAXS = (b.maxSavMag ?? 2070) + E;
  const MAXL = Math.max(b.maxProgramSor ?? 100, 5);
  const MAXF = Math.min(b.maxForgatas ?? 99, b.maxForgatasTablaert ?? 99);
  const MAXU = (b.maxUjraVagas ?? 1500) + E;

  const valtozatok = VALTOZATOK.flatMap(([h, s]) => (Hs.length > 1 && S > 0 ? [[h, s, 0], [h, s, 1]] : [[h, s, 0]]));

  for (let D = 12; ; D = Math.ceil(D * 2)) {
    let vagott = false; // volt-e olyan állapot, ami nem fért a nyalábba
    // A rangsor négy változata: mennyire büntesse, ha a nagy darabok a végére maradnak.
    // suly 1: a forgatást már menet közben is hulladéknak számolja, 0: csak a kész terveknél.
    // sulyA: az álló táblát is csak minden második körben bünteti menet közben, különben a táblát spóroló álló tervek kiesnének.
    for (const [hatvany, suly, sulyA] of valtozatok) {
      let szint: Csomo[] = [{ szulo: null, a: -1, op: 3, tabla: -1, o: 0, yS: 0, hS: 0, xC: 0, wC: 0, yR: 0, ter: 0, dar: 0, fZ: 0, f0: 0, nA: 0, nC: 0, tS: 0, wT: 0, pC: 0, eC: 0, nL: 0, mC: 0, mK: 0, hash: 0, jo: 0, db: kezd }];
      let megszakadt = false;
      for (let k = 0; k < n && szint.length; k++) {
        if ((legjobb || celTabla < Infinity) && Date.now() > vege) {
          megszakadt = true;
          break;
        }
        const uj: Csomo[] = [];
        for (const s of szint) {
          const nyit = s.tabla < 0;
          const allasok = allasokO[s.o];
          const W = Ws[s.o];
          const H = Hs[s.o];
          // új tábla a másik állásban is nyitható; az 5 a nyitott táblához képest más állást jelöli
          for (let aa = 0; aa < (allasokO.length > 1 ? allasokO[0].length + allasokO[1].length : allasok.length); aa++) {
            const sajat = allasokO.length === 1 || (s.o === 0 ? aa < allasokO[0].length : aa >= allasokO[0].length);
            const oo: 0 | 1 = allasokO.length === 1 ? s.o : aa < allasokO[0].length ? 0 : 1;
            const a = oo === 1 && allasokO.length > 1 ? aa - allasokO[0].length : aa;
            const { t, w, h } = allasokO[oo][a];
            if (!s.db![t]) continue;
            const dar = s.dar + w * h;
            const tesz = (op: 0 | 1 | 2 | 3, tabla: number, yS: number, hS: number, xC: number, wC: number, yR: number) => {
              const o = op === 3 ? oo : s.o;
              const ter = tabla * A + yS * (Ws[o] + K) + (xC * hS + (wC + K) * yR);
              // Forgatások: új sávnál és új táblánál a régi sáv lezárul, új szeletnél a régi szelet.
              let { fZ, f0, nC, tS, wT, pC, eC, nL, mC, mK } = s;
              const nA = s.nA + (op === 3 && o === 1 ? 1 : 0);
              if ((o === 1 || b.allas === 'allo') && hS > MAXS) return;
              // Ha a sáv megnő, az eddig teljes magasságú szeleteket is újra be kell adni.
              if (op < 2 && hS > s.hS + 0.05 && tS > 0 && wT > MAXU) return;
              if (op === 0) {
                if (wC > MAXU) return;
                if (pC === 1 && s.yR > s.hS - 0.05) tS--; // eddig teljes magasságú volt
                else if (hS > s.hS + 0.05) tS = 0;
                if (wC > s.wC + 0.05) [eC, mK] = [0, mC];
                pC++;
                if (w > wC - 0.05) eC++;
                else mK = Math.max(mK, h);
                mC = Math.max(mC, h);
                if (mK > MAXU) return; // a keskenyebb darab oldalsó vágása is elfordított darabon megy
                if (hS > s.hS + 0.05) tS = 0;
              } else {
                fZ += pC - eC;
                if (op === 1) {
                  if (hS > s.hS + 0.05) tS = 0;
                  nC++;
                } else {
                  fZ += nC - tS;
                  if (op === 3) f0 = fZ;
                  nC = 1;
                  tS = 0;
                }
                if (op > 1) wT = 0;
                if (h > hS - 0.05) {
                  tS++;
                  wT = Math.max(wT, w);
                } else if (w > MAXU) return;
                pC = 1;
                eC = 1;
                mC = h;
                mK = 0;
              }
              // RY; sávonként Y és RX; szeletenként X és egy lezárás; a második darabtól soronként U és V vagy V*.
              nL = op === 3 ? 5 : nL + (op === 2 ? 4 : op === 1 ? 2 : pC === 2 ? 3 : 2);
              if (nL > MAXL) return;
              const ford = forgatas({ fZ, nC, tS, pC, eC });
              const dij = F * ford + S * nA;
              if (ford - f0 > MAXF) return;
              if (tabla >= celTabla || (celTabla < Infinity && (ter + teljes - dar) / (Ws[0] + K) > celTabla * Hs[0] + E)) return;
              // Ha innen már biztosan nem lesz jobb a legjobbnál, kár folytatni.
              if (legjobb) {
                if (tabla > legjobb.tabla) return;
                const alsoHatar = (ter + teljes - dar) / (Ws[0] + K);
                if (alsoHatar >= legjobb.tabla * Hs[0] && alsoHatar + dij >= legErtek - E) return;
                if (tabla === legjobb.tabla && ertek({ tabla, yS, hS, o }, Hs) + dij >= legErtek - E) return;
              }
              const atlag = dar / (k + 1);
              const jo = (ter - dar + (Ws[0] + K) * (suly * F * ford + sulyA * S * nA)) / ter / Math.pow(atlag, hatvany);
              uj.push({ szulo: s, a, op, tabla, o, yS, hS, xC, wC, yR, ter, dar, fZ, f0, nA, nC, tS, wT, pC, eC, nL, mC, mK, hash: s.hash + zob[t], jo, db: null });
            };
            if (!nyit && sajat) {
              // 0: az aktuális szeletbe, a tetejére
              const y = s.yR + K + h;
              const azonos = Math.abs(w - s.wC) < E;
              if (s.yS + y <= H + E && (azonos || b.vVagas)) {
                const wC = Math.max(s.wC, w);
                if (s.xC + wC <= W + E && (azonos || w < s.wC || b.vVagas)) tesz(0, s.tabla, s.yS, Math.max(s.hS, y), s.xC, wC, y);
              }
              // 1: új szelet a sávban
              const x = s.xC + s.wC + K;
              if (x + w <= W + E && s.yS + h <= H + E) tesz(1, s.tabla, s.yS, Math.max(s.hS, h), x, w, h);
              // 2: új sáv. Ha a program már túl hosszú lenne, akkor inkább új tábla.
              const ys = s.yS + s.hS + K;
              if (ys + h <= H + E && s.nL + 4 <= MAXL) {
                tesz(2, s.tabla, ys, h, 0, w, h);
                continue;
              }
            }
            // 3: új tábla, csak ha új sáv már nem fér
            if (!nyit && !sajat && s.nL + 4 <= MAXL && allasok.some((q) => q.t === t && s.yS + s.hS + K + q.h <= H + E)) continue;
            tesz(3, s.tabla + 1, 0, h, 0, w, h);
          }
        }
        uj.sort((p, q) => p.jo - q.jo);
        // Az azonos állapotok (ugyanaz maradt hátra, ugyanott tartunk) közül elég egy.
        const latott = new Set<string>();
        szint = [];
        for (const c of uj) {
          if (szint.length >= D) {
            vagott = true;
            break;
          }
          const kulcs = `${c.hash}|${c.tabla}|${c.o}|${c.yS}|${c.hS}|${c.xC + c.wC}|${c.wC}|${c.yR}`;
          if (latott.has(kulcs)) continue;
          latott.add(kulcs);
          c.db = c.szulo!.db!.slice();
          c.db[allasokO[c.o][c.a].t]--;
          szint.push(c);
        }
      }
      if (!megszakadt)
        for (const c of szint) {
          const e = ertek(c, Hs) + F * forgatas(c) + S * c.nA;
          if (!legjobb || c.tabla < legjobb.tabla || (c.tabla === legjobb.tabla && e < legErtek - E)) [legjobb, legErtek] = [c, e];
        }
      if (megszakadt) return legjobb;
      if (Date.now() > vege && (legjobb || celTabla < Infinity)) return legjobb;
    }
    if (!legjobb && D > 20000) return null; // biztosíték: soha ne kerülhessen végtelen ciklusba
    if (!vagott) return legjobb; // minden lehetőséget végignézett, nincs mire várni
  }
}

/** Az utolsó táblára került darabok területe, mm². */
function utolsoTabla(terv: Csomo, allasokO: Allas[][]): number {
  let ter = 0;
  for (let c: Csomo | null = terv; c && c.a >= 0; c = c.szulo) {
    const al = allasokO[c.o][c.a];
    ter += al.w * al.h;
    if (c.op === 3) break;
  }
  return ter;
}

export function savosOptimalizalas(alkatreszek: Alkatresz[], b: SavosBeallitas): SavosTerv {
  // Az utolsó vágásnak is kell a fűrészrés, hogy egyik darab széle se legyen a tábla nyers széle.
  // Szélezés nélkül (pl. OSB) a tábla nyers széle a darab széle is lehet, ott nincs vágás.
  const tul = (elso: number, veg = 0) => (elso === 0 && veg === 0 ? 0 : Math.max(veg, b.furesz));
  const W = b.tablaHossz - b.szelezesBal - tul(b.szelezesBal, b.szelezesJobb);
  const H = b.tablaSzel - b.szelezesAlul - tul(b.szelezesAlul, b.szelezesFelul);
  // Álló tábla: a sávok a rövid oldallal futnak, a szélezés ugyanaz marad alul, felül, balra és jobbra.
  const Wa = b.tablaSzel - b.szelezesBal - tul(b.szelezesBal, b.szelezesJobb);
  const Ha = b.tablaHossz - b.szelezesAlul - tul(b.szelezesAlul, b.szelezesFelul);
  const mod = b.allas ?? 'fekvo';
  const Hm = Math.min(Ha, b.maxSavMag ?? 2070); // álló táblán a legmagasabb sáv
  /** Ráfér-e a darab legalább az egyik megengedett táblaállásban. */
  const raferE = (hossz: number, szel: number) => {
    const jo = (w: number, h: number, TW: number, TH: number) => w <= TW + E && h <= TH + E;
    const egyik = (x: number, y: number, TW: number, TH: number) => jo(x, y, TW, TH) || (b.forgathato && jo(y, x, TW, TH));
    return (mod !== 'allo' && egyik(hossz, szel, W, H)) || (mod !== 'fekvo' && egyik(szel, hossz, Wa, Hm));
  };
  const kimaradt: SavosTerv["kimaradt"] = [];
  const terkep = new Map<string, Tipus>();
  for (const p of alkatreszek) {
    const befer = raferE(p.hossz, p.szel);
    const kulcs = b.forgathato ? `${Math.max(p.hossz, p.szel)}|${Math.min(p.hossz, p.szel)}` : `${p.hossz}|${p.szel}`;
    for (let i = 1; i <= p.db; i++) {
      const id = `${p.id}-${i}`;
      if (!befer) {
        kimaradt.push({ id, hossz: p.hossz, szel: p.szel });
        continue;
      }
      const t = terkep.get(kulcs) ?? { hossz: p.hossz, szel: p.szel, idk: [] };
      t.idk.push(id);
      terkep.set(kulcs, t);
    }
  }
  const tipusok = [...terkep.values()].sort((p, q) => q.hossz * q.szel - p.hossz * p.szel);
  if (!tipusok.length) return { tablak: [], kimaradt };
  const keszit = (W: number, H: number, allo: boolean) => {
    const ki: Allas[] = [];
    tipusok.forEach((t, i) => {
      const [x, y] = allo ? [t.szel, t.hossz] : [t.hossz, t.szel];
      if (x <= W + E && y <= H + E) ki.push({ t: i, w: x, h: y });
      if (b.forgathato && x !== y && y <= W + E && x <= H + E) ki.push({ t: i, w: y, h: x });
    });
    return ki;
  };
  const allasokO = mod === 'fekvo' ? [keszit(W, H, false)] : mod === 'allo' ? [keszit(Wa, Hm, true)] : [keszit(W, H, false), keszit(Wa, Hm, true)];
  const Ws = mod === 'fekvo' ? [W] : mod === 'allo' ? [Wa] : [W, Wa];
  const Hs = mod === 'fekvo' ? [H] : mod === 'allo' ? [Ha] : [H, Ha];

  const ido = b.idoMs ?? 1000;
  const tobb = b.maxForgatasTablaert ?? 99;
  const ketLepes = tobb > (b.maxForgatas ?? 99);
  let terv = vegosszeg(tipusok, allasokO, ketLepes ? { ...b, idoMs: ido * 0.6 } : b, Ws, Hs);
  // Második kör: több forgatással megvan-e legalább egy táblával kevesebből. Csak ekkor lépheti túl a rendes határt.
  const ter = tipusok.reduce((a, t) => a + t.idk.length * t.hossz * t.szel, 0);
  if (ketLepes && terv && terv.tabla > 0 && ter / W / H <= terv.tabla) terv = vegosszeg(tipusok, allasokO, { ...b, idoMs: ido * 0.4, maxForgatas: tobb, maxForgatasTablaert: tobb }, Ws, Hs, terv.tabla) ?? terv;
  // Harmadik kör: ha az utolsó táblán alig van darab, és területre eggyel kevesebb tábla is elég lehet, négyszer annyi időt kap.
  // 627 régi munkán mérve ezek közül minden negyediknél megvolt eggyel kevesebb táblával, a többi munkánál a több idő szinte semmit nem hozott.
  if (terv && terv.tabla > 0 && utolsoTabla(terv, allasokO) <= 600_000 && ter / W / H <= terv.tabla * 0.94) terv = vegosszeg(tipusok, allasokO, { ...b, idoMs: ido * 4 }, Ws, Hs, terv.tabla) ?? terv;
  const lanc: Csomo[] = [];
  for (let c: Csomo | null = terv; c && c.a >= 0; c = c.szulo) lanc.push(c);
  const sor = tipusok.map((t) => [...t.idk]);
  const tablak: Tabla[] = [];
  for (const c of lanc.reverse()) {
    const al = allasokO[c.o][c.a];
    const d: Darab = { id: sor[al.t].shift()!, szel: al.w, mag: al.h };
    if (c.op === 3) tablak.push({ savok: [], allo: mod === 'allo' || c.o === 1 });
    const savok = tablak[tablak.length - 1].savok;
    if (c.op >= 2) savok.push({ szeletek: [] });
    const szeletek = savok[savok.length - 1].szeletek;
    if (c.op >= 1) szeletek.push({ darabok: [] });
    szeletek[szeletek.length - 1].darabok.push(d);
  }
  // Az egyforma állású táblák egymás után jönnek, hogy a kezelőnek csak egyszer kelljen váltania. Az utolsó (maradékos) tábla a végén marad.
  const vegen = !!tablak[tablak.length - 1]?.allo;
  const sorban = [...tablak.filter((t) => !!t.allo !== vegen), ...tablak.filter((t) => !!t.allo === vegen)];
  // Biztosíték: ami bármi miatt nem került fel, az látszódjon, ne tűnjön el.
  sor.forEach((idk, i) => idk.forEach((id) => kimaradt.push({ id, hossz: tipusok[i].hossz, szel: tipusok[i].szel })));
  return { tablak: sorban.map((t) => rendez(t, b.furesz)), kimaradt };
}

const szeletSzel = (s: Szelet) => Math.max(...s.darabok.map((d) => d.szel));
const szeletMag = (s: Szelet, K: number) => s.darabok.reduce((a, d) => a + d.mag + K, -K);
const savMag = (s: Sav, K: number) => Math.max(...s.szeletek.map((x) => szeletMag(x, K)));

/** Olvasható sorrend, ahogy a Korpusz is adja: nagy sávok alul, nagy szeletek balra. A terv értéke nem változik. */
function rendez(t: Tabla, K: number): Tabla {
  for (const s of t.savok) {
    for (const z of s.szeletek) z.darabok.sort((p, q) => q.szel - p.szel || q.mag - p.mag);
    s.szeletek.sort((p, q) => szeletMag(q, K) - szeletMag(p, K) || szeletSzel(q) - szeletSzel(p));
  }
  t.savok.sort((p, q) => savMag(q, K) - savMag(p, K));
  return t;
}
