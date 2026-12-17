# Kézi szerkesztés a szabástérképen (próbaváltozat)

A meglévő szabástérképre épül. A `turinova-szabasterkep-cursor.md` 8. pontjából a „Húzás” és a „Mi történik elengedéskor” rész helyett ez érvényes. Meglévő shadcn elemek, új stílus nélkül. Új csomag nem kell: SVG + Pointer Events + a meglévő Zustand.

## 1. Fájlok
- `szerkeszto.ts`, `szerkeszto.test.ts` → `lib/opti/engine/`. Futtasd: 8 teszt. A kódot ne írd át.
- A régi `ejt`, `autoHely`, `forgat`, `varakozoba` hívásait ezekre cseréld: `helyek` + `tapad` + `lerak`, `legjobbHely`, `forditHelyben`, `varolistara`. A régiek nem nézik a forgatások számát és a géphatárokat.

## 2. Alapelv
X, Y koordinátát soha ne ments és ne módosíts. A terv mindig tábla → sáv → oszlop (szelet) → darab, a helyet az `elhelyez()` számolja. Ezért lyuk nem maradhat: ha egy darab kikerül, a többi összezár, a szabad hely a sáv végére, az oszlop tetejére vagy a tábla tetejére kerül. A „sávba” és „oszlopba” rakás így mindig levágható.

## 3. Hová tehető egy darab
| Hely | Mi történik |
|---|---|
| Oszlop teteje | ha nem szélesebb az oszlopnál |
| Sáv vége | a sáv jobb oldali maradékába |
| Két darab közé a sávban | a jobbra lévők odébb csúsznak |
| Tábla teteje | új sáv nyílik |
| Két sáv közé | új sáv nyílik, a felette lévők feljebb csúsznak |

Máshová nem: ahol az oszlopban egy keskenyebb darab mellett marad hely, oda a program nem tud külön darabot vágni.

A `helyek()` mindet kiszámolja, a tiltottakat is az okkal. Amit ellenőriz: tábla széle és szélezés, fűrészrés, legtöbb forgatás, 1500 mm-es újravágás, 2070 mm-es sáv álló táblán, programhossz. A terv saját `beallitas` és `hatarok` értékét add át, ne a gépprofilét.

## 4. Húzás
```ts
// húzás kezdetekor, 5 képpont elmozdulás után
const nezett = nelkul(terv, ti, id)            // ezt rajzold a tábla helyett
const lista = helyek(terv, ti, id, beallitas, hatarok, csoportok) // táblánként egyszer, amikor fölé ér; tedd el useRef-be
// minden mozdulatnál (requestAnimationFrame-ben)
const hely = tapad(lista, kx, ky, elozo, 40 * mmPerKepont, fordulva) // kx, ky: a darab KÖZEPE mm-ben, alulról mérve
const ok = hely ? null : miertNem(lista, kx, ky)
// elengedéskor
if (hely) lepes(lerak(terv, hely))         // különben semmi nem változik
```
- `kx = egér x mm`, `ky = tb.szel - egér y mm`, mindkettő a megfogási ponttal korrigálva a darab közepére. `tb = tablaBeallitas(tabla, beallitas)`.
- Húzás kezdetekor a tábla rögtön összezár. Elengedés rossz helyen vagy Esc: pontosan az eredeti állapot jön vissza.
- `setPointerCapture`, `touch-action: none`.

**Tapadás**
- Ha van `hely`: a `cel` téglalapot rajzold szaggatott kerettel, a húzott darab képe ugorjon rá. Ha `hely.mozgat` igaz, a `cel.x`-nél (új sávnál a `cel.y`-nál) vastag beszúróvonal is legyen, a többi darab csak elengedéskor csússzon.
- Ha nincs `hely`: a darab az egérrel megy, piros kerettel, mellette az `ok` szövege.
- A tapadás nem ugrál: az előző helyet mindig add vissza a `tapad` `elozo` paraméterében. Más táblára érve `null`.
- Csak a tapadt célt jelöld. Az összes lehetséges helyet ne színezd ki.

**Másik táblára:** a bal oldali kis tábla fölé húzva 0,5 mp után az a tábla nyílik meg. Ha előbb engedik el, a `legjobbHely(terv, id, beallitas, hatarok, ti, csoportok)` dönt, az ötödik paraméter erre a táblára szűkít.

## 5. Várakozó lista
- A táblán kívül, a várakozó oszlop bármely pontján elengedve: `varolistara()`. Az egér számít, nem a darab közepe.
- Várakozóból visszahúzva ugyanaz a `helyek` + `tapad` fut. A régi helye is újra választható, ha közben más nem foglalta el.
- Kattintás a várakozó darabon: „Vissza a táblára” → `legjobbHely()` + `lerak()`. Ha `null`: „Egyik táblára sem fér” és „Új tábla” gomb (`ujTabla`). Ha a gép `allas` értéke `'fekvo'`, álló táblát ne ajánlj.
- Amíg van várakozó, a gépfájl letöltése tiltva: „3 darab még vár”.

