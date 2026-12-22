# 37 — Lapszabászat árajánlat → gyártás workflow

**Route:** `/ajanlatok`, `/ajanlatok/[id]`, `/ajanlatok/bizonylatok`, `/gyartas`, `/megrendelesek`, `/scanner`, `/opti`  
**Tábla:** `quotes` (ugyanaz a sor végig)  
**Kapcsolat:** [23](23-lapszabaszat-addon.md), [36](36-szamlazas-workflow.md)  
**Nem ez:** termék árajánlat [32](32-arajanlat-workflow.md) (`/ertekesitesek/arajanlatok`)

---

## 0. Egy mondat

> Opti konfigurál → piszkozat ajánlat → **megrendelés** (szám) → **gyártásba adás** (gép/nap/barcode) → műhely **kész** → ügyfél **átadás** (+ opcionális befizetés / SMS).

Az Opti, a partner Opti és a kiosk ára a sávos motorral készül, ugyanazzal a gyártási sorral, mint a szabástérkép. Az árazás alapgépe az aktív Gabbiani; több esetén a kisebb `priority` nyer. Nincs aktív Gabbiani, vagy a motor kimaradt darabot ad: nincs menthető ár. A már mentett ajánlat ára nem íródik át.

Optimalizálás után az Opti accordion a szabástérkép Terv rajzát mutatja (álló/fekvő, szélezés, maradék, tételszám). A rajz csak megjelenítés: nincs húzás, tooltip vagy szerkesztés. Az Opti a friss futás tervét mutatja, nem a szabástérképen esetleg kézzel módosított mentett tervet.

Opti mentéskor a meglévő `quote_panels` azonosító megmarad (`quote_opti_gyerek_mentes`, `20261086`). Új tétel új UUID-t kap, törölt tétel kikerül. A szabásterv fingerprint és a darabazonosító (`panelId-n`) így nem változik, ha a tétel mérete / éle ugyanaz.

---

## 1. Státuszgép

| Státusz | HU | Következő fő lépés | Hol |
|---|---|---|---|
| `draft` | Piszkozat | Megrendelés létrehozása | Detail |
| `ordered` | Megrendelve | Gyártásba adás | Detail / lista |
| `in_production` | Gyártásban | Készre jelöl | **Detail** / lista / scanner |
| `ready` | Kész | Átadás | **Detail** / lista / scanner |
| `finished` | Lezárva | Újranyitás → `ready` | PDF; **Újranyitás** / **Archív**; átvételi blokk átadáskor ([43](43-atveteli-blokk.md)) |
| `cancelled` | Lemondva | Archív | Detail **Megrendelés lemondása**; audit meta (`20260614`) |

**Fizetés** külön tengely (`not_paid` / `partial` / `paid`) — nem váltja a gyártási státuszt. Lista: **Fizetés** oszlop (`StatusBadge` solid unpaid/partial, soft paid + hátralék hint). Detailen: külön `#fizetesek` szekció; a Műveletek csak deep-link.

### Lemondás vs törlés vs újranyitás vs archív

