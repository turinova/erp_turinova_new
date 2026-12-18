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

---

## 2. Turinova vs Korpusz

| Útvonal | Hol | Viselkedés |
|---|---|---|
| **Turinova** (alap) | Szabástérkép | Egy pipeline (lásd §3). Detail / megrendelés-lista → `…/szabas-terkep?gyartasba=1` |
| **Korpusz** | Detail + lista | Mai `AssignProductionDialog` **változatlan** (kötelező Korpusz-vonalkód, terv nélkül). Explicit Korpusz, vagy meglévő `R-B` / korábbi korpusz ág |

`where` ma dialógus-választás — nem külön rendeléstípus. Alapút = Turinova + térkép.

---

## 3. Turinova pipeline (`ordered` → `in_production`)

Dialógus: meglévő **L1c javasló** (gép + nap + várható kész). Nap default **nem ma** — legkorábbi következő munkanap; aznapi = `same_day_override`. Gép előtöltés = topbar gép.

### DB (atomi — együtt siker / együtt bukás)

RPC: `gyartasba_adas_turinova` (`20261083` / guard `20261084`).

1. Mentés, ha dirty (kliens)  
2. Prepare: gyártás nap a planben — **vonalkódot nem oszt** (`deferBarcodeToRpc`)  
3. Atomi RPC:  
   - `p_machine_id` = `plan.machine_id` (különben hiba)  
   - R-B barcode → hiba (Korpusz → klasszikus ablak)  
   - kiadás-snapshot (ha tartalom változott)  
   - quote → `in_production` + dátumok  
   - `rendeles_vonalkod` ugyanebben a tranzakcióban  

Ha a DB-pipeline **bármely** lépése hibázik: **nincs új kiadás-snapshot**, státusz **`ordered` marad**, hibaüzenet a usernek. (Mentés önmagában OK maradhat — az nem kiadás.)

### Best-effort utána (nincs rollback)

4. Munkalap nyomtatás (dátum már megvan → nincs „nincs gyártás napja” confirm)  
5. Kiküldés gépmappába — **kézi gépnél kihagyva**. Hiba / ZIP → `in_production` + **„Nincs gépre küldve”** amíg nincs sikeres `gepre_kuldve_*`

Gomb előfeltétel = mai gépfájl / Kiküldés tiltások (stale, régi motor, cimke élhiba, …); tooltip indoklással.

---

## 4. Topbar primary

| Állapot | Primary |
|---|---|
| `draft` | Nincs Mentés / Gyártásba adás — csak előnézet |
| `ordered`, pipeline-kész | **Gyártásba adás** |
| dirty + menthető | **Mentés** (rövid ideig) |
| `in_production`, van kiadás **és** terv nem módosult | **Munkalap** (újranyomtatás); újra küldés = másodlagos **Kiküldés** |
| `in_production`, nincs kiadás ezen a gépen **vagy** terv módosult | **Újra kiadás** (Mentés → új Kiadás → munkalap → Kiküldés; kézinél nincs Küldés). Confirm: új kiadás, gépfájlok felülíródnak |

**Terv módosult** = `dirty` **VAGY** mentett `tartalom_hash` ≠ utolsó kiadás hash.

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
- Utána best-effort: munkalap → Kiküldés az **új** gépre.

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

Adatmodell alap (`quote_cutting_plans`, kiadások, Újra küldendő), gépfájlnév, munkalap tartalom, vonalkód-szabály, Kész, Átadás, L1c suggest (`37` §3). Korpusz Módosítás dialógus.

---

## 7. Elfogadás

- Turinova `ordered` → térkép → Gyártásba adás (L1c nap) → egy kattintás: kiadás + barcode + munkalap dátummal + (automata) mappa vagy „Nincs gépre küldve” + `in_production`  
- Kézi: nincs mappaírás, nincs téves figyelmeztetés  
- Korpusz: régi dialógus  
- Draft: sem Mentés, sem Gyártásba adás  
- DB-pipeline hiba → nincs új snapshot, `ordered`, látható hiba (teszt)  
- Csak nap módosítás → mentés; gépcsere → szabástérkép `?gep=&ujrakiadas=1` → Újra kiadás RPC  
- Sigma → Módosítás Gabbiani → Mentés → Újra kiadás → rendelés gépe Gabbiani, munkalap Gabbiani, Sigma fájlok törölve **vagy** tartós figyelmeztetés a pontos nevekkel + Töröltem  
