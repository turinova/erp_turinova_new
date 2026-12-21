/**
 * Szabástérkép: elhelyezés, ellenőrzés, műveletek. Nincs függősége, React nélkül fut. Minden méret mm.
 * KOORDINÁTA: a (0, 0) pont a tábla BAL ALSÓ sarka, y felfelé nő, ahogy a WinCutban.
 * SVG-ben ezért: svgY = beallitas.szel - y - mag.
 */

export type Darab = { id: string; szel: number; mag: number }; // szel: vízszintes, mag: függőleges méret a rajzon
export type Szelet = { darabok: Darab[] }; // egymás fölött álló darabok, alulról felfelé
export type Sav = { szeletek: Szelet[] }; // teljes hosszon végigvágott sáv
export type Tabla = { savok: Sav[]; allo?: boolean }; // allo: a tábla a rövid oldalával fekszik a vágásvonalra (2070 × 2800)
export type AnyagTerv = { tablak: Tabla[]; varakozo: Darab[] }; // egy anyag terve

export type Beallitas = {
  hossz: number; // tábla vízszintes mérete, pl. 2800
  szel: number; // tábla függőleges mérete, pl. 2070
  furesz: number; // fűrészrés, pl. 4.4
  szelezes: number; // első szélezés: a tábla alján és minden sáv bal végén, a fűrészréssel együtt, pl. 20. 0: szélezés nélkül
  hatsoSzelezes: number; // legalább ennyi maradjon a jobb szélen, a fűrészréssel együtt, pl. 10
  felsoSzelezes?: number; // legalább ennyi maradjon a felső szélen, pl. 20. Ha nincs megadva: hatsoSzelezes
  forgathato: boolean; // szálirányos anyagnál false
  vVagas: boolean; // lehet-e egy szeletben különböző széles darab (plusz vágási szint).
};
export type Elhelyezett = Darab & { x: number; y: number; sav: number; szelet: number };
export type Maradek = { x: number; y: number; szel: number; mag: number };
export type Rajz = { darabok: Elhelyezett[]; maradek: Maradek[]; vagasM: number; sorok: number };

const TURES = 0.05;
/**
 * Egy adott tábla méretei a rajzon. Álló táblánál a két méret felcserélődik, a szélezés marad.
 * Az itt lévő függvények mind az ANYAG beállítását várják, a cserét maguk végzik el. Rajzoláshoz viszont ezt használd.
 */
export const tablaBeallitas = (t: Tabla, b: Beallitas): Beallitas => (t.allo ? { ...b, hossz: b.szel, szel: b.hossz } : b);
const osszeg = (t: number[]) => t.reduce((a, b) => a + b, 0);
const szeletSzel = (s: Szelet) => Math.max(...s.darabok.map((d) => d.szel));
const szeletMag = (s: Szelet, b: Beallitas) => osszeg(s.darabok.map((d) => d.mag)) + b.furesz * (s.darabok.length - 1);
const savMag = (s: Sav, b: Beallitas) => Math.max(...s.szeletek.map((x) => szeletMag(x, b)));
const savSzel = (s: Sav, b: Beallitas) => b.szelezes + osszeg(s.szeletek.map(szeletSzel)) + b.furesz * (s.szeletek.length - 1);
const tablaMag = (t: Tabla, b: Beallitas) => b.szelezes + osszeg(t.savok.map((s) => savMag(s, b))) + b.furesz * (t.savok.length - 1);

/** Hány mm-rel lóg ki a terv. 0 = minden befér. */
export function tullogas(terv: AnyagTerv, b: Beallitas): number {
  let max = 0;
  for (const t of terv.tablak) {
    if (!t.savok.length) continue;
    const tb = tablaBeallitas(t, b);
    max = Math.max(max, tablaMag(t, b) - (tb.szel - (b.felsoSzelezes ?? b.hatsoSzelezes)), ...t.savok.map((s) => savSzel(s, b) - (tb.hossz - b.hatsoSzelezes)));
  }
  return max;
}

