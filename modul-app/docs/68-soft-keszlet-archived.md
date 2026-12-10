# 68 — Soft készlet (számla szerinti) — ARCHÍV

**Státusz:** **archiválva** (2026-05). Nincs élő UI, nincs új soft mozgás írás.  
**Kapcsolat:** [67-ar-figyelo.md](67-ar-figyelo.md) · migráció `20261049_soft_sheet_movements.sql`

## Miért került archívba?

A soft egyenleg = párosított beszállítói számla **IN** − kész Opti megrendelés **OUT**.

Élesítéskor **nem volt nyitó készlet**, és a NAV/ár figyelő ablak csak az **utóbbi ~30–90 nap** számláit fedte. Így a „Készleten” KPI **nem a raktáron lévő mennyiséget** mutatta, hanem egy torz időszak-nettót — félrevezető a beszerzőnek. Nyitó nélkül a termék nem volt megbízható; Square/Midday elv: jobb nincs szám, mint rossz szám.

## Mi volt a termék?

| Elem | Szerep |
|---|---|
| Cél | Közelítő tábla-db + becsült Ft a hivatalos raktár **mellett** (nem helyette) |
| IN | Ár figyelő sync/párosítás után `nav_inbound` → `soft_sheet_movements` (`unit=sheet`) |
| OUT | `markQuoteReady` → `opti_order` OUT; képlet: `boards_charged + charged_sqm / board_area` |
| Lemondás | Soft OUT törlés (`removeSoftOptiOutForQuote`) |
| UI | `/ar-figyelo?tab=soft` lista; `/ar-figyelo/mozgasok` ledger; anyaglap hint |
| Tiltás | Soha nem írt `sheet_stock_movements`-be / hivatalos készletbe |

## Hol van a kód (parkolva)?

| Útvonal | Megjegyzés |
|---|---|
| `src/lib/soft-stock/*` | apply / queries / calc / actions — **nem hívja** az élő flow |
| `src/components/price-watch/soft-*-*` | UI komponensek megmaradhatnak a repóban; route-ok redirect / nincs tab |
| `supabase/migrations/20261049_soft_sheet_movements.sql` | Tábla + RLS megmarad; meglévő sorok érintetlenek |
| `lib/price-watch/invoice-preview.ts` + dialog | Számlakép MVP (soft ledgerhez); később bejövő listához újrahasználható |

## Újraélesztés feltételei (ha valaha)

1. **Nyitó soft** anyagonként (vagy tömeges), majd  
2. Elég hosszú számlatörténet **vagy** nyitó utáni tiszta automata IN/OUT,  
3. UI copy: soha ne ígérjen hivatalos raktárt,  
4. Hookok vissza: sync `applySoftInboundFromLine`, ready `applySoftOptiOutForQuote`, cancel `removeSoftOptiOutForQuote`, Soft tab + mozgasok.

Amíg ez nincs: **ne kapcsold vissza** a napi UI-t.

## Takarítás (archiváláskor)

- Soft tab / anyaglap hint / `/ar-figyelo/mozgasok` élő belépés kikötve (redirect Ár figyelőre).  
- Új soft IN/OUT írás kikötve a price-watch sync-ből és a quote ready/cancel flow-ból.  
- Doc `67` soft szekció → hivatkozás erre az archívra.
