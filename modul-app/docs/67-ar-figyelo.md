# 67 — Ár figyelő (v3 / price-watch)

**Státusz:** Fa-Feri + ER-FA + Forest **táblás** v1 él. Árat soha nem írunk át magunktól. AI párosítás **nincs**.  
**Migráció:** `20261044_price_watch.sql` + `20261045_price_watch_multi_supplier.sql` (manuális).  
**Kapcsolat:** [48](48-nav-inbound-ap.md) · [66](66-nav-osa-opg-lekerdezes.md)  
**Soft készlet:** [archiválva — 68](68-soft-keszlet-archived.md)

## Egy mondat

> Figyelt beszállítók (`suppliers.price_watch`) bejövő számláiból javaslat a táblás beszerzési árra. Te döntesz.

## UI (`/ar-figyelo`)

Három nézet-chip (mint beszerzői listák):

| Nézet | Feladat |
|---|---|
| **Árváltozás** | Soron: `3 050 Ft/m² nettó`. Fejléc: beállított árrés × + eladás bruttó. Confirm: két blokk (Beszerzés · Ft/m² nettó, Eladás · Ft/m² bruttó + ×), alatta egy sor: `×1,47 ha az eladás marad`. Legolcsóbb + számla dialóg. Gombok: `Marad` / `Új ár`. |
| **Párosítandó** | Kompakt: számlán (név+méret) · ár · nálunk tipp + `Biztos`/`Lehet` chip · gombok. AI nincs. |
| **Napló** | Frissítések + `Visszavonom`. |

Kézi frissítés: utolsó **~90 nap**, max 250 figyelt számla. Cron: 14 nap.

## Anyaglap

`/torzsadatok/.../tablas-anyagok/[id]` → **Ár figyelő párosítások** (kompakt): beszállító + kulcs + számlaszöveg; hozzáadás / csere / törlés.

## Motor

`lib/price-watch/`: `rules` · `read` · `convert` · `safety` · `match-tip` · `sync`  
Cron: `nav-sync` → `runPriceWatch`.

| Beszállító | Kulcs | Mit figyel |
|---|---|---|
| Fa-Feri | `decor_dims` | Táblás (`sheetOnly`) |
| ER-FA | `product_code` (OWN, pl. FEGÖ/KASN) | Táblás (`sheetOnly`); FM/munkalap skip |
| Forest | `product_code` (OWN, pl. `200…`) | Táblás (`sheetOnly`); `[T]`, munkalap, fali panel, laminát skip |

## Több beszállító

Egy anyagon **beszállítónként** egy `pending` élhet egyszerre.  
Új számla ugyanattól → régi pending `superseded`. Másik beszállító pendingje **megmarad**, amíg elfogadod / elutasítod.  
Elfogadás = „ezt a beszállítói árat teszem törzsnek” (egy `purchase_price_net`).

## Adat

`price_watch_rules` · `price_watch_maps` · `price_watch_lines` · `price_watch_changes` · `price_watch_log` · `price_watch_runs`  
Megmarad: `suppliers.price_watch`, `nav_inbound_digests`.  
`soft_sheet_movements` tábla a DB-ben megvan, de **élő soft flow nincs** — [68](68-soft-keszlet-archived.md).

## Skálázás (később)

Szálas / munkalap; szabály-varázsló UI; elfogadás után többi pending delta újraszámolás.
