# 66 — NAV számla- és pénztárgép-lekérdezés (offline)

**Státusz:** offline scriptek + **P0 UI** (`/beallitasok/nav`, `/penzugy/forgalom`, `/penzugy/bejovo`, cron `/api/cron/nav-sync`, migrációk `20261035_…`, `20261036_nav_inbound_digests.sql`).  
**Adózó (offline példa):** `11421386` (HIRÖS-ABLAK Kft.). Technikai user login: `qp3qxvxmmdtna0v`.  
**Kapcsolat:** termék számlázás [36](36-szamlazas-workflow.md) · pénzügy [44](44-penzugy-finance.md) · bejövő AP backlog [48](48-nav-inbound-ap.md) · POS nem adóügyi pénztárgép [29](29-pos-workflow.md).  
**Adat:** repo gyökér `nav-exports/` — **gitignored** (`.gitignore`). Tenant titkok: `tenant_nav_settings`. Jelszó és aláírókulcs **nincs** ebben a doksiban.

**Pillanatkép:** 2026-12-01.

---

## 0. Egy mondat

> Három külön NAV feed: kimenő számla, bejövő számla (mindkettő Online Számla v3), és a pénztárgép naplója (OPG / OPF). P0: kimenő digest + OPG → `/penzugy/forgalom` — két nézet: **Bejött = KP+kártya** (default) és **Árbevétel = számla nettó** (átutalásos is). Bejövő AP: [48](48-nav-inbound-ap.md). Offline dump: `nav-exports/_work`.

A [36](36-szamlazas-workflow.md) a **Számlázz.hu Agent** (mi állítjuk ki a számlát). Ez a doksi a **NAV-ból visszaolvasott** másolat: minden kiállított és befogadott számla, plusz a bolti nyugta.

---

## 1. Hol van az adat

| Mappa | Irány | Lefedettség (2026-12-01) |
|---|---|---|
| `nav-exports/2024-outbound/` | kimenő számla | teljes 2024 |
| `nav-exports/2025-outbound/` | kimenő számla | teljes 2025 |
| `nav-exports/2026-outbound/` | kimenő számla | 2026-01-06 → 2026-12-01, **4548** számla, 0 hiba |
| `nav-exports/2024-inbound/` … `2026-inbound/` | bejövő számla | 2026-os frissítve 2026-11-26-ig (2072 digest) |
| `nav-exports/_work/opg/A00805499/` | pénztárgép napló | sorszám 14224–14270, legkorábbi állomány **2026-11-16 21:22** |
| `nav-exports/_work/2026-outbound-november/` | kimenő riport | 2026 november: 426 számla, 52,6 M Ft nettó |
| `nav-exports/_work/opg/nyugtak_utolso_10_nap.csv` | nyugta összesítő | 2026-11-22 → 2026-12-01 |

Számlánként: `*.xml` (tételek), `*.meta.json` (digest), `_index.json`, `_summary.json`.

---

## 2. Hitelesítés

Mindkét API ugyanazt a technikai usert használja. Env (a script indulásakor kötelező):

| Változó | Szerep |
|---|---|
| `NAV_LOGIN` | technikai user login |
| `NAV_PASSWORD` | jelszó (a kérésbe SHA-512 hex, nagybetű) |
| `NAV_SIGN_KEY` | aláírókulcs |
| `NAV_TAX_NUMBER` | `11421386` |
| `NAV_EXPORT_ROOT` | `nav-exports` abszolút útvonal |

Aláírás (mindkét API): `SHA3-512( requestId + YYYYMMDDHHMMSS + signKey )`, nagybetűs hex. A timestamp másodperce egyezzen az XML `timestamp` mezővel.

A jelszót és a kulcsot a korábbi chat futtatta env-ből. Új chatben **ne** kerüljenek doksiba vagy commitba. Ha nincs env, a felhasználótól kell kérni, vagy a már használt technikai user kulcsát újrageneráltatni az Online Számlában (a régi kulcs akkor érvénytelen).

---

## 3. Kimenő és bejövő számla — Online Számla v3

**Base:** `https://api.onlineszamla.nav.gov.hu/invoiceService/v3`  
**Script:** `nav-exports/_work/export_outbound.py` · `export_inbound.py`  
**Hívás:** sima XML POST, `Content-Type: application/xml`. Nem SOAP.

