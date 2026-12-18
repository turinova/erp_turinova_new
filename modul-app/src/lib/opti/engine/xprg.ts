/**
 * Gabbiani / Maestro Cut vágási terv (.xPrg) és munkalista (.xMix) olvasása és írása.
 * Nincs függősége. Minden méret mm. A szerkezet: tábla → sáv (Y) → szelet (X) → sor (U) → darab (V).
 */

/** Egy címke. A mezők jelentése a Korpusz által írt fájlokból: ld. `cimke()`. */
export type Cimke = { id: number; attr: Record<string, string> };

/** ismetles: ugyanaz a méret egymás után ennyiszer. cimkek: az itt elkészülő darab(ok) címkéinek azonosítója. */
export type XV = { szel: number; ismetles?: number; cimkek?: number[] };
export type XSor = { mag: number; ismetles?: number; cimkek?: number[]; darabok: XV[] };
export type XSzelet = { szel: number; ismetles?: number; cimkek?: number[]; sorok: XSor[] };
export type XSav = { mag: number; ismetles?: number; szelezes: number; szeletek: XSzelet[] };
export type XTabla = {
  leiras: string; // Header Descrizione
  anyag: string; // Material Codice
  anyagTipus?: string; // Material Tipologia, általában üres
  hossz: number;
  szel: number;
  vastagsag: number;
  furesz: number;
  pakett: number; // egyszerre vágott táblák száma
  datum: string; // nn/hh/éééé
  szelezes: number; // RY, a tábla alja
  savok: XSav[];
  cimkek: Cimke[];
};

const sz = (n: number) => n.toFixed(2);
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nemXml = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, "&");
const db = (t: { ismetles?: number }[]) => t.reduce((a, x) => a + (x.ismetles ?? 1), 0);

export function irXPrg(t: XTabla): string {
  const sor: string[] = [];
  const vag = (T: string, dim: number, o: { ismetles?: number; cimkek?: number[]; szulo?: number } = {}) => {
    const id = sor.length + (t.szelezes > 0 ? 0 : 1);
    const eti = o.cimkek?.length ? ` EtiID="(${o.szulo}:${o.cimkek.join(",")})"` : "";
    sor.push(`\t\t<Cut T="${T}" Dim="${sz(dim)}" Rip="${o.ismetles ?? 1}"${eti} ID="${id}" />`);
    return id;
  };
  // Szélezés nélkül a régi programokban nincs P, RY és RX sor, és az ID 1-től indul.
  if (t.szelezes > 0) {
    vag("P", t.hossz);
    vag("RY", t.szelezes);
  }
  for (const s of t.savok) {
    const y = vag("Y", s.mag, { ismetles: s.ismetles });
    if (s.szelezes > 0) vag("RX", s.szelezes);
    for (const z of s.szeletek) {
      const x = vag("X", z.szel, { ...z, szulo: y });
      if (!z.sorok.length) {
        if (db(s.szeletek) > 1) vag("F", 0); // a szeletet nem vágjuk tovább
        continue;
      }
      for (const r of z.sorok) {
        const u = vag("U", r.mag, { ...r, szulo: x });
        for (const d of r.darabok) vag("V", d.szel, { ...d, szulo: u });
        if (!r.darabok.length && db(z.sorok) > 1) vag("F", 0);
      }
    }
  }
  const f = [
    "<SchemaDoc>",
    `\t<Header NumFogliPacco="${sz(t.pakett)}" Descrizione="${xml(t.leiras)}" Spessore="${sz(t.vastagsag)}" Date="${t.datum}" Lunghezza="${sz(t.hossz)}" Larghezza="${sz(t.szel)}" SpessoreLama="${sz(t.furesz)}" />`,
    `\t<Material Tipologia="${xml(t.anyagTipus ?? "")}" Codice="${xml(t.anyag)}" />`,
    "\t<Pattern>",
    ...sor,
    "\t</Pattern>",
    "\t<DatiEtichetta>",
    ...t.cimkek.map((c) => `\t\t<Etichetta Id="${c.id}" ${Object.entries(c.attr).map(([k, v]) => `${k}="${xml(v)}"`).join(" ")} />`),
    "\t</DatiEtichetta>",
    "</SchemaDoc>",
    "",
  ];
  return f.join("\r\n");
}

