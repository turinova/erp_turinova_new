/** Az optimalizáló terve → vágástérkép (SVG), gépfájl (.xPrg + .xMix) és összesítő. */
import { tablaSorszam } from '../gepfajl-nev';
import { elhelyez, eltehetoE, hatsoSzelE, meretSzinek, tablaBeallitas, type Beallitas, type Rajz, type Tabla } from './szabasterkep';
import { cimke, irXMix, irXPrg, type Cimke, type XSav } from './xprg';
import { tervHibak } from './ellenorzes';
import { bajtok, irSigma, irSigmaLista, type SigmaCimke } from './sigma012';

export type DarabAdat = { hossz: number; szel: number; nev?: string; megjegyzes?: string; el1?: string; el1Nev?: string; el2?: string; el2Nev?: string; szaliranyos?: boolean };

/** Vágástérkép egy tábláról, nyomtatható SVG-ként. 1 egység = 1 mm. */
export function terkepSvg(t: Tabla, anyag: Beallitas, adat: Record<string, DarabAdat>, szinek: Record<string, string>): string {
  const r = elhelyez(t, anyag);
  const b = tablaBeallitas(t, anyag);
  const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const teglalap = (a: number, y: number, w: number, h: number, szin: string) => `<rect x="${a}" y="${b.szel - y - h}" width="${w}" height="${h}" fill="${szin}"/>`;
  const felirat = (a: number, y: number, w: number, h: number, sorok: string[], szin: string) => {
    const all = w < h && w < 260;
    const [bw, bh] = all ? [h, w] : [w, h];
    const m = Math.min(44, (bw - 16) / (sorok[0].length * 0.56), (bh - 8) / (sorok.length * 1.15));
    if (m < 15) return "";
    const [cx, cy] = [a + w / 2, b.szel - y - h / 2];
    return `<text transform="translate(${cx} ${cy})${all ? " rotate(-90)" : ""}" text-anchor="middle" fill="${szin}">${sorok
      .map((s, i) => `<tspan x="0" y="${(i - (sorok.length - 1) / 2) * m * 1.1 + m * 0.35}" font-size="${i ? m * 0.75 : m}" font-weight="${i ? 400 : 650}">${x(s)}</tspan>`)
      .join("")}</text>`;
  };
  const ki: string[] = [teglalap(0, 0, b.hossz, b.szel, "#515B61")];
  for (const m of r.maradek) {
    if (hatsoSzelE(m, b)) continue;
    const jo = eltehetoE(m);
    ki.push(teglalap(m.x, m.y, m.szel, m.mag, jo ? "#CDEBDB" : "#D3D9D9"));
    if (Math.min(m.szel, m.mag) >= 75) ki.push(felirat(m.x, m.y, m.szel, m.mag, [`${Math.floor(m.szel)} × ${Math.floor(m.mag)}`], jo ? "#0A5A3C" : "#4A5156"));
  }
  for (const d of r.darabok) {
    const a = adat[d.id];
    const meret = `${a.hossz} × ${a.szel}`;
    ki.push(teglalap(d.x, d.y, d.szel, d.mag, szinek[meret] ?? "#FFFFFF"), felirat(d.x, d.y, d.szel, d.mag, a.nev ? [meret, a.nev] : [meret], "#1B1F22"));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${b.hossz} ${b.szel}" font-family="Inter, system-ui, sans-serif">${ki.join("")}</svg>`;
}

export const szinekAnyaghoz = (adat: Record<string, DarabAdat>) => meretSzinek(Object.values(adat).map((a) => `${a.hossz} × ${a.szel}`));

export type Munka = { nev: string; datum: string; vevo: string; anyagKod: string; anyagNev: string; vastagsag: number };

/**
 * Közös ellenőrzés gépfájl előtt. Hibánál magyar üzenettel megáll, inkább ne legyen fájl, mint rossz.
 * A szövegek hossza a régi gépfájlok leghosszabb mezőihez igazodik.
 */
function elokeszit(tablak: Tabla[], b: Beallitas, adat: Record<string, DarabAdat>, m: Munka): { adat: Record<string, DarabAdat>; m: Munka } {
  const rovid = (s: string | undefined, n: number) => (s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n).trim();
  const nev = m.nev.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/[^\w.+-]+/g, "_").slice(0, 60);
  if (!nev) throw new Error("A munkának nincs neve.");
  if (!tablak.length) throw new Error("Üres tervből nem készülhet gépfájl.");
  const hiba = tervHibak(tablak, b).find((h) => h.suly === "hiba");
  if (hiba) throw new Error(`${hiba.tabla}. tábla: ${hiba.szoveg}`);
  const vastagsag = Number(m.vastagsag);
  if (!(vastagsag > 0 && vastagsag <= 50)) throw new Error(`Hibás vastagság: ${m.vastagsag}. A gép 50 mm-ig vág.`);
  const el = (kod: string | undefined, id: string) => {
    const k = (kod ?? "").trim() || "0-0";
    if (!/^[0-2]-[0-2]$/.test(k)) throw new Error(`Hibás élzárás-kód (${k}) ennél a darabnál: ${id}`);
    return k;
  };
  const ki: Record<string, DarabAdat> = {};
  for (const t of tablak)
    for (const d of t.savok.flatMap((s) => s.szeletek.flatMap((z) => z.darabok))) {
      const a = adat[d.id];
      if (!a) throw new Error(`Nincs adat ehhez a darabhoz: ${d.id}`);
      const [hossz, szel] = [Number(a.hossz), Number(a.szel)];
      const egyezik = (x: number, y: number) => Math.abs(d.szel - x) < 0.06 && Math.abs(d.mag - y) < 0.06;
      const irany = t.allo ? egyezik(szel, hossz) : egyezik(hossz, szel);
      if (!irany && !(b.forgathato && (egyezik(hossz, szel) || egyezik(szel, hossz)))) throw new Error(`A címke mérete (${a.hossz} × ${a.szel}) nem egyezik a tervvel (${d.szel} × ${d.mag}): ${d.id}`);
      ki[d.id] = { ...a, hossz, szel, megjegyzes: rovid(a.megjegyzes ?? a.nev, 40), el1: el(a.el1, d.id), el2: el(a.el2, d.id), el1Nev: rovid(a.el1Nev, 12), el2Nev: rovid(a.el2Nev, 12) };
    }
  return { adat: ki, m: { ...m, nev, vastagsag, vevo: rovid(m.vevo, 30), anyagKod: rovid(m.anyagKod, 50), anyagNev: rovid(m.anyagNev, 40) } };
}

