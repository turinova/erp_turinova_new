# 15 — Nyomtatás és dokumentumok

Ebben a domainben a nyomtatott output a product része.

## 1. Alapelv

- A PDF, print nézet, címke nem melléktermék.
- Ugyanúgy design system felület, mint a képernyő.
- Fekete-fehérben is érthetőnek kell maradnia.

## 2. Egy fő stratégia

Minden dokumentumtípusnál dönteni kell:

- **print stylesheet**
- **szerveroldali PDF**

Ne tarts fenn párhuzamosan két elsődleges megoldást ugyanarra a dokumentumtípusra.

## 3. Dokumentumtípusok

Jellemző példák:

- munkalap
- szabásterv
- ajánlat
- szállítólevél
- címke
- számla körüli kimenetek

Mindegyiknél legyen rögzítve:

- elsődleges előállítási mód
- papírméret / formátum
- kötelező mezők
- mit hagyunk le képernyőről nyomtatásban

**Munkalap nyomtatás:** külön ablak; a hívó az `afterprint`-ig vár (tartalék 60 s). Mentés PDF-be a nyomtatóablak címét kapja. A fejléc-logó a nyomtatott lapon legfeljebb 600 px, a lábléc 300 px; az ajánlat-PDF teljes felbontású marad.

**Munkalap (A4 HTML print):** 1. lap a vevői példány, 2. lap a műhely példány. Jelmagyarázat egyik példányon sincs. A vevői példányon nincs aláírási hely (Szabta, Élzárta, Ellenőrizte); ezek a műhely példányon maradnak, a lábléc felett, fix helyen. Az 1–2. lap fejsávja: céglogó | megrendelő neve, és ha eltér a névtől, mellette a munka; alatta a telefon és az e-mail címke nélkül, félkövéren, `·` elválasztóval | vonalkód. Hiányzó elérhetőségi mező kimarad; mindkettő üres → a sor elmarad. A külön `MUNKALAP` felirat és a Megrendelő címke nincs a lapon. Alatta keretes sáv: **Rendelés**, **Gyártás napja**, **Gép**, és a példány cella. Az 1. lapon a cella **VEVŐ PÉLDÁNY**, fekete alap, fehér felirat; alatta a kiadás és a nyomtatás dátuma, lapszám nélkül. A 2. lapon a cella **MŰHELY PÉLDÁNY**, fehér alap; alatta a kiadás, a dátum és a lapszám. Ha nincs gyártási nap (üres, `—` vagy `-`), a vevő példányon dőlt **egyeztetés alatt** áll, a műhely példányon a cella üres, kézzel beírható. A 3. laptól a fejsáv és a példánycella nincs; a fejléc a megrendelő, a rendelés, az anyag, a gép, a kiadás és a lapszám.

Anyagonkénti szabáslista: `Tétel | Hossz | Szél | Db | Élzárás | Élanyag | Él (m) | Megjegyzés | Táblán | ✓`. Az Él (m) oszlop csak akkor jelenik meg, ha az anyag valamelyik tételénél van érték. Élanyag csak a kód, a szögpanel ferde élének kódjával együtt; több kód `·` jellel. Él (m) a tétel kész darabjainak élanyag-igénye ráhagyással, 1 tizedes, jobbra, normál vastagság; több élanyagnál ugyanabban a sorrendben, mint az Élanyag, szintén `·` jellel. Az Élzárás, az Élanyag és az Él (m) nem tördel. 0-0 tételnél a cellák halvány `–` jelet kapnak. A számítás az ajánlat élhosszával azonos (`elIgenyM`): kész oldal + oldalanként az élanyag `allowance_mm` értéke, a ferde élnél a kész átló hossza. Téglalap darabnál az Élzárás a gépcímke kódja (`1-2` = 1 hossz és 2 szél oldal). Ténylegesen vágott szögpanelnél az Élzárás cella: `Szögkártya` — a kész oldalak és a ferde él a Szögvágott panelek lapon vannak, a `hossz-szél` kód a nest téglalapot írná. A gépcímke és a gépfájl `el1` / `el2` adata ettől nem változik. A Megjegyzés a meglévő jelölés, `duplung`, falc, `szétv` és `visszav` mellett a pánthelyet és a szögvágást is tartalmazza, ugyanazzal a szöveggel, mint az ajánlat PDF szabásjegyzékének Egyéb oszlopa. A zárójel előtti rész félkövér. Pánthely: `Pánthelyfúrás 3 db – hosszú oldal (720 mm)`; oldal nélkül `Pánthelyfúrás (3)`. A gépcímke megjegyzése ettől nem változik. Hosszú megjegyzésnél, illetve szögpanel vagy három élanyag miatt a sor magasabb.