/** Vágható-e: ha a gépfájl nem tud V vágást, egy szeletben csak azonos széles darabok állhatnak. */
export function vaghato(terv: AnyagTerv, b: Beallitas): boolean {
  if (b.vVagas) return true;
  return terv.tablak.every((t) =>
    t.savok.every((s) => s.szeletek.every((x) => x.darabok.every((d) => Math.abs(d.szel - szeletSzel(x)) < TURES))),
  );
}

/** Egy tábla kirajzolásához minden: darabok helye, maradékok, vágási hossz, gépi programsorok száma. */
export function elhelyez(t: Tabla, anyag: Beallitas): Rajz {
  const b = tablaBeallitas(t, anyag);
  const darabok: Elhelyezett[] = [];
  const maradek: Maradek[] = [];
  if (!t.savok.length) return { darabok, maradek: [{ x: 0, y: 0, szel: b.hossz, mag: b.szel }], vagasM: 0, sorok: 0 };
  const szelez = b.szelezes > 0; // szélezés nélküli anyagnál nincs szélező vágás
  let vagas = szelez ? b.hossz : 0; // az első hosszanti szélezés
  let sorok = szelez ? 1 : 0;
  let y = b.szelezes;
  t.savok.forEach((sav, si) => {
    const h = savMag(sav, b);
    let x = b.szelezes;
    vagas += szelez ? h : 0; // a sáv végének szélezése
    sorok += szelez ? 2 : 1;
    if (y + h < b.szel - TURES) vagas += b.hossz; // a sávot leválasztó vágás
    sav.szeletek.forEach((szelet, ci) => {
      const w = szeletSzel(szelet);
      let v = y;
      sorok += 1;
      if (x + w < b.hossz - TURES) vagas += h;
      for (const d of szelet.darabok) {
        darabok.push({ ...d, x, y: v, sav: si, szelet: ci });
        sorok += szelet.darabok.length > 1 ? 2 : 1;
        if (d.szel < w - TURES) {
          vagas += d.mag;
          maradek.push({ x: x + d.szel + b.furesz, y: v, szel: w - d.szel - b.furesz, mag: d.mag });
        }
        if (v + d.mag < y + h - TURES) vagas += w;
        v += d.mag + b.furesz;
      }
      maradek.push({ x, y: v, szel: w, mag: y + h - v });
      x += w + b.furesz;
    });
    maradek.push({ x, y, szel: b.hossz - x, mag: h });
    y += h + b.furesz;
  });
  maradek.push({ x: 0, y, szel: b.hossz, mag: b.szel - y });
  return { darabok, maradek: maradek.filter((m) => m.szel > 0.5 && m.mag > 0.5), vagasM: vagas / 1000, sorok };
}

/**
 * Egy anyag vágáshossza méterben: minden tábla külön, az `elhelyez().vagasM` szerint.
 * Azonos, egymásra rakott táblák is táblánként számítanak. Munkalap és szabástérkép ezt használja.
 */
export function anyagVagasHosszM(tablak: Tabla[], beallitas: Beallitas): number {
  let m = 0;
  for (const t of tablak) m += elhelyez(t, beallitas).vagasM;
  return m;
}

/** Vágáshossz felirat: méter, egy tizedes, vessző. Pl. "42,6 m". */
export function vagasHosszFelirat(m: number): string {
  return `${m.toFixed(1).replace('.', ',')} m`;
}

/** A kiírt egy tizedes értékek összege — az összesítő ugyanazt adja, mint a sorok. */
export function vagasHosszOsszegM(ertekek: number[]): number {
  return ertekek.reduce((n, m) => n + Number(m.toFixed(1)), 0);
}

function vagasTized(m: number): number {
  return Math.round(Number(m.toFixed(1)) * 10);
}

/**
 * Táblánkénti tizedméter. Ha a táblánként kerekített értékek összege az anyag
 * kerekített vágáshossza, azok maradnak; különben a hiányzó tized a legnagyobb törtrészé.
 */
