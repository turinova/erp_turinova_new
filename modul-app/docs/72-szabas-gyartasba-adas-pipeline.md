# 72 — Szabástérkép: egy gombos Gyártásba adás (Turinova)

**Kapcsolat:** [37](37-lapszabaszat-quote-workflow.md) státuszok · [23](23-lapszabaszat-addon.md)  
**UI:** `/ajanlatok/[id]/szabas-terkep`  
**Zárolt UX:** egy primary / képernyő ([03](03-ux-certainty-first.md))

---

## 0. Egy mondat

> A user egy döntést hoz: „ezt X gépen, Y napon vágjuk”. **Kiadás** (snapshot) és **Kiküldés** (gépmappa) a háttérben fut; nem külön fő gomb.

---

## 1. Előfeltétel

`panelsStale` + mentési zsákutca javítva: friss **optimize** mentés nem bukik `PANELS_STALE`-en; sikeres opti után a stale flag törlődik. Manual mentés stale mellett továbbra is tiltott.

Ha a tételek tényleg változtak: a sávban és a primary helyén **Optimalizálás újra**. Megerősítés: „A kézi módosítások elvesznek. Újraszámolod a jelenlegi tételekre?” Utána új terv készül a jelenlegi panelekre. A korábbi kiadás megmarad. `in_production` után a következő lépés az **Újra kiadás**; `ordered` státuszban a **Gyártásba adás**.

---

## 2. Turinova vs Korpusz

| Útvonal | Hol | Viselkedés |
|---|---|---|
| **Turinova** (alap) | Szabástérkép | Egy pipeline (lásd §3). Detail / megrendelés-lista → `…/szabas-terkep?gyartasba=1` |
| **Korpusz** | Detail + lista | Mai `AssignProductionDialog` **változatlan** (kötelező Korpusz-vonalkód, terv nélkül). Explicit Korpusz, vagy meglévő `R-B` / korábbi korpusz ág |

`where` ma dialógus-választás — nem külön rendeléstípus. Alapút = Turinova + térkép.

---

## 3. Turinova pipeline (`ordered` → `in_production`)

Dialógus: meglévő **L1c javasló** (nap + várható kész). Nap default **nem ma** — legkorábbi következő munkanap; aznapi = `same_day_override`. Gép előtöltés = topbar gép. Az L1c a gépet megnyitáskor nem írja felül; ha más gépet javasol, a sávban **Javaslat: {gép}** és **Javaslat átvétele**. **Új javaslat** továbbra is átállíthatja a gépet.

### DB (atomi — együtt siker / együtt bukás)

RPC: `gyartasba_adas_turinova` (`20261083` / guard `20261084`).

1. Mentés, ha dirty **és** a dialógus gépe a képernyő gépe. Ha a dialógus másik gépet választ: a képernyő piszkos terve nem mentődik a másik gépre. Látható figyelmeztetés: „A(z) {képernyő gépe} terven nem mentett módosítás van — ez nem kerül a(z) {dialógus gépe} kiadásába.” Folytatás csak megerősítéssel; a képernyő módosítása a saját gépén megmarad, a frissítés sem dobja el és nem menti a másik gépre. A kiadás a másik gép már mentett tervére és annak verziójára megy. Nincs mentett terv: „Nincs mentett terv ehhez a géphez.”  
2. Prepare: a mentett terv `panels_fingerprint` egyezzen a mostani tételek fingerprintjével. Eltérésnél nincs kiadás: „A(z) {gép} terve elavult — nyisd meg és optimalizáld újra.” Utána gyártás nap a planben — **vonalkódot nem oszt** (`deferBarcodeToRpc`)  
3. Atomi RPC:  
   - `p_machine_id` = `plan.machine_id` (különben hiba)  
   - R-B barcode → hiba (Korpusz → klasszikus ablak)  
   - kiadás-snapshot (ha tartalom változott)  
   - quote → `in_production` + dátumok  
   - `rendeles_vonalkod` ugyanebben a tranzakcióban  

Ha a DB-pipeline **bármely** lépése hibázik: **nincs új kiadás-snapshot**, státusz **`ordered` marad**, hibaüzenet a usernek. (Mentés önmagában OK maradhat — az nem kiadás.)

### Best-effort utána (nincs rollback)

4. Kiküldés a **kiadott gép** mappájába — **kézi gépnél kihagyva**. A mappaengedély a kattintáskor, sorban indul (program, majd lista). A programok és a listák legfeljebb 5-ösével íródnak; a lista csak akkor, ha minden program visszaolvasása sikerült. Eltérő létező fájlnál egy fájl sem íródik ki. Hiba / ZIP → `in_production` + **„Nincs gépre küldve”** amíg nincs sikeres `gepre_kuldve_*`  
5. Munkalap nyomtatás (dátum már megvan → nincs „nincs gyártás napja” confirm)