/** Címke a Korpusz mezőkiosztásával. hossz × szel a RENDELÉS szerint, nem a rajzon álló irány szerint. */
export function cimke(
  id: number,
  o: { munka: string; hossz: number; szel: number; vevo: string; megjegyzes?: string; anyagNev: string; el1?: string; el1Nev?: string; el2?: string; el2Nev?: string },
): Cimke {
  const attr: Record<string, string> = { Codice: String(id), Lunghezza: sz(o.hossz), Larghezza: sz(o.szel), Richiesti: "1", TimeOutProduzione: "", CodiceBordo1: "", CodiceBordo2: "", CodiceBordo3: "", CodiceBordo4: "", Cliente: "", Job: o.munka };
  for (let i = 14; i <= 33; i++) attr[`Campo${i}`] = "";
  Object.assign(attr, { Campo14: o.vevo, Campo15: o.megjegyzes ?? "", Campo16: o.anyagNev, Campo17: sz(o.hossz), Campo18: sz(o.szel), Campo19: o.el1 ?? "0-0", Campo20: o.el2 ?? "0-0", Campo21: o.el1Nev ?? "", Campo22: o.el2Nev ?? "", Campo23: o.vevo });
  return { id, attr };
}

const attrok = (s: string) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], nemXml(m[2])]));

export function olvasXPrg(fajl: string): XTabla {
  const h = attrok(/<Header ([^>]*)\/>/.exec(fajl)?.[1] ?? "");
  const m = attrok(/<Material ([^>]*)\/>/.exec(fajl)?.[1] ?? "");
  const t: XTabla = { leiras: h.Descrizione, anyag: m.Codice, ...(m.Tipologia ? { anyagTipus: m.Tipologia } : {}), hossz: +h.Lunghezza, szel: +h.Larghezza, vastagsag: +h.Spessore, furesz: +h.SpessoreLama, pakett: +h.NumFogliPacco, datum: h.Date, szelezes: 0, savok: [], cimkek: [] };
  for (const c of fajl.matchAll(/<Cut ([^>]*)\/>/g)) {
    const a = attrok(c[1]);
    const d = +a.Dim;
    const e = /\(\d*:([\d,]+)\)/.exec(a.EtiID ?? "");
    const koz = { ...(+a.Rip > 1 ? { ismetles: +a.Rip } : {}), ...(e ? { cimkek: e[1].split(",").map(Number) } : {}) };
    const sav = t.savok.at(-1)!;
    const szelet = sav?.szeletek.at(-1)!;
    if (a.T === "RY") t.szelezes = d;
    else if (a.T === "Y") t.savok.push({ mag: d, ...(+a.Rip > 1 ? { ismetles: +a.Rip } : {}), szelezes: 0, szeletek: [] });
    else if (a.T === "RX") sav.szelezes = d;
    else if (a.T === "X") sav.szeletek.push({ szel: d, ...koz, sorok: [] });
    else if (a.T === "U") szelet.sorok.push({ mag: d, ...koz, darabok: [] });
    else if (a.T === "V") szelet.sorok.at(-1)!.darabok.push({ szel: d, ...koz });
    else if (a.T !== "P" && a.T !== "F") throw new Error(`Ismeretlen vágás: ${a.T}`);
  }
  for (const c of fajl.matchAll(/<Etichetta ([^>]*)\/>/g)) {
    const { Id, ...attr } = attrok(c[1]);
    t.cimkek.push({ id: +Id, attr });
  }
  return t;
}

export type XMix = { datum: string; anyagNev: string; anyag: string; munka: string; tablak: { ismetles: number; pakett: number }[] };
/** A fájl sorszáma az első tábláé: ha az 1. terv 4× megy, a következő fájl az _05 / _005. */
export function irXMix(m: XMix): string {
  const ossz = m.tablak.reduce((a, t) => a + t.ismetles, 0);
  const dig = ossz >= 100 ? 3 : 2;
  let n = 1;
  const sorok = m.tablak.map((t) => {
    const s = `\t\t<RigaMix File=".\\xPrg\\${xml(m.munka)}_${String(n).padStart(dig, "0")}.xPrg" Rep="${t.ismetles}" Pacco="${t.pakett}" CambioMateriale="0" />`;
    n += t.ismetles;
    return s;
  });
  return [
    "<xMix>",
    `\t<Header Descrizione="" Import="" Date="${m.datum}" />`,
    "\t<Materials>",
    `\t\t<Material Tipologia="${xml(m.anyagNev)}" Codice="${xml(m.anyag)}" Quantita="999" />`,
    "\t</Materials>",
    "\t<RigheMix>",
    ...sorok,
    "\t</RigheMix>",
    "</xMix>",
    "",
  ].join("\r\n");
}