export function tablaVagasTizedek(nyers: number[]): number[] {
  if (!nyers.length) return [];
  const cel = vagasTized(nyers.reduce((n, m) => n + m, 0));
  const kerekitett = nyers.map(vagasTized);
  if (kerekitett.reduce((n, t) => n + t, 0) === cel) return kerekitett;
  const also = nyers.map((m) => Math.floor(m * 10 + 1e-8));
  let marad = cel - also.reduce((n, t) => n + t, 0);
  const ki = also.slice();
  const sorrend = nyers
    .map((m, i) => ({ i, tort: m * 10 - Math.floor(m * 10 + 1e-8) }))
    .sort((a, b) => b.tort - a.tort || a.i - b.i);
  for (let k = 0; marad > 0 && k < sorrend.length * 4; k++) {
    ki[sorrend[k % sorrend.length]!.i] += 1;
    marad -= 1;
  }
  const vissza = [...sorrend].reverse();
  for (let k = 0; marad < 0 && k < vissza.length * 4; k++) {
    const i = vissza[k % vissza.length]!.i;
    if (ki[i]! <= 0) continue;
    ki[i] -= 1;
    marad += 1;
  }
  return ki;
}

/** Táblánkénti vágáshossz felirat; az összeg az anyag 1. lapi vágáshossza. */
export function tablaVagasHosszFeliratok(tablak: Tabla[], beallitas: Beallitas): string[] {
  const nyers = tablak.map((t) => elhelyez(t, beallitas).vagasM);
  return tablaVagasTizedek(nyers).map((t) => vagasHosszFelirat(t / 10));
}

// ---------- műveletek: mindig új tervet adnak vissza, az eredetit nem módosítják ----------

export const masol = (t: AnyagTerv): AnyagTerv => structuredClone(t);
const minden = (t: AnyagTerv) => [...t.tablak.flatMap((x) => x.savok.flatMap((s) => s.szeletek.flatMap((z) => z.darabok))), ...t.varakozo];
export const keres = (t: AnyagTerv, id: string) => minden(t).find((d) => d.id === id);
const fordit = (d: Darab): Darab => ({ ...d, szel: d.mag, mag: d.szel });

/** Egy példányt vesz ki (hivatkozás szerint), és az üresen maradt szeletet, sávot is törli. A tábla üresen megmarad. */
function kivesz(t: AnyagTerv, d: Darab) {
  t.varakozo = t.varakozo.filter((x) => x !== d);
  for (const tabla of t.tablak) {
    for (const s of tabla.savok) {
      for (const z of s.szeletek) z.darabok = z.darabok.filter((x) => x !== d);
      s.szeletek = s.szeletek.filter((z) => z.darabok.length);
    }
    tabla.savok = tabla.savok.filter((s) => s.szeletek.length);
  }
}

/** Álló táblán van-e a darab. A várakozók mindig fekvő tábla szerint állnak. */
const allonVan = (t: AnyagTerv, id: string) => t.tablak.some((x) => x.allo && x.savok.some((s) => s.szeletek.some((z) => z.darabok.some((d) => d.id === id))));
type Beszuras = (t: AnyagTerv, d: Darab) => void;
function probal(terv: AnyagTerv, id: string, forditva: boolean, beszur: Beszuras): AnyagTerv {
  const t = masol(terv);
  const regi = keres(t, id);
  if (!regi) throw new Error(`Nincs ilyen darab: ${id}`);
  beszur(t, forditva ? fordit(regi) : { ...regi });
  kivesz(t, regi);
  return t;
}

export type Ejtes = { tipus: "helyben" } | { tipus: "jo"; terv: AnyagTerv; csere: boolean } | { tipus: "nem"; hianyzikMm: number };

/**
 * Mi történjen, ha a darabot a tábla (px, py) pontján engedik el (mm, a tábla bal ALSÓ sarkától, py felfelé nő).
 * A pont a HÚZOTT DARAB KÖZEPE, nem az egér. Sorrend: szeletbe rak → sávba szúr → cserél → sávot növelve szúr.
 */