A két összesítő példány és az esetleges külön élzáró lap után, a szabáslisták előtt **Szögvágott panelek** lap következik, ha van ténylegesen vágott szögpanel. Fejléc és lábléc ugyanaz, mint a többi 3. laptól kezdődő lapon. A kártyák tartalma az ajánlat PDF szögvágott paneljeivel azonos: anyagkód, darabszám, jelölés, szabásméret, alak, élzárás, rajz. A rajz fekete-fehér. Egy lapon legfeljebb 4 kártya. Szögpanel nélkül a lap elmarad.

1–2. lap alján, fix helyen, egymás mellett: **Szolgáltatások** és a fizetési blokk. A szolgáltatások oszlopai nincsenek fejlécben; a név és a mennyiség ár nélkül. **Szabás**: a lap Vágáshossz összege, ugyanazzal a kerekítéssel, mint az Összesen sor, ha a szabás nettó vagy bruttó nagyobb nullánál. Az ajánlat `cutting_length_m` értéke a sor megjelenését dönti el, a kiírt métert a kiadott terv adja. **Élzárás**: a kiírt **Kell** méterek összege, 1 tizedes, ` m`; élzáró sor nélkül a sor elmarad. Utána **Duplungolás** 3 tizedes ` m²`, **Szögvágás** és **Pánthelyfúrás** egész ` db`, ha van ilyen szolgáltatássor. A tizedesjel vessző. Ha nincs megjeleníthető sor, a szolgáltatástábla elmarad, a fizetés egyedül marad. A fizetés nyugta: **Bruttó összesen** a komplett ajánlat `final_total_gross` végösszege; **Befizetett előleg** az ajánlat élő `quote_payments` összege, void sorok nélkül, levonásként `− X Ft`; nincs befizetés → `0 Ft`. **Fizetendő átvételkor** = bruttó − előleg, kiemelve. Mindkettő `hu-HU` egész forint, `Ft`-tal. Nyomtatáskor olvasódik, a szabásterv snapshotja nem fagyasztja be. Ugyanez a blokk a műhely példányon is megjelenik, az aláírások felett. A vevői példányon alatta két soros átvételi sáv. Első sor **Átvétel:** cégnév, cím, nyitvatartás a `tenant_companies` sorból, nyomtatáskor. Második sor **Kérdése van?** telefon, e-mail, weboldal, és **Hivatkozzon a rendelésszámra.** Hiányzó mező kimarad. A web nyomtatott alakja protokoll és `www.` nélkül. A 2. lapon, a műhely példányon az átvételi sáv nincs.

1. lap anyag-összesítő, vevői példány: `# | Anyag / élzáró | Tábla (mm) | Tábla | m² | Vágáshossz | Panel | Élzárás`. Minden anyag sora alatt, behúzva, az anyag saját élzárói: `└` és az élzáró neve, a Kell az Élzárás oszlopban. Nincs Lap oszlop és nincs pipa. Tábla = az ajánlat összesítő `boards_charged` értéke (csak teljes táblaként árazott lap). Ha ez `0`, mert az anyag m²-re van árazva, a cella `–`, nem `0`. Az Összesen sor ettől nem változik. m² = `charged_sqm / waste_multi`, 2 tizedes, tizedesvessző, jobbra, félkövér — ugyanaz a szám, mint az ajánlat Mennyiség oszlopának m² része. Ha a kerekített m² `0,00` (a tábla teljes táblaként van árazva, nincs m²-es rész), a cella `–`, nem `0,00`. A méret `mm` nélkül. Panel a kész darabszám: a lerakott darab, `szétv` sornál a kész darabszám. Élzárás az anyag Kell sorainak kiírt métere összegezve, 1 tizedes, jobbra, félkövér; élzárás nélkül `–`. Alul **Összesen** sor csak 2 vagy több anyagnál: ajánlati tábla db, a soronként kerekített m²-ek összege (ha mindegyik `0,00`, itt is `–`), vágáshossz, panelek és a kiírt élzárásméterek összege.