Prepare: a fingerprint-ellenőrzéshez a mostani tételeket mindig beolvassa. Ha a plan már embedelt, utána csak a gyártás napját írja be. A DB hívás fetch (`/api/quotes/cutting-plan`), nem Server Action — a lap nem frissül a mappaírás közben. Sikeres gyártásba adás után **egy** `router.refresh()` a dialógus `onSuccess`-ében; a pipeline maga nem frissít másodszor. A képernyő gépe a sikeres kiadás után vált a dialógus gépére, nem előtte.

Kézi gépnél a mappa-handle betöltése és az engedélykérés kimarad. A mappaengedély / fájlírás időkorlátos, ha a JS szál még fut: lekérdezés 3 s, engedélykérés 60 s, egy fájlművelet 15 s. Időtúllépés után ZIP tartalék, üzenet: „A gép mappája nem érhető el”. Ha a renderer szál maga akad el a File System Access hívásban, az időzítő sem fut — ez a korlát ezt nem oldja.

Gépváltáskor a folyamatban lévő optimalizálás megszakad; elavult válasz nem kerül a vászonra és nem mentődik az új gép tervére.

Gomb előfeltétel = mai gépfájl / Kiküldés tiltások (stale, régi motor, cimke élhiba, …); tooltip indoklással.

---

## 4. Topbar primary

| Állapot | Primary |
|---|---|
| `draft` | Nincs Mentés / Gyártásba adás — csak előnézet |
| `ordered`, pipeline-kész | **Gyártásba adás** |
| dirty + menthető | **Mentés** (rövid ideig) |
| `in_production`, van kiadás **és** terv nem módosult | **Munkalap** (újranyomtatás); újra küldés = másodlagos **Kiküldés** |
| `in_production`, nincs kiadás ezen a gépen **vagy** terv módosult | **Újra kiadás** (Mentés → új Kiadás → Kiküldés → munkalap; kézinél nincs Küldés). Confirm: új kiadás, gépfájlok felülíródnak |

**Terv módosult** = `dirty` **VAGY** mentett `tartalom_hash` ≠ utolsó kiadás hash.

A primary forrása a `load.latestKiadas` (`kiadas` + `tartalomHash`): az adott gép tervéhez tartozó kiadástábla legnagyobb `kiadas` sora. A `listKiadas` ettől függetlenül, a load-dal párhuzamosan fut, és csak a kiadástörténethez kell. Amíg a kiadásinfó `loading`, `in_production` primary **Munkalap**, tiltva. `needsUjraKiadas` csak `ready` mellett lehet igaz. Olvasási hiba: látható üzenet + **Újrapróbálás**, nem **Újra kiadás**.

Azonos `tartalom_hash` esetén a `gyartasba_adas_turinova` nem készít új kiadássort (`uj = false`). Ha közben a rendelés mentett gépe ugyanaz marad, a mappaírás kimarad. Gépváltáskor az RPC akkor is lefut, ha az új gép terve egyezik a saját utolsó kiadásával, mert a rendelés gépét ez állítja.

**Topbar default gép:** `production_machine_id` → különben a legnagyobb `kiadas`-ú mentett terv gépe → lista első.

### ⋯ menü

Mentés (ha nem primary) · Újraküldés (ugyanaz a kiadás) · ZIP · Munkalap.  
Külön **Kiadás** / **Kiküldés** gomb **nincs** a topbaron.

---

## 5. Átütemezés (`in_production`) — változat A

**Módosítás** dialógus (Turinova):

| Változás | Viselkedés |
|---|---|
| Csak nap / várható kész | Mentés a mai `assignQuoteProduction`-nel; munkalap újranyomtatható |
| Gép változott | **Nem ment** önmagában. Átirányít: `/szabas-terkep?gep={új gép id}&ujrakiadas=1` (+ opcionális `&datum=YYYY-MM-DD`, ha a nap is változott). **Nem** `?gyartasba=1`. |

**Újra kiadás** (topbar primary vagy `ujrakiadas=1` confirm):

- Mindig a `gyartasba_adas_turinova` RPC-n megy (új gép + meglévő / módosított `production_date` → újraszámolt `planned_ready_date`), hogy a `production_machine_id` is frissüljön.
- R-B (Korpusz) továbbra is tiltva — klasszikus ablak.
- Utána best-effort: Kiküldés az **új** gépre → munkalap.

**Plan sor mezők** (`quote_cutting_plans`):