export function ejt(terv: AnyagTerv, ti: number, id: string, px: number, py: number, b: Beallitas): Ejtes {
  const tabla = terv.tablak[ti];
  const rajz = elhelyez(tabla, b);
  // Fekvő és álló tábla között átfordul, hogy a szálirány a tábla hosszával maradjon.
  const mas = allonVan(terv, id) !== !!tabla.allo;
  const allasok = b.forgathato ? [false, true] : [mas];
  let hiany = Infinity;
  const menj = (beszur: Beszuras, feltetel: (t: AnyagTerv) => boolean = () => true): AnyagTerv | null => {
    for (const f of allasok) {
      const t = probal(terv, id, f, beszur);
      const o = tullogas(t, b);
      if (!o && vaghato(t, b) && feltetel(t)) return t;
      if (o) hiany = Math.min(hiany, o);
    }
    return null;
  };
  const alatta = rajz.darabok.find((d) => px >= d.x && px < d.x + d.szel && py >= d.y && py < d.y + d.mag);
  if (alatta?.id === id) return { tipus: "helyben" };

  let si = -1;
  let y = b.szelezes;
  tabla.savok.forEach((s, k) => {
    const h = savMag(s, b);
    if (py >= y - b.furesz && py < y + h) si = k;
    y += h + b.furesz;
  });
  if (si < 0 && py < b.szelezes && tabla.savok.length) si = 0;

  let uj: AnyagTerv | null = null;
  let csere = false;
  if (si < 0) uj = menj((t, d) => t.tablak[ti].savok.push({ szeletek: [{ darabok: [d] }] }));
  else {
    const sav = tabla.savok[si];
    const eredetiMag = tablaMag(tabla, b);
    const nemNo = (t: AnyagTerv) => tablaMag(t.tablak[ti], b) <= eredetiMag + TURES;
    let ci = sav.szeletek.length;
    let x = b.szelezes;
    let cx = 0;
    sav.szeletek.forEach((z, k) => {
      const w = szeletSzel(z);
      if (px >= x - b.furesz && px < x + w) {
        ci = k;
        cx = x;
      }
      x += w + b.furesz;
    });
    if (ci < sav.szeletek.length) {
      const cw = szeletSzel(sav.szeletek[ci]);
      uj = menj(
        (t, d) => t.tablak[ti].savok[si].szeletek[ci].darabok.push(d),
        (t) => nemNo(t) && t.tablak[ti].savok.flatMap((s) => s.szeletek).filter((z) => z.darabok.some((d) => d.id === id)).every((z) => szeletSzel(z) <= cw + TURES),
      );
      uj ??= menj((t, d) => t.tablak[ti].savok[si].szeletek.splice(px < cx + cw / 2 ? ci : ci + 1, 0, { darabok: [d] }), nemNo);
      if (!uj && alatta && !terv.varakozo.some((d) => d.id === id)) {
        for (const f1 of allasok)
          for (const f2 of allasok) {
            if (uj) continue;
            const t = masol(terv);
            const A = keres(t, id)!;
            const B = keres(t, alatta.id)!;
            const [a0, b0] = [{ ...A }, { ...B }];
            Object.assign(B, f1 ? fordit(a0) : a0);
            Object.assign(A, f2 ? fordit(b0) : b0);
            const o = tullogas(t, b);
            if (!o && vaghato(t, b) && tablaMag(t.tablak[ti], b) <= eredetiMag + 60) {
              uj = t;
              csere = true;
            } else if (o) hiany = Math.min(hiany, o);
          }
      }
    }
    uj ??= menj((t, d) => t.tablak[ti].savok[si].szeletek.splice(ci, 0, { darabok: [d] }));
  }
  if (uj) return { tipus: "jo", terv: uj, csere };
  return { tipus: "nem", hianyzikMm: Number.isFinite(hiany) ? Math.ceil(hiany) : 0 };
}