| Művelet | Mikor | Hatás |
|---|---|---|
| **Törlés** (soft) | csak `draft`, nincs `order_number`, **nincs** `portal_submitted_at` | `deleted_at` |
| **Lemondás** | `ordered` \| `in_production` \| `ready` | `status=cancelled` + ok/megjegyzés/ki/mikor; gyártás mezők clear |
| **Újranyitás** | `finished` (nem archív) | `status=ready`, `finished_at` null + reopen audit (`20260621`); **pénz / számla nem auto-törlés** |
| **Archív** | `finished` \| `cancelled` **vagy** portal beküldött (`source=portal` + `portal_submitted_at`, nincs order#) | `archived_at` — staff lista / home inbox defaultból rejt; partner **megtartja**; Unarchive bármikor |
| Tiltott | újranyitás aktív végszámlánál; lemondás `finished`-en; soft-delete beküldött portalon | előbb sztornó / újranyitás / archív |
| Pénz / díjbekérő | nem auto | dialógus figyelmeztet; void / sztornó kézzel; archívum **nem** sztornóz |

Erős confirm (megrendelésszám begépelése): `in_production` / `ready` **lemondás**; **újranyitás**. **Átadás** (detail, lista, scanner): Mégse default fókusz, **begépelés nélkül** (pult UX). Lista: **Lemondva** / **Archívum** chip; kereséskor status=`all`. Scanner finished: „újranyitás a megrendelés lapon”.

**Régóta kész** (`?focus=stale_ready`): `ready` + `ready_at` legalább **7 naptári napja**. Lista checkbox + **Utólagos lezárás** (bulk): `ready` → `finished`, **nincs** átvételi blokk, **nincs** `enqueueReviewThankSms` / értékelő SMS. Hátralékot nem szedi be. Max 100 / kérés. Visszavonás: meglévő Újranyitás.

---

## 2. Detail certainty (zárolt UX)

1. **Stepper** + „Következő: …” minden staff státuszban.  
2. **H1:** van `order_number` → `Megrendelés: {order#}` + hint `Árajánlat {quote#}`; különben `Árajánlat: {quote#}`.  
3. **Egy primary** a státusz szerint (Kész / Átadás is a detailen).  
4. Jobb sáv: Következő lépés → Pénzügy (csak „Befizetések →” / „Bizonylatok →”) → (Gyártás) → Dokumentumok → Szerkesztés.

---

## 3. Gyártásba adás

**Szabástérkép egygombos Turinova pipeline:** [72-szabas-gyartasba-adas-pipeline.md](72-szabas-gyartasba-adas-pipeline.md) (Mentés→Kiadás→assign→munkalap→Kiküldés). Korpusz: klasszikus dialógus.

Nem új entitás. Ugyanaz a `quotes` sor:

- `production_machine_id`, `production_date`, `barcode`
- `status = in_production`

Clear → vissza `ordered`.

### Gyártási javasló (L1c)

Dialógus megnyitáskor **előre kitölti** a szabásnapot (nincs auto-mentés). Detail és lista: a gépet is az L1c tölti. Szabástérkép ordered Gyártásba adás: a gép a topbar gépe marad; ha az L1c más gépet javasol, a sávban **Javaslat: {gép}** és **Javaslat átvétele** ([72](72-szabas-gyartasba-adas-pipeline.md)). Átütemezéskor opcionális „Új javaslat”. A dialógus csak gépet, gyártás napját és várható kész napot mutat; részletek (találat, korán, csúszás) a géptörzsben.

| Szabály | Viselkedés |
|---|---|
| Dátum | Soha nem **ma** — legkorábbi következő munkanap (kézi aznap OK → `same_day_override`, kiesik az elfogadási %-ból). Szünnap választásakor a dialógus figyelmeztet. |
| fm ≤ max_job_fm (kézi, Gyuri 30) | Kézi → ha tele, **ugyanaznap** automata. Kézi gép üres `max_job_fm`-mel **nem kap** javaslatot. |
| fm > max_job_fm | Csak automata; kézi tilos |
| Automata sorrend | Azonos napon: kisebb csúszás előbb, majd `priority`. Csúszás **nem** tolja a szabásnapot. |
| Limit | `usage_limit_per_day` ≈ valós napi fm p75 (Gyuri 200 / Gabbiani 500 / Sigma 640, `20261074`). A terhelés a backtesztben nem jelezte előre a késést. |
| Óriás job | Első nap, ahol a gép 50% alatt — szabad túllépni |
| Fűrész foglalás | Csak **jövőbeli** `production_date` — lejárt nem megy a kapacitásba |
| Kész (pult) | `computeReadyEtaYmd` — javaslat, dialógus és mentés ugyanazt hívja, munkanaptárral. Méretlépcső: nincs él &lt;80 → +1, ≥80 → +2; van él &lt;80 → +2, 80–200 → +3, ≥200 → +4. **Automata:** + csúszás, és +1 ha a szabásnap ≥2 munkanappal a gyártásba adás után van. Stuck **nem** tol. Mentés: `planned_ready_date`. **Ügyfélnek nem.** |
| Csúszás (automata) | Elmúlt 15 WD lejárt ígéretű munkák (nyitott = miss; cancelled/törölt ki; kész nap = `ready_at`, különben `finished_at`). n&lt;8 → 0; hit&lt;75% → +1; &lt;60% → +2; **csökkentés csak ≥80%-nál** (utolsó 10 WD visszajátszva). **Kézi mindig 0.** Naponta 1× cache. |
| Korán | Géptörzs: kész munkák hány %-a lett ≥2 WD-vel az ígéret előtt kész + átlagos eltérés. Cél &lt;25% — e fölött túl óvatos az ígéret. |
| Copy | Automata / Kézi / gépnév — soha „autós”. |
| Napló | `production_suggestion_events` — accepted (same_day nélkül); kész-jelöléskor `hit` az **első** ígéreten |

**Késésben** (`?overdue=1`, home late): `in_production` **és** ma &gt; ígért kész (`planned_ready_date`, különben gyártási nap + ugyanaz az offset). Nem fűrész-újrapack.

### Sikerkritériumok (L1b)

| Metrika | Cél |
|---|---|
| Javaslat elfogadás (gép+nap, same_day nélkül) | Stabilan &gt; ~60% |
| **Ígéret-találat** | `ready_at` nap ≤ `planned_ready_date` **≥ 80%** — ügyfél-ETA kapu |
| Mérés | **Csak L1b utáni** rendelések (`planned_ready_date` / event nem null). Régi sorok kihagyva. |
| Korai check | ~5 munkanap után: ha hit ≪ 70%, nézd a **kész-jelölés** csomagolását — ne az offsetet nyúlj |
| Ablak | ~20 munkanap (≥~300 ready), nem 4 naptári hét (karácsony) |

Ügyfél ETA: hit ≥80% **20 munkanapon**. L3: szegmenstábla + havi kalibráció.

Géptörzs: `machine_type`, `priority`, `max_job_fm`. Migráció: `20261070`–`74`. Logika: `production-eta.ts`, `suggest-production.ts`, `production-machine-slip.ts`.

Backteszt (5 262 Hírös rendelés, 2025-11 → 2026-12): alap lépcső 77,7% (nyitott = miss); +1 automatán ≥2 WD előre → 80,0%. Csúszás dupla eltolása +1 pont találat, +5 pont korán → elvetve.

---

## 4. Hol mit csinálj

| Művelet | Detail | Megrendelések | Scanner |
|---|---|---|---|
| Megrendelés | ✓ | — | — |
| Gyártásba adás | ✓ | ✓ | — |
| Kész (+ SMS) | ✓ | ✓ | ✓ |
| Átadás (+ hátralék) | ✓ | ✓ | ✓ |
| Újranyitás | ✓ | ✓ | — (üzenet) |
| Archív / Unarchive | ✓ | ✓ (Archívum filter) | — |

### Megrendelések lista — egy layout + szín-szeparáció

Mindig ugyanaz a tábla (chip csak szűr). Nincs bruttó / fizetés / vonalkód.

| Oszlop | Stílus |
|---|---|
| Gyártás napja | **Lejárt** = `danger-soft` + 3px sáv + soft chip; **Ma** = `primary-soft` + ink sáv + „Ma” chip; **Ütemezendő** = `warning-soft`; egyéb nap = semleges tabular |
| Gép | `font-medium` / muted „—” |
| Megrendelés | O-szám 14px semibold; projekt muted; vegyes szűrőnél outline státusz |
| Terhelés | **két chip**: szabás `info-soft` / él `nav-amber-soft` (0 → ne írd) |
| Ügyfél | név + telefon |
| Következő | fix slot: 1 primary; gyártásban Átütemez secondary + **Kész** |

Gyors chip: **Ma** / **Elmaradás** / **Nincs ütemezve**. Sort: `production_date ASC NULLS LAST`.

### Ütemező KPI strip (lista felett)

| Cella | Adat | Viz | Link |
|---|---|---|---|
| Mai terhelés | Σ szabás / Σ limit | szám + full-width `h-3` progress (nem donut) | `?today=1` |
| Gépek ma | max 3 gép | `h-3` charcoal sáv; `+N további` | `?today=1&machine=` |
| Elmaradás / Ütemezetlen | db + fm | szám; sáv csak ha count > 0 (0 → nincs viz) | overdue / unscheduled |

Nincs pie/radial a stripben — horizontal fill, kevés white space. Query: `scheduler-kpi-queries.ts`.

### Napi gyártás board (`/gyartas`)

Műhely / nagy monitor: **kapacitás-szeletes** nap/hét nézet (CutPanel), nem a megrendelés-lista.

| | |
|---|---|
| Default | **Nap** — DayStrip (H–P) + gépenként nagy % + `CutPanel` (szelet = szabás fm, tint = szabad, danger vonal = túl) + job lista |
| Hét | Gép × H–P: nagy %, `freeLabel`, sm CutPanel; cella → nap |
| Idő navigáció | egy sor: cím · **Ma** · ‹ naptár › · Nap\|Hét (nincs subtitle / % / késés chip / Megrendelések a boardon) |
| Job | projektnév · cut m · `EdgeBadge`; szelet = kijelölés; **egész kártya** → detail |
| Késés | kompakt **Késők** lista (globális nyitott + ígéret lejárt); jobkártya stílus, meta: `Késik · gép · nap`; nincs kapacitás-javaslat / danger panel. Szelet danger csík másodlagos. Katt = detail |
| Státusz a boardon | `ordered` · `in_production` · **`ready`** · **`finished`** (múltnap / archív is); nem: draft, cancelled. Kész/átadva halkabb + „Kész”/„Átadva” |
| Gépszín | stabil index→szín CSS `--m-*` (szelet azonosítás; nem nav leaf-rainbow) |
| Jog | `product_features` `/gyartas` + lapszabászat addon (`20261075`) |
| Query / UI | `week-day-plans.ts` · `components/gyartas/*` |
| Nav | Gyártás → Lapszabászat → **Napi gyártás** |

Nincs Gantt/drag/fizetés. Auto-refresh ~60 mp.

**Opti panelfelvitel import** (szöveg / Excel / kép, Korpus él): tervezet [47](47-opti-panel-import.md).

### Kész-értesítő SMS (CSO parity — [42](42-ugyfelrendeles.md))

- Stamp: `quotes.ready_notification_sent_at`; ledger: `sms_send_events.quote_id`.
- Detail **Megrendelés infó:** `SMS: elküldve …` / `még nem ment ki` (add-on mellett).
- Secondary gomb (Átadás mellett / Értesítés): **„SMS az ügyfélnek”** vagy **„SMS újraküldése”** (`force`) — nem kapu, nincs nested ⋯.
- Készre állításkor továbbra is opcionális SMS a meglévő dialógusban.
- SMS `{status_url}` → közös publikus státuszoldal `/r/{token}` (CSO-val azonos shell; quote adapter).

---

## 5. Árajánlat összesítő — Mennyiség (main-app parity)

Kiírás: `(charged_sqm / waste_multi) m² / boards_charged db`. A munkalap mindkét példánya ugyanezt a két számot írja: **Tábla** = `boards_charged`, **m²** = `charged_sqm / waste_multi`. Ha a `boards_charged` `0`, mert az anyag m²-re van árazva, a Tábla cella `–`. Ha a kerekített m² `0,00`, mert a tábla teljes táblaként van árazva és nincs m²-es rész, a munkalap m² cellája `–`.

| Mező | Jelentés |
|---|---|
| `boards_charged` | Csak `full_board` táblák száma |
| `charged_sqm` | **Csak** `panel_area` charged m² (waste már benne); full-board area **nincs** benne |

Snapshot: `materialLineFromPricing`. Backfill: `20260587_quote_material_charged_sqm_panel_only.sql`.

---

## 6. Partner

Draft beküldés → staff **Online** badge → ugyanaz a pipeline staff oldalon.

---

## 7. Számlázás (P0)

Kapcsolat: [36](36-szamlazas-workflow.md). Forrás: `related_source_type = opti_order`, id = `quotes.id`.

| Döntés | Érték |
|---|---|
| Végszámla guard | Csak **paid** (unpaid végszámla tilt — mint sale) |
| Díjbekérő | Unpaid + 0 doksi; paid mellett **tilt** |
| Előleg | Unpaid; összeg ≤ hátralék |
| Tételek | Default **összesített**; **Részletes** = anyagonként. Mennyiség = `boards×boardArea + charged_sqm/waste` **m²** (hulladék **nem** a qty-ban, hanem az egységárban). Megmunkálás (`duplungolas` / `szogvagas` / `panthelyfuras`) a `quote_service_lines` DB Ft-jából. |
| Sor Ft | **DB snapshot** (`material_*` / `cutting_*` / `edge_*` / service / accessory / fee gross) — tilos unit×qty újraszámolás detail / PDF / Számlázz között. Opti calc + mentés: **egész Ft**; Σ sor = végösszeg. Végösszeg = `final_total_gross` (±2 Ft abszorpció díj/termék után). |
| Billing | `quotes.billing_*_snapshot` |
| UX | 6a — Pénzügy secondary; gyártás primary érintetlen |
| Fizetési mód | Díjbekérő = **csak átutalás**; előleg/számla = KP/kártya/utalás |
| CTA | `quoteInvoiceCtaLabel` — pl. „Díjbekérő kiállítása” / „Előlegszámla…” / „Végszámla…” |

Preview kötelező → Kiállítás. Aktív végszámlánál billing zárolt. Helper: `resolveQuoteInvoiceKindOptions` + `assertCanIssue` (`issue-quote.ts`).

**Fizmod ≠ ERP befizetés:** a dialógus `<fizmod>` csak a papíron; pénzmozgás = „Befizetés rögzítése”.

**Bizonylatok UX (sale parity):**
- Detail alján **`#fizetesek`** — státusz, chippek, napló, **Befizetés rögzítése** (egy hely)
- Detail alján **`#bizonylatok`** (`SourceInvoicesSection`) — kiállítás CTA + PDF / sztornó (egy hely)
- Számlázási adatok szerkesztése: bal oldali InfoCard (nem a Műveletekben)
- Műveletek Pénzügy: csak deep-link (`Befizetések →` / `Bizonylatok →`) — nincs gomb-duplikáció
- Nav Lapszabászat → Megrendelések / Ajánlatok. Lista: **Pénzügy → Bizonylatok** (`/szamlak?source=opti_order`).
- Kiállítás dialógus: **Tételek** = Összesített (default) | Részletes (anyagonként); előleg / részösszegű díjbekérőnél rejtve