/** Gabbiani-fájlok: táblánként egy .xPrg, és egy .xMix. A címkék sorszáma táblákon át folytatódik, ahogy a Korpusznál. */
export function gabbianiFajlok(tablak: Tabla[], b: Beallitas, nyersAdat: Record<string, DarabAdat>, munka: Munka): { nev: string; tartalom: string }[] {
  const { adat, m } = elokeszit(tablak, b, nyersAdat, munka);
  let n = 0;
  const E = 0.05;
  const ki = tablak.map((t, i) => {
    const cimkek: Cimke[] = [];
    const uj = (id: string) => {
      const a = adat[id];
      cimkek.push(cimke(++n, { munka: m.nev, hossz: a.hossz, szel: a.szel, vevo: m.vevo, megjegyzes: a.megjegyzes ?? a.nev, anyagNev: m.anyagNev, el1: a.el1, el1Nev: a.el1Nev, el2: a.el2, el2Nev: a.el2Nev }));
      return [n];
    };
    const K = b.furesz;
    const savok: XSav[] = t.savok.map((s) => {
      const mag = Math.max(...s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + K, -K)));
      return {
        mag,
        szelezes: b.szelezes,
        szeletek: s.szeletek.map((z) => {
          const szel = Math.max(...z.darabok.map((d) => d.szel));
          if (z.darabok.length === 1 && Math.abs(z.darabok[0].mag - mag) < E) return { szel, cimkek: uj(z.darabok[0].id), sorok: [] };
          return {
            szel,
            sorok: z.darabok.map((d) => (Math.abs(d.szel - szel) < E ? { mag: d.mag, cimkek: uj(d.id), darabok: [] } : { mag: d.mag, darabok: [{ szel: d.szel, cimkek: uj(d.id) }] })),
          };
        }),
      };
    });
    return {
      nev: `xPrg/${m.nev}_${tablaSorszam(i + 1, tablak.length)}.xPrg`,
      tartalom: irXPrg({ leiras: m.anyagKod, anyag: m.anyagKod, hossz: tablaBeallitas(t, b).hossz, szel: tablaBeallitas(t, b).szel, vastagsag: m.vastagsag, furesz: K, pakett: 1, datum: m.datum, szelezes: b.szelezes, savok, cimkek }),
    };
  });
  return [...ki, { nev: `xMix/${m.nev}.xMix`, tartalom: irXMix({ datum: m.datum, anyag: m.anyagKod, anyagNev: m.anyagNev, munka: m.nev, tablak: tablak.map(() => ({ ismetles: 1, pakett: 1 })) }) }];
}