/** A legkevesebb helyet elvevő pont egy táblán: kis táblára ejtésnél és a „Fel a táblára” gombnál. null = nem fér be. */
export function autoHely(terv: AnyagTerv, ti: number, id: string, b: Beallitas): AnyagTerv | null {
  const pontok: Beszuras[] = [(t, d) => t.tablak[ti].savok.push({ szeletek: [{ darabok: [d] }] })];
  terv.tablak[ti].savok.forEach((s, si) => {
    pontok.push((t, d) => t.tablak[ti].savok[si].szeletek.push({ darabok: [d] }));
    s.szeletek.forEach((_, ci) => pontok.push((t, d) => t.tablak[ti].savok[si].szeletek[ci].darabok.push(d)));
  });
  const mas = allonVan(terv, id) !== !!terv.tablak[ti].allo;
  let legjobb: AnyagTerv | null = null;
  let pont = Infinity;
  for (const p of pontok)
    for (const f of b.forgathato ? [false, true] : [mas]) {
      const t = probal(terv, id, f, p);
      if (tullogas(t, b) || !vaghato(t, b)) continue;
      const ertek = tablaMag(t.tablak[ti], b) * 1e4 + osszeg(t.tablak[ti].savok.map((s) => savSzel(s, b)));
      if (ertek < pont) [pont, legjobb] = [ertek, t];
    }
  return legjobb;
}

/** Forgatás helyben. null = így nem fér el, vagy szálirányos. */
export function forgat(terv: AnyagTerv, id: string, b: Beallitas): AnyagTerv | null {
  if (!b.forgathato) return null;
  const t = masol(terv);
  const d = keres(t, id)!;
  Object.assign(d, fordit({ ...d }));
  return tullogas(t, b) || !vaghato(t, b) ? null : t;
}

export function varakozoba(terv: AnyagTerv, id: string): AnyagTerv {
  const t = masol(terv);
  const d = keres(t, id)!;
  const allo = allonVan(t, id);
  kivesz(t, d);
  t.varakozo.push(allo ? fordit(d) : { ...d });
  return t;
}

/** Kiürült táblák levétele. Csak akkor, ha senki nem vár, és legalább egy tábla marad. */
export function uresTablakLe(terv: AnyagTerv): AnyagTerv {
  if (terv.varakozo.length) return terv;
  const tablak = terv.tablak.filter((t) => t.savok.length);
  return tablak.length ? { ...terv, tablak } : terv;
}

// ---------- színezés ----------
export const SZINEK = ["#FBE7A1", "#DDD0F2", "#FAD4B4", "#C9D6E6", "#F3CEDD", "#E6DCC9", "#E9C9C1", "#E9E6B3"];
/** kulcs: "hossz × szél" a rendelés szerint (nem a rajzon álló irány szerint). A legalább kétszer előforduló 8 leggyakoribb méret kap színt. */
export function meretSzinek(kulcsok: string[]): Record<string, string> {
  const db = new Map<string, number>();
  for (const k of kulcsok) db.set(k, (db.get(k) ?? 0) + 1);
  const sor = [...db].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, SZINEK.length);
  return Object.fromEntries(sor.map(([k], i) => [k, SZINEK[i]]));
}
/** A tábla felső vagy jobb szélén maradó keskeny csík: ez a hátsó szélezés, a háttér színével kell rajzolni, nem hulladékként. */
export const hatsoSzelE = (m: Maradek, b: Beallitas) =>
  (m.x + m.szel > b.hossz - 0.1 && m.szel <= 25) || (m.y + m.mag > b.szel - 0.1 && m.mag <= 25);
/** Elég nagy-e a maradék, hogy megérje eltenni. Alap: legalább 250 × 600 mm. A gépen felhasznált 1413 régi maradék 99%-a ekkora volt. */
export const eltehetoE = (m: Maradek, min = { rovid: 250, hosszu: 600 }) => Math.min(m.szel, m.mag) >= min.rovid && Math.max(m.szel, m.mag) >= min.hosszu;