## 5/B. Csoport (pl. 4 szálegybefutó fiókelő)
**Kijelölés a várakozóban:** minden darabon jelölőnégyzet. Két kijelölt darabtól megjelenik: „4 darab kijelölve”, és két gomb: **Egymás alá** / **Egymás mellé**. A darabokon sorszám látszik a kijelölés sorrendjében (1, 2, 3, 4), húzással átrendezhető.
```ts
const c = ujCsoport(terv, crypto.randomUUID(), kijeloltIdk, 'alatt') // vagy 'mellett'; szöveg = miért nem lehet
if (typeof c !== 'string' && !csoportEgyezik(c)) // figyelmeztetés, nem tiltás: „A darabok közös oldala nem egyforma”
const lista = helyek(terv, ti, c, beallitas, hatarok, csoportok) // darab-azonosító helyett a csoport
```
- **Irány fekvő táblán nézve:** „Egymás alá”: az 1. van felül. „Egymás mellé”: az 1. van balra. A gombokon kis ábra mutassa, rajta a szálirány vonalaival. Álló táblán a csoport a táblával együtt fordul, ezt a kód intézi.
- A csoport egy kártya a várakozóban, a sorrend és az irány ott módosítható. „Szétbontás” gomb.
- Húzás, `tapad`, `miertNem`, `lerak`, `legjobbHely`: ugyanaz, mint egy darabnál. A `hely.cellak` adja a darabok helyét egyenként, ezeket rajzold a kereten belül.
- A táblán a csoport darabjai közös keretet és sorszámot kapnak. Bármelyiket megfogva az egész csoport mozog. Delete: az egész csoport a várakozóba kerül, és csoport marad (tagonként `varolistara`).
- Csoporttag külön nem forgatható és nem vihető el, előbb szét kell bontani.
- A `csoportok` tömb (`Csoport[]`) az előzményekben és a `sessionStorage`-ban a tervvel együtt legyen. Minden `helyek` és `legjobbHely` hívás kapja meg: így más darab nem kerülhet a tagok közé.
- Ha a csoport sehová nem fér: „Egyben sehová nem fér, kell hozzá új tábla” + „Új tábla”.

## 6. Forgatás és szálirány
- **Nem szálirányos** (`beallitas.forgathato`): húzás közben R billentyű vagy a „Forgatás” gomb átbillenti a `fordulva` értéket. Ha a választott állásban nem fér be, de a másikban igen, a `tapad` azt adja vissza (`hely.fordul`), ilyenkor a húzott képet is fordítsd el.
- **Szálirányos:** nincs Forgatás gomb, az R nem csinál semmit. Fekvő és álló tábla között a darab magától a szállal együtt fordul, ezt a `helyek` intézi.
- Kijelölt darabnál helyben: `forditHelyben()`. Ha szöveget ad vissza, azt írd ki.

## 7. Visszavonás
- Zustand: `{ mult: AnyagTerv[], jelen, jovo: AnyagTerv[] }` anyagonként, legfeljebb 100 lépés. Egy elengedés egy lépés.
- Ctrl/Cmd+Z vissza, Shift+Ctrl/Cmd+Z előre, Delete várakozóba, Esc megszakít. „Eredeti terv”: vissza az optimalizáló tervéhez, ez is visszavonható.

## 8. Tárolás: csak a munkamenetben
- `sessionStorage`, adatbázisba semmi. Kulcs: `szabasterkep:${rendelesId}:${anyagId}:${gepId}`. Érték: `{ motorVerzio, alap, terv, csoportok }`, ahol `alap` az optimalizált terv egyszerű lenyomata (pl. `JSON.stringify` hossza + hash).
- Minden lépés után mentsd, betöltéskor olvasd vissza. Ha a `motorVerzio` vagy az `alap` nem egyezik, dobd el. Olvasás és írás `try/catch`-ben.
- Oldalfrissítést túléli, a lap bezárását nem. Az előzményeket nem kell tárolni.
- Módosított anyagnál látszódjon: „Próba, nincs mentve”. **Módosított tervből most ne lehessen gépfájlt letölteni**, mert a lap bezárása után nem lenne meg, mi alapján vágtak. Ez a mentés bekötésekor oldódik fel.
- Újraoptimalizálás előtt a meglévő kérdés: „A kézi átrendezés elvész. Újraszámoljuk?”

## 9. Élő számok
Minden lépés után: táblák száma és vágáshossz (`elhelyez().vagasM` összege), a különbséggel az optimalizálthoz képest. Amíg van várakozó, a különbség ne látszódjon. Kiürült táblát a `lerak` leveszi, ha senki nem vár.

## 10. Ebben a körben nincs
Két darab cseréje egy mozdulattal, egész sáv húzása, adatbázis-mentés.

## 11. Kész, ha
1. A 8 teszt és a régiek lefutnak, a `tsc` tiszta.
2. Egy darab kitehető a várakozóba, és a régi helyére visszarakva a vágáshossz megint az eredeti.
3. Szálirányos anyagnál (Q-2026-798, H1386) sem húzással, sem R-rel nem fordul el darab. Ugyanott egy fekvő tábláról álló táblára húzva a szál iránya helyes.
4. Nem szálirányosnál (351 FS08) R-rel fordul, és a szűk helyre magától is.
5. Olyan táblára, ahol már 3 forgatás van, negyediket okozó helyre nem tapad, és kiírja az okot.
6. 20 lépés után 20 visszavonás pontosan az eredeti tervet adja.
7. Oldalfrissítés után a módosítás megvan, új lapon nincs.
8. A 12 táblás 351 FS08-on a húzás akadozás nélkül megy.
9. Négy kijelölt fiókelő „Egymás alá” lerakva közvetlenül egymás alatt van a kijelölés sorrendjében, egyben mozgatható, egyben kerül vissza a várakozóba, és a visszavonás egy lépés.
