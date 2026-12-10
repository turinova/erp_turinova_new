# 44 — Pénzügy modul (AR / ÁFA / export)

**Státusz:** P0 + P0b + soft-lock.  
**Route:** `/penzugy` · `/szamlak` · `/szamlak/uj` · `/penzugy/kintlevoseg` · `/penzugy/forgalom` · `/penzugy/bejovo` · `/penzugy/afa` · `/penzugy/exportok`  
**Migráció:** `20260566_penzugy_finance.sql`, `20260567_penzugy_page_access.sql`, `20260568_manual_invoice_source.sql`, `20260588_invoice_source_links.sql`  
**Kapcsolat:** [36](36-szamlazas-workflow.md) Számlázz Agent · **bejövő AP backlog:** [48](48-nav-inbound-ap.md) · **NAV visszaolvasás (offline):** [66](66-nav-osa-opg-lekerdezes.md)

---

## 0. Egy mondat

> A **Számlázz.hu Agent** a jogi kiállítás + NAV; az Optinova **Pénzügy** a kintlévőség, ÁFA-egyeztetés és könyvelői export — mert az Agent **nem listáz időszakot**.

Bejövő (NAV INBOUND) **riport** shipped: `/penzugy/bejovo` — lásd [48](48-nav-inbound-ap.md). AP inbox / match: később. Lekérdezés: [66](66-nav-osa-opg-lekerdezes.md).

---

## 1. Oldalak

| Oldal | Feladat |
|---|---|
| Áttekintés | KPI: kinnlevő, lejárt, 7 nap, havi ÁFA, Agent hibák |
| Bizonylatok | `/szamlak` lista + forrás filter + **Új számla** (`manual` / `consolidated` + `invoice_source_links`) |
| Kintlévőség | ERP AR + kifizetés rögzítés · [66](66-nav-osa-opg-lekerdezes.md) |
| **Forgalom** | `/penzugy/forgalom` — NAV nyugta bruttó + kimenő számla nettó; havi **átlagos kosár**, nyugta db, KP arány (pp), „Mi változott?” db×kosár diagnózis; beállítás: `/beallitasok/nav` · [66](66-nav-osa-opg-lekerdezes.md) |
| **Home · Tegnapi bolt** | `/home` widget — Vásárlók · **Medián kosár** · Számlák (tegnap, múlt hét a cellában); hétköznapi verdict; **nincs** Forgalom-link · [66](66-nav-osa-opg-lekerdezes.md) |
| **Bejövő (riport)** | `/penzugy/bejovo` — NAV INBOUND digest, év/hó + top beszállító; **nincs** AP művelet · [48](48-nav-inbound-ap.md) |
| ÁFA összesítő | Teljesítés hónap × ÁFA kulcs (díjbekérő nélkül) |
| Exportok | XLSX / CSV / ZIP + soft-lock + Számlázz adóhatósági deep-link |
| **Partner fizetés útmutató** | `/penzugy/utmutato` — utalás vs kártya lépések (emberi nyelv); forrásigazság: [57](57-partner-teya-card-payment.md) |

---

## 2. Agent használat

| Művelet | Form mező | Hol |
|---|---|---|
| Kiállítás | `action-xmlagentxmlfile` | issue-sale / issue-quote + `szamlaKulsoAzon` |
| Sztornó | `action-szamla_agent_st` | meglévő |
| PDF | `action-szamla_agent_pdf` | meglévő |
| Taxpayer | `action-szamla_agent_taxpayer` | meglévő |
| **Kiegyenlítés** | `action-szamla_agent_kifiz` | `registerInvoicePayment` |

**Nincs** Agent időszaklista → AR / ÁFA / export = ERP `invoices` + `invoice_lines`.

---

## 3. Adat

- `invoice_lines` — kiállításkor snapshot (ÁFA riport)
- `invoice_payments` — ERP fizetés + `agent_synced`
- `finance_period_locks` — YYYY-MM soft-lock
- `invoices.net_total` / `vat_total` / `external_id` / `paid_amount`

---

## 4. Szabályok

1. Díjbekérő **nem** az ÁFA összesítőben.  
2. Lezárt hónapra nem állítható ki visszadátumozott számla (feloldás: owner/admin).  
3. Adóhatósági ellenőrzési XML → Számlázz UI (nem Agent).  
4. Régi bizonylatoknak lehet üres tétel-snapshot — új kiállítás után teljes.

---

## 5. DoD

- [ ] Kintlévőségről fizetés → ERP `fizetve` + Számlázz kifiz (ha Agent OK)  
- [ ] ÁFA hónap egyezik a tétel-snapshotokkal  
- [ ] Export XLSX letölthető  
- [ ] Soft-lock blokkolja az issue-t