| Lépés | Művelet | Mit csinál |
|---|---|---|
| 1 | `queryInvoiceDigest` | heti ablak (`invoiceIssueDate` dateFrom–dateTo, max ~7 nap), lapozás 100-as oldal |
| 2 | dedup | kulcs: `(invoiceNumber, batchIndex)` |
| 3 | `queryInvoiceData` | base64 `invoiceData`, ha `compressedContentIndicator` akkor zlib |
| 4 | mentés | meglévő nem üres XML → `skipped` |

Irány a kérésben: `invoiceDirection` = `OUTBOUND` vagy `INBOUND`. A digest összege HUF-ban jön (`invoiceNetAmountHUF`, `invoiceVatAmountHUF`), akkor is, ha a számla devizája EUR (2026 kimenőben 12 EUR volt).

```bash
cd nav-exports
export NAV_LOGIN=… NAV_PASSWORD=… NAV_SIGN_KEY=… NAV_TAX_NUMBER=11421386
export NAV_EXPORT_ROOT="$PWD"
python3 _work/export_outbound.py 2026
python3 _work/export_inbound.py 2026
```

A script az évet a mai napig húzza, a meglévő XML-t kihagyja. 2026 kimenő frissítés 2026-12-01: digest 4548, új XML 583, skip 3965, fail 0. Előtte a dump 2026-10-20-nál állt.

**2026 november kimenő** (`_work/build_outbound_nov_report.py` → `_work/2026-outbound-november/RIPORT.md`):

| | 2024-11 | 2025-11 | 2026-11 |
|---|---:|---:|---:|
| Számlák | 508 | 460 | 426 |
| Nettó | 43,9 M Ft | 45,2 M Ft | 52,6 M Ft |

Magán (nincs vevő adószám) 2026-11: 16% nettó. Sorozat: `HIP7-SZ` 417 db / 52,5 M, `E-HRSBL` 9 db. Művelet: CREATE 422, STORNO 4.

Bejövő táblás audit (külön, nem ez a feed része): `_work/build_tablas_2026.py`, leírás `_work/2026-tablas/ELEMZES.md`. Termékötlet: [48](48-nav-inbound-ap.md).

---

## 4. Pénztárgép napló — OPG / OPF