export const rajzok = (tablak: Tabla[], b: Beallitas): Rajz[] => tablak.map((t) => elhelyez(t, b));

/**
 * Sigma-fájlok bájtokban (windows-1250): táblánként egy program a gép `prg` mappájába, és egy munkalista az `lst` mappájába.
 * `nev`: a mappával együtt, pl. "prg/kovacsjanos_1216_121_01.012".
 */
export function sigmaFajlok(tablak: Tabla[], b: Beallitas, nyersAdat: Record<string, DarabAdat>, munka: Munka): { nev: string; tartalom: Uint8Array }[] {
  const { adat, m } = elokeszit(tablak, b, nyersAdat, munka);
  let n = 0;
  const nevek = tablak.map((_, i) => `${m.nev}_${tablaSorszam(i + 1, tablak.length)}.012`);
  const ki = tablak.map((t, i) => {
    const cimkek: SigmaCimke[] = [];
    const uj = (id: string) => {
      const a = adat[id];
      n++;
      cimkek.push({ azonosito: `${String(i + 1).padStart(3, "0")}_${String(n).padStart(5, "0")}`, hossz: a.hossz, szel: a.szel, szaliranyos: a.szaliranyos ?? !b.forgathato, vevo: m.vevo, megjegyzes: a.megjegyzes ?? a.nev ?? "", anyagNev: m.anyagNev, el1: a.el1 ?? "0-0", el2: a.el2 ?? "0-0", el1Nev: a.el1Nev ?? "", el2Nev: a.el2Nev ?? "" });
      return cimkek.length - 1;
    };
    const savok = t.savok.map((s) => ({
      mag: Math.max(...s.szeletek.map((z) => z.darabok.reduce((a, d) => a + d.mag + b.furesz, -b.furesz))),
      szelezes: b.szelezes,
      szeletek: s.szeletek.map((z) => ({
        szel: Math.max(...z.darabok.map((d) => d.szel)),
        sorok: z.darabok.map((d) => ({ mag: d.mag, darabok: [{ szel: d.szel, mag: d.mag, cimke: uj(d.id) }] })),
      })),
    }));
    return { nev: `prg/${nevek[i]}`, tartalom: bajtok(irSigma({ kod: m.anyagKod, hossz: tablaBeallitas(t, b).hossz, szel: tablaBeallitas(t, b).szel, vastagsag: m.vastagsag, szelezes: b.szelezes, savok, cimkek })) };
  });
  // Egy listába a gép kézikönyve szerint legfeljebb 100 program fér.
  for (let i = 0; i < nevek.length; i += 100) ki.push({ nev: `lst/${m.nev}${i ? `_lista${i / 100 + 1}` : ""}.012`, tartalom: bajtok(irSigmaLista(nevek.slice(i, i + 100))) });
  return ki;
}
