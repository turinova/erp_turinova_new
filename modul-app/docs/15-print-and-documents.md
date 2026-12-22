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

**Munkalap (A4 HTML print):** 1. lap a vevői példány, 2. lap a műhely példány. A vevői példányon nincs Jelmagyarázat és nincs aláírási hely (Szabta, Élzárta, Ellenőrizte). Ezek a műhely példányon maradnak. A fejléc jobb oldali blokkja mindkét példányon: `MUNKALAP`, alatta a példánycímke, alatta a kiadás sora. Az 1. lapon a címke **VEVŐ PÉLDÁNY**, fekete alap, fehér felirat, `.5mm` keret; a kiadás sorában nincs lapszám. A 2. lapon a címke **MŰHELY PÉLDÁNY**, fehér alap, fekete keret, fekete felirat; a kiadás sorában ott a lapszám. A fejléc magassága 19 mm. A 3. laptól a példányfelirat nincs a fejlécben.

1–2. lap Megrendelő blokk — név, opcionális projektnév, alatta egy sorban `Tel.: … · E-mail: …` az ügyfél tárolt telefonjából és e-mailjéből. Hiányzó mező kimarad; mindkettő üres → a sor elmarad. A 3. laptól a fejlécben nincs elérhetőség. Az 1. lap, a vevői példány mezősora csak **Rendelés** és **Gyártás napja**. A 2. lapon, a műhely példányon megmarad a **Gép** és az **Összes tábla** is.

Anyagonkénti szabáslista: `Tétel | Hossz | Szél | Db | Élzárás | Élanyag | Él (m) | Megjegyzés | Táblán | ✓`. Élanyag csak a kód. Él (m) a tétel kész darabjainak élanyag-igénye ráhagyással, 1 tizedes, jobbra, normál vastagság; két élanyagnál ugyanabban a sorrendben, mint az Élanyag. 0-0 tételnél mindkét cella üres. A számítás az ajánlat élhosszával azonos (`elIgenyM`): kész oldal + oldalanként az élanyag `allowance_mm` értéke. A Megjegyzés a meglévő jelölés, `duplung`, falc, `szétv` és `visszav` mellett a pánthelyet és a szögvágást is tartalmazza, ugyanazzal a szöveggel, mint az ajánlat PDF szabásjegyzékének Egyéb oszlopa. Pánthely: `Pánthelyfúrás 3 db – hosszú oldal (720 mm)`; oldal nélkül `Pánthelyfúrás (3)`. A gépcímke megjegyzése ettől nem változik. Hosszú megjegyzésnél a sor magasabb.

A két összesítő példány és az esetleges külön élzáró lap után, a szabáslisták előtt **Szögvágott panelek** lap következik, ha van ténylegesen vágott szögpanel. Fejléc és lábléc ugyanaz, mint a többi 3. laptól kezdődő lapon. A kártyák tartalma az ajánlat PDF szögvágott paneljeivel azonos: anyagkód, darabszám, jelölés, szabásméret, alak, élzárás, rajz. A rajz fekete-fehér. Egy lapon legfeljebb 4 kártya. Szögpanel nélkül a lap elmarad.

1. lap, a vevői példány: az élzáró összesítő alatt, vagy ha az külön lapra kerül, az anyagösszesítő alatt **Szolgáltatások** tábla, ugyanazzal a címmel és táblastílussal, mint az élzáró összesítő. Oszlopok: **Szolgáltatás** és **Mennyiség**, ár nélkül. **Szabás**: az ajánlat `cutting_length_m` összege, 2 tizedes, ` m`, ha a szabás nettó vagy bruttó nagyobb nullánál. **Élzárás**: az élzáró összesítő kiírt **Kell** métereinek összege, 1 tizedes, ` m`; élzáró sor nélkül a sor elmarad. Utána **Duplungolás** 3 tizedes ` m²`, **Szögvágás** és **Pánthelyfúrás** egész ` db`, ha van ilyen szolgáltatássor. A tizedesjel vessző. Ha nincs megjeleníthető sor, a tábla elmarad. Alatta kétoszlopos fizetési blokk. Balra **Bruttó összesen**: a komplett ajánlat `final_total_gross` végösszege, `hu-HU` egész forint, `Ft`-tal. Jobbra **Előleg**: üres vonal, jobb alul `Ft`, kézi kitöltésre. A műhely példányon a szolgáltatástábla és a fizetési blokk nincs. Alatta kétoszlopos átvételi blokk. Balra **Átvétel**: cégnév, cím, nyitvatartás a `tenant_companies` sorból, nyomtatáskor. Jobbra **Kérdése van?**: telefon, e-mail, weboldal, és **Hivatkozzon a rendelésszámra.** Hiányzó mező kimarad. A web nyomtatott alakja protokoll és `www.` nélkül. A 2. lapon, a műhely példányon ez a blokk nincs.

1. lap anyag-összesítő, vevői példány: `# | Anyag | Tábla mérete | Tábla | m² | Vágáshossz | Panel | Élzárás`. Nincs Lap oszlop és nincs pipa. Tábla = az ajánlat összesítő `boards_charged` értéke (csak teljes táblaként árazott lap). m² = `charged_sqm / waste_multi`, 2 tizedes, tizedesvessző, jobbra, félkövér, adatsorban 7 mm, az Összesen sorban 4,6 mm — ugyanaz a betűméret és vastagság, mint a Tábla oszlop, és ugyanaz a szám, mint az ajánlat Mennyiség oszlopának m² része. Panel a kész darabszám: a lerakott darab, `szétv` sornál a kész darabszám. Élzárás az anyag Kell sorainak kiírt métere összegezve, 1 tizedes, jobbra, félkövér; élzárás nélkül `–`. Alul **Összesen** sor csak 2 vagy több anyagnál: ajánlati tábla db, a soronként kerekített m²-ek összege, vágáshossz, panelek és a kiírt élzárásméterek összege. A fejléc **Összes tábla** a szabásterv fizikai táblaszáma marad.

2. lap anyag-összesítő, műhely példány: `# | Anyag | Tábla mérete | Tábla | m² | Vágáshossz | Lap | Kikészítve | Szabás | Élzárás`. Tábla és m² ugyanaz, mint a vevői lapon: `boards_charged` és `charged_sqm / waste_multi`. A Lap oszlop az anyag szabáslistájának első lapjára mutat, a két példány után. A Darab oszlop nincs. Tábla mérete `mm`-rel. Vágáshossz fejléc a többi oszlopfejléccel azonos (3 mm, félkövér); az érték jobbra, félkövér, 4,6 mm, mint az élzáró **Kell** oszlop (`42,6 m`) — a kiadott snapshot tervéből, `anyagVagasHosszM` (`elhelyez().vagasM` táblánként). Alul **Összesen** sor csak 2 vagy több anyagnál: ajánlati tábla db összege, a kerekített m²-ek összege, és a kiírt anyagonkénti vágáshosszak összege. A sor magassága nem nagyobb a fejlécsorénál.

Tábla fejsor a darabszám után: keretes `vágás` + félkövér érték (`vágás 20,4 m`), ugyanazzal a vékony kerettel, mint a FEKVŐ/ÁLLÓ doboz, betűméret mint a táblaméret. Az érték az adott tábla `elhelyez().vagasM` métere, 1 tizedes; a táblánként kiírt értékek összege az anyag 1. lapi vágáshossza. A fejsor egy sor, magassága nem nő; a `kész` jel a jobb szélen marad.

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