2. lap anyag-összesítő, műhely példány: `# | Anyag / élzáró | Tábla (mm) | Tábla | m² | Vágáshossz | Lap | Kikészítve | Szabás | Élzárás`. Az anyag sora alatt a saját élzárói: jel és név, a Kell, és saját Kikészítve jelölőnégyzet. Tábla és m² ugyanaz, mint a vevői lapon: `boards_charged` és `charged_sqm / waste_multi`; `boards_charged` `0` helyett `–`, kerekített `0,00` helyett `–`. A Lap oszlop az anyag szabáslistájának első lapjára mutat, a két példány után. A Darab oszlop nincs. Vágáshossz a kiadott snapshot tervéből, `anyagVagasHosszM` (`elhelyez().vagasM` táblánként). Alul **Összesen** sor csak 2 vagy több anyagnál: ajánlati tábla db összege, a kerekített m²-ek összege, és a kiírt anyagonkénti vágáshosszak összege.

Ha a csoportosított tábla a becsült magasság miatt nem fér el, a sorok sűrűbbek. Ha így sem fér el, vagy egy élzáró anyagneve egyik anyaggal sem egyezik, az élzárók a régi módon külön **Élzáró összesítő** lapra kerülnek, és az 1–2. lapon csak az anyagsorok maradnak.

Szabáslista anyagfej: a név, jobbra `N tábla`. Alatta egy sor: méret `mm`-rel, szélezés, szálirány. Kiemelés csak a fekete címke: `SZÁLIRÁNYOS`, a 20 mm-től eltérő szélezés, és a szélezés nélküli tábla.

Tábla fejsor: `1. tábla (1/2)`, keretes `FEKVŐ TÁBLA` / `ÁLLÓ TÁBLA`, méret, `·`, keretes `vágás` + félkövér érték (`vágás 20,4 m`). A száljelzés és a darabszám nincs a sorban. Az érték az adott tábla `elhelyez().vagasM` métere, 1 tizedes; a táblánként kiírt értékek összege az anyag 1. lapi vágáshossza. A fejsor egy sor; a `Kész` jel a jobb szélen marad.

Szálirányos anyagnál (`beallitas.forgathato === false`) a szabástérkép minden darabján halvány erezetvonalak futnak a szálirány mentén: fekvő táblán vízszintes, álló táblán függőleges. Vonal: `#bdbdbd`, 0,1 mm, 1,6 mm-enként, a darab keretétől 0,4 mm-re beljebb. A feliratok fehér körvonalat kapnak, hogy a vonalak mellett is olvashatók maradjanak. Nem szálirányos anyagon nincs erezet.

## 4. Print nézet szabály

Nyomtatásban ne jelenjen meg:

- sidebar
- topbar
- toast
- gombok
- felesleges interaktív UI

Csak a dokumentumhoz kellő információ maradjon.

## 5. Státuszok és színek

- Szín soha nem lehet az egyetlen jelentéshordozó
- Nyomtatásban a státusz legyen szövegesen is világos
- Fekete-fehér nyomtatásban is értelmezhető maradjon

## 6. Címkék

Ha van címkenyomtatás:

- külön formátum specifikáció kell
- méret, margó, vonalkód elhelyezés, betűméret legyen fixen definiálva

### 6a. Termék címke (33×25 mm) — v5 (Zebra Browser Print + policy)

Zárolt döntések:

