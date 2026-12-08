# 37 — Lapszabászat árajánlat → gyártás workflow

**Route:** `/ajanlatok`, `/ajanlatok/[id]`, `/ajanlatok/bizonylatok`, `/megrendelesek`, `/scanner`, `/opti`  
**Tábla:** `quotes` (ugyanaz a sor végig)  
**Kapcsolat:** [23](23-lapszabaszat-addon.md), [36](36-szamlazas-workflow.md)  
**Nem ez:** termék árajánlat [32](32-arajanlat-workflow.md) (`/ertekesitesek/arajanlatok`)

---

## 0. Egy mondat

> Opti konfigurál → piszkozat ajánlat → **megrendelés** (szám) → **gyártásba adás** (gép/nap/barcode) → műhely **kész** → ügyfél **átadás** (+ opcionális befizetés / SMS).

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

Nem új entitás. Ugyanaz a `quotes` sor:

- `production_machine_id`, `production_date`, `barcode`
- `status = in_production`

Clear → vissza `ordered`.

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

**Opti panelfelvitel import** (szöveg / Excel / kép, Korpus él): tervezet [47](47-opti-panel-import.md).

### Kész-értesítő SMS (CSO parity — [42](42-ugyfelrendeles.md))

- Stamp: `quotes.ready_notification_sent_at`; ledger: `sms_send_events.quote_id`.
- Detail **Megrendelés infó:** `SMS: elküldve …` / `még nem ment ki` (add-on mellett).
- Secondary gomb (Átadás mellett / Értesítés): **„SMS az ügyfélnek”** vagy **„SMS újraküldése”** (`force`) — nem kapu, nincs nested ⋯.
- Készre állításkor továbbra is opcionális SMS a meglévő dialógusban.
- SMS `{status_url}` → közös publikus státuszoldal `/r/{token}` (CSO-val azonos shell; quote adapter).

---

## 5. Árajánlat összesítő — Mennyiség (main-app parity)

Kiírás: `(charged_sqm / waste_multi) m² / boards_charged db`.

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