- `gepre_kuldve_machine_id` — a név mellett (melyik gép kapta a fájlokat)
- `gepre_kuldve_files` — a kiküldött fájlok pontos nevei + role (`program` / `list`)
- `gepre_torles_pending_*` — ha a régi gép fájljait nem sikerült törölni

**Régi gép fájljai** (gépváltás utáni Újra kiadás):

- Nem előtag / minta alapján — **pontosan** azok a fájlnevek, amelyek az előző gép utolsó sikeres kiküldéséből származnak (`gepre_kuldve_files`, vagy a `gepre_kuldve_kiadas` snapshotból újraszámolva).
- Ha a régi gép mappája elérhető: best-effort `removeFile`.
- Ha a mappa nincs / engedély hiányzik / bármely törlés bukik: **tartós figyelmeztetés** a fájlnevekkel (szabástérkép + megrendelés infó), nyugtázás: **Töröltem**.

---

## 6. Nem változik

Adatmodell alap (`quote_cutting_plans`, kiadások, Újra küldendő), gépfájlnév, vonalkód-szabály, Kész, Átadás, L1c suggest (`37` §3). Korpusz Módosítás dialógus. Munkalap 1–2. lap: fejsávban a telefon és az e-mail címke nélkül; csoportosított anyag- és élzárótábla; alul szolgáltatások és fizetendő átvételkor ([15](15-print-and-documents.md)).

---

## 7. Sebességmérés (baseline)

Confirm → mappa: a konzol `[gyartasba-perf]` és `window.__turinovaLastGyartasbaPerf`.

| Mark | Jelentés |
|---|---|
| `t0_confirm` | Pipeline indul (dialógus Gyártásba adás) |
| `t1_save` | Mentés kész / nem dirty |
| `t2_db` | DB pipeline vissza (fetch) |
| `t3_list` | Kiadás sor a válaszból (nincs külön lista roundtrip) |
| `t4_export` | Gépfájlok legenerálva (FSA előtt) |
| `t5_folder` | Mappaírás / ZIP / kihagyás kész |
| `t6_print` | Munkalap hívás kész |
| `t7_toast` | Siker toast előtt |
| `t8_done` | Pipeline finally |

Származtatott: `untilFolderMs` = t4−t0 (fájlok készen, mappaírás előtt); `folderOnlyMs` = t5−t4; `totalMs` = t7−t0.

Mérés: production build, 3 futás medián. Fixture: S/M/L helyi mappa + M a **gép share**-en. `next dev` nem baseline.

Cél (javaslat, mérés után zárolható): M helyi teljes < 4 s; M-share teljes < 6 s.

---

## 8. Főszál-mérés (Chrome fagyás)

A szabástérkép 200 ms fölötti longtask / long-animation-frame eseményt a konzolra írja: `[fagyas]`. Ugyanez a `localStorage` `turinova-fagyas-log` gyűrűben, utolsó 50. Olvasás: `window.__turinovaFagyasLog()`. Gépváltás ideje: konzol `[fagyas-valtas]` (`terv_betoltve`, `elso_rajz_kesz` ms a váltástól).

A mérés a teljes böngészőfagyást csak akkor rögzíti, ha a szál újra fut. A gyökérok továbbra is a naplóból derül ki, nem ebből a listából előre.

Munkalap nyomtatás: külön ablak, `afterprint` vagy 60 s. A címzár csak a `<title>` elemet figyeli. A nyomtatott logó kisebb (fejléc 600 px, lábléc 300 px); az ajánlat-PDF logója változatlan. Ismétlődő data URL a nyomtatási HTML-ben egy blob címre megy.

A bal sáv táblabélyege akkor rajzol, ha a sor a nézet közelébe kerül. A gyártási sor anyagonként egyszer készül.

---

## 9. Elfogadás

- Turinova `ordered` → térkép → Gyártásba adás (L1c nap) → egy kattintás: kiadás + barcode + munkalap dátummal + (automata) mappa vagy „Nincs gépre küldve” + `in_production`. A dialógus gépe a topbar gépe; rövid munka L1c javaslata (pl. Gyuri) a selectet nem írja felül.  
- Kézi: nincs mappaírás, nincs téves figyelmeztetés  
- Korpusz: régi dialógus  
- Draft: sem Mentés, sem Gyártásba adás  
- DB-pipeline hiba → nincs új snapshot, `ordered`, látható hiba (teszt)  
- Csak nap módosítás → mentés; gépcsere → szabástérkép `?gep=&ujrakiadas=1` → Újra kiadás RPC  
- Sigma → Módosítás Gabbiani → Mentés → Újra kiadás → rendelés gépe Gabbiani, munkalap Gabbiani, Sigma fájlok törölve **vagy** tartós figyelmeztetés a pontos nevekkel + Töröltem  