- **Nyomtatás primary:** Zebra **Browser Print** → nyers **ZPL** (`lib/labels/zpl.ts` + `browser-print-client.ts`). A vonalkódot a **ZD220 firmware** rajzolja (`^BEN` EAN-13 / `^BCN` CODE128), nem Chrome raster.
- **Barcode policy (`print-policy.ts`):** 33×25-ön csak **EAN-13** vagy **rövid CODE128** (`^BY2` scannelhető). Hosszú gyártói (pl. `DT-CZ…`) → **belső EAN** kötelező; ha nincs → print **tiltva** (vagy vonalkód mező ki).
- **ZPL layout:** fix %-zónák (`packLabel33x25`) — név 28 / SKU 18 / ár 22 / kód 32. Kikapcsolt mező = **üres sáv** (többi nem nő) → egységes pozíció. SKU+ár **1 sor**, név **max 2**. Kivétel: „Csak kód” max barcode.
- **Név limit:** címke dialógus + ZPL **`LABEL_NAME_MAX_CHARS = 36`**. Packer: `fitTextToFbLines` + `FB_CHAR_WIDTH_FACTOR=0.62` → max **2 sor**, soha nem folyik SKU-ra (ellipsis). Törzsadat név maradhat 200.
- **203 dpi:** `^PW264` / `^LL200` / `^LH0,0`; modul **`^BY2`**. EAN / CODE128: `^FO` = **látható sávok** bal széle (quiet kívül); sávközép = `ZPL_LABEL_CENTER_X` = `^FB` szövegtengely.
- **Szöveg:** `^FB…,C` a tartalomdobozban; `^A0` width = height (1:1 — condensed elcsúsztatta a középre igazítást); `^MD11` default.
- **EAN `^FD`:** pontosan **12 digit**; érvényes belső EAN default.
- **Előnézet:** ugyanaz a ZPL → PNG (`@zebrash/browser`, 8 dpmm native + **3×** smooth upscale a képernyőre; self-host font `/fonts/zebrash/`). Offset (`^LS`/`^LT`) a previewban is. Renderer fail → HTML sheet fallback. **HTML nyomtatás** csak fallback.
- **Illesztés:** `tenant_label_print_settings` → `^LS` / `^LT`. Bal clip → negatív X (tartalom jobbra).
- **Gép / USB:** Browser Print + default ZD220; HTTPS `9101/ssl_support`; media kalibráció. **Minden nyomtatás előtt re-probe**; tab focus / visibility → re-probe; hibaállapotnál **Újracsatlakozás**; USB kihúzás → clerk-facing hiba (`mapBrowserPrintError`).
- Preview + print truth: `generateLabelZpl` → `zpl-preview.ts` / Browser Print `write`.

### 6b. Vonalkód lap (A4) — irodai nyomtató

Külön feature a 33×25 ZPL-től — lásd [`49-vonalkod-lap.md`](49-vonalkod-lap.md).

- **Primary:** kliens **PDF** (`pdf-lib` + JsBarcode), nem Browser Print / ZPL.
- **Előnézet:** ugyanaz a PDF → PNG (`pdf.js` a `/public/pdfjs/`-ből, webpackIgnore — Next nem bundle-eli) — print truth.
- **Cella layout:** `layout.ts` + `barcode-render.ts` — quiet zone, integer modul, barH floor; per-cell név/ár/`Ft/{egység}` (címke modal UX); **nincs HRI**.
- **Policy:** `lib/a4-barcode-sheets/print-policy.ts` — cellaszélesség szerinti fit; **ne** hívd vakon a 33×25 `resolvePrintableBarcode` blocked eredményét.
- **Kódpreferencia:** érvényes belső EAN-13, ha van (ugyanaz a szellem, mint a címkén).
- **Nyomtatás:** irodai nyomtató, **tényleges méret / 100%**; soft margin miatt default ~5 mm.

## 7. PDF kontra HTML print

Ajánlott szemlélet:

- egyszerű listák / részletek -> HTML print is elég lehet
- hivatalos, stabil tördelést igénylő dokumentum -> szerveroldali PDF

## 8. DoD

Egy dokumentum csak akkor kész, ha:

- nyomtatva olvasható
- fekete-fehérben is érthető
- nincs rajta felesleges app chrome
- tartalmazza a domainileg szükséges azonosítókat