**Külön szolgáltatás**, nem az Online Számla invoice API.  
**Base:** `https://api-onlinepenztargep.nav.gov.hu/queryCashRegisterFile/v1`  
**Spec:** [nav-gov-hu/Online-Cash-Register-Logfile](https://github.com/nav-gov-hu/Online-Cash-Register-Logfile) (OPF v1.3).  
**Script:** `nav-exports/_work/export_opg.py`  
**Hívás:** SOAP 1.2, `Content-Type: application/soap+xml`. A válasz MTOM multipart: a napló ZIP a `cid:` mellékletben, nem az XML törzsben.

### Jogosultság

A számlás technikai user **nem** lát pénztárgépet, amíg az Online Számla / NAV Felhasználókezelőben nincs bepipálva:

**„OPG napló lekérdezés”** (NAV közleményben: „OPG-napló-lekérdezés”).

Útvonal, csak elsődleges felhasználó: [onlineszamla.nav.gov.hu](https://onlineszamla.nav.gov.hu) vagy [uam.nav.gov.hu](https://uam.nav.gov.hu) → **Felhasználók** → `qp3qxvxmmdtna0v` → Részletek → Módosítás → Jogosultságok módosítása. A számlás pipák maradjanak.

Ellenőrzés 2026-12-01: előtte `funcCode=ERROR`, `errorCode=FORBIDDEN`, üzenet „Jogosultság szükséges!”. 16:20 után `funcCode=OK`.

### Gépek és ablak

`queryCashRegisterStatus` **AP lista nélkül** visszaadja az adózó összes gépét.

| | |
|---|---|
| Gép | **A00805499** (Jota M30, egyetlen gép a státuszban) |
| Elérhető sorszám 2026-12-01 | 14224 – 14270 |
| Legkorábbi állomány | 2026-11-16 21:22 |

A NAV **nem dátumra** szűr. A státusz `minAvailableFileNumber` a legkorábbi még kiadható állomány. A spec szerint induláskor ez ~14 nap, és az időszak változhat. 2026-12-01-én a gyakorlatban november 16. a padló: november eleje és október **nem** kérhető le. Régebbi napló a pénztárgépen / forgalmazónál van, vagy NAV PTGADAT-kérésből.

### PTGADAT backfill (éves árbevétel)

A Pénztárgép Portál **PTGADAT** Excelje **napi zárás** (AP, zárás sorszám, dátum, nyugta db, napi bruttó) — nincs KP/kártya, nincs tételes `NYN`.

**Duplikációmentes szabály:** a már syncelt tételes `nav_opg_receipts` napok nyernek. Csak a cutoff **előtti** Budapest-napok mennek be 1 szintetikus sorral / zárás (`receipt_no = PTGADAT-Z{n}`, `pay_cash`/`pay_card` = 0). Árbevétel nézet: `sum_gross÷1,27` így is helyes; Bejött KP/kártya a seedelt napokra nem bontott.

```bash
python3 modul-app/scripts/generate-ptgadat-opg-seed.py \
  --xlsx nav-exports/_work/11421386_A00805499_2026_1_12_0000096839.xlsx \
  --opg-csv /path/to/nav_opg_receipts_rows.csv \
  --out nav-exports/_work/seed_ptgadat_opg_2026.sql
# majd futtasd a SQL-t a tenant Supabase-én (SQL editor / psql)
```

2026 seed (A00805499): cutoff **2026-11-17**, **255** nap, **231 790 274** Ft bruttó; overlap napok kihagyva.

### Állomány szerkezete

A melléklet ZIP, benne P7B (aláírt). Az XML a `<?xml` és a `</ROWS>` között van (`http://schemas.nav.gov.hu/OPGN/2.0`).

Nyugta rekord: **`NYN`**.

| Mező | Jelentés |
|---|---|
| `DTS` | kiállítás (időzónával) |
| `NSZ` | nyugtaszám, pl. `3795/00067` |
| `SUM` | bruttó végösszeg, Ft |
| `DRC/FE1` | készpénz |
| `DRC/FE2` | bankkártya |
| `CNC` | `0` = érvényes, egyéb = sztornó / törölt |
| `ITL/NA` | tételnév (nálunk gyakran `EGYÉB`) |

`NFN` napi zárás, `PJN` pénzmozgás-zárás. A zárás szövege több napot foghat össze („TÓL … IG …”), ezért a napi árbevétel a `NYN` sorokból jön, nem az `NFN` összeg ismételt összeadásából.

**Utolsó 10 nap** (2026-11-22 … 2026-12-01), érvényes nyugták, bruttó Ft. November 22. és 29. vasárnap, nincs nyugta. December 1. a lekérdezés napja, a nap még nyitva volt.

| Nap | Db | Összeg | Készpénz | Kártya |
|---|---:|---:|---:|---:|
| 11-23 | 52 | 507 380 | 237 620 | 269 760 |
| 11-24 | 56 | 1 667 775 | 1 092 695 | 575 080 |
| 11-25 | 53 | 538 010 | 286 120 | 251 890 |
| 11-26 | 69 | 636 970 | 215 360 | 421 610 |
| 11-27 | 80 | 2 040 105 | 1 416 215 | 623 890 |
| 11-28 | 65 | 1 673 435 | 782 515 | 890 920 |
| 11-30 | 71 | 1 540 255 | 810 940 | 729 315 |
| 12-01 | 24 | 208 055 | 102 360 | 105 695 |
| **Összesen** | **470** | **8 811 985** | **4 943 825** | **3 868 160** |

```bash
python3 nav-exports/_work/export_opg.py
```

A script státuszt kér, a `min`…`max` sorszámot párosával tölti, XML-t ment, majd az utolsó 10 naptári nap nyugtáit CSV-be írja.

### Napi megőrzés

A NAV ablaka rövid. Ha minden nap (zárás után, vagy másnap reggel) lefut a letöltés és a fájl megmarad nálunk, a történet folyamatos. 14 napnál hosszabb kimaradás az API-ból nem pótolható. A zárás pillanatában a napi állomány gyakran még nincs fent; a 14 napos ablak a puffer.

**Sync viselkedés:** a már letöltött OPG fájlsorszámokat kihagyjuk, **kivéve a `maxAvailableFileNumber` (legfrissebb) állományt** — azt minden sync újra kéri. Ha a `content_sha` nem változott, a nyugtákat nem írjuk újra; ha igen (napközbeni bővülés), upsert. Így a „Frissítés most” napközben is tud új bolti nyugtát hozni, amint a NAV kiadja.

---

## 5. Mit jelent az árbevétel, ha a kettőt összeadjuk

Kimenő számla nettó + pénztárgép nyugta bruttó **nem** adható össze nyersen.

- A számla nettó árbevétel (sztornó és módosító előjelesen benne van).
- A nyugta `SUM` bruttó, ahogy a gép rögzíti.
- Ugyanaz az eladás nem lehet egyszer nyugta és egyszer számla. A pénztárgépen kiállított számla bizonylat ugyanaz, mint az Online Számlás tétel.
- Előleg és végszámla, illetve a kiállítás és a teljesítés hónapja a könyvelői árbevételtől eltérhet.
- A banki jóváírás önmagában nem árbevétel.
- **Napi fizetés (összeadva):** Készpénz = OPG FE1 + számla `paymentMethod=CASH` bruttó; Kártya = OPG FE2 + számla `CARD` bruttó. A Teya/bank ≈ **Kártya** oszlop.
- **Bejött pénz (`?view=bejott`, default):** Készpénz + Kártya (= OPG FE1/FE2 + számla CASH/CARD bruttó). Átutalásos számla **nem** számít bele (nem aznapi pénzmozgás).
- **Árbevétel (`?view=arbevetel`):** `számla nettó + nyugta bruttó÷1,27` (fix 27% ÁFA). Átutalásos számla **benne van** a számla-nettóban. Nálunk nincs nyugta+számla átfedés. OPG csak a mentett napokon növeli a nyugta részt; régebbi hónapok OPG nélkül is teljesek a számla oldalon.
- A digest önmagában nem ad fizetési módot; a `<paymentMethod>` a `queryInvoiceData` XML-ből jön → `nav_outbound_digests.payment_method` (sync enrichment + offline backfill: `scripts/backfill-nav-payment-method.mjs`).
- Egy képernyőn **egy** igazság: a szegmens átírja a hero / éves sáv / trend / tábla oszlopait (certainty-first).

Operatív kép: napi zárás (Bejött) **vagy** kiállított forgalom (Árbevétel) + nap drill-down (`?day=`). Könyvelői zárás ettől még külön.

---

## 6. Modul-app P0 (shipped)

| Route / darab | Szerep |
|---|---|
| `/beallitasok/nav` | Technikai user + kimenő/bejövő éves feltöltés + Frissítés most (14 nap) |
| `/penzugy/forgalom` | Szegmens `?view=bejott\|arbevetel`; lean `forgalom_day_totals` RPC (1 év-fetch → hónap slice); nincs napi trend kártya / prior dump; Árbevétel tábla: Árbevétel·KP·Kártya·Átutalás; nap Dialog (`?day=`) |
| `/penzugy/bejovo` | Bejövő digest riport (év/hó, top beszállító) — **nincs** AP művelet |
| `/penzugy/kintlevoseg` | ERP AR (kintlévő számlák) + kifizetés |
| `lib/nav/*` | OSA/OPG kliens, sync, queries (`getForgalomDayDetail`, RPC + raw fallback) |
| Cron | `GET /api/cron/nav-sync` · Bearer `CRON_SECRET` · vercel ~05:00 UTC · outbound+inbound 14 nap |
| Táblák | `tenant_nav_settings`, `nav_outbound_digests` (+ `payment_method`), `nav_inbound_digests`, `nav_opg_files`, `nav_opg_receipts` |

**Nem P0 / P2:** bejövő AP inbox / match, teljes XML napi bulk, Teya/bank import, könyvelői nettó a hero-ban.

## 7. Offline script — folytatás

1. `nav-exports/_work/export_*.py` — gitignored adat.
2. Env nélkül a NAV hívás elhasal. Jelszót ne másolj doksiba.
3. Bejövő AP termékötlet: [48](48-nav-inbound-ap.md).
