# 70 — Freemium: Ingyenes csomag és kiegészítők

**Állapot:** terv (2026-03-10) · **nem** publikus éles  
**Célév:** 2027 — minél több önállóan jelentkező, **heti aktív** kereskedő bolt  
**Bevétel:** örökre ingyenes alap + boltonkénti addonok (tiszta freemium, nem reverse trial)  
**Márka:** Turinova · **nem** pénztárgép · **nem** e-pénztárgép-ígéret  

**Kapcsolat:** [33](33-packages-and-addons.md) · [46](46-csomagok-funkcio-matrix.md) · [17](17-saas-architecture.md) · [21](21-platform-ops.md) · [65](65-tenant-provisioning.md) · [66](66-nav-osa-opg-lekerdezes.md) · [11](11-empty-tenant-and-onboarding.md) · [69](69-platform-ownership.md)

**Wip kód:** git ág `wip/freemium-landing` (landing + `/ingyenes-fiok` + `ingyenes` plan migráció váz) — mainen nem aktív.

---

## 1. Célok és mérőszámok

| Prioritás | Mérőszám | 2027 cél (becslés) |
|---|---|---|
| **1** | Hetente aktív bolt (≥1 POS-eladás **vagy** címkenyomtatás / 7 nap) | 60–150 |
| 2 | Regisztráció / igénylés | 200–500 (realista közép ~150 / első 12 hó) |
| 3 | Fizető (≥1 fizetős kiegészítő) | 10–30 (~10–20% az aktívakból) |

**Nem cél:** max. regisztráció support nélkül; Turinova = nyugtaadó pozíció.

**Északcsillag KPI:** heti aktív bolt. Aki nem használja, soha nem fizet.

---

## 2. Üzleti modell

Az **adat** (cikk, készlet, eladás) az Ingyenesben bent van. Fizetős minden, ami **pénzt hoz / munkát vált ki / supportot terhel**.

- Alap: **örökre 0 Ft** (1 bolt, 1 admin).
- Bevétel: boltonkénti kiegészítők (Loyverse-szerű 3–10 e Ft sáv — **pilot előtt ne rögzítsd**).
- A mai Bolt / Bolt+ / Műhely / Pro: **belső / nagy ügyfél** csomag ([33](33-packages-and-addons.md)); a publikus belépő = Ingyenes + addonok.

### Magyar korrekció (régió vs Turinova)

| Régió (CZ/AT) | Turinova |
|---|---|
| Ingyenes app = jogi nyugta | **Tilos** — nem pénztárgép |
| Fiskális egység fizetős | **NAV-szinkron** = fő fizetős horog |
| Ingyenes → nagy ERP | Ingyenes → Turinova modulok / addonok |

**Kötelező disclaimer** (regisztráció + POS + marketing):

> A Turinova nem pénztárgép. A hivatalos nyugtát a NAV által engedélyezett eszközöd adja.

2028 horog: cikktörzs + vonalkód + címke + alap készlet **most** — nem „nálunk lesz a nyugta”.

---

## 3. Ingyenes csomag — specifikáció

**Keret:** 1 bolt · 1 adminisztrátor · 0 Ft · határidő nélkül · support: tudásbázis + e-mail (nincs telefon-SLA)

| Funkció | Ingyenes | Megjegyzés / gap |
|---|---|---|
| Cikktörzs (ár, vonalkód, kategória) | ● korlátlan | Adatzár |
| Import | ● Excel `.xlsx` | Ma van (`AccessoriesExcel`) |
| Egyszeri NAV→cikk import | ◐ | **Építeni** vagy ne ígérni |
| POS + vonalkód (USB/kamera) | ● | Árnyékkassza a gép mellett |
| Alap készlet (qty, eladáskor −) | ● | |
| Alacsony készlet jelzés | ◐ | **Építeni** vagy ne ígérni |
| Polc- / árcímke (A4 vonalkód-lap) | ● | [49](49-vonalkod-lap.md) |
| Riport | ● **31 nap** | Loyverse-fal — **app-korlát kell** |
| Export | ● | Bizalom |
| Több user / pult | — | Fizetős |
| Beszállító, PO, leltár, több raktár | — | Haladó készlet |
| Folyamatos NAV-szinkron | — | Fő upsell |
| Lapszab / webshop / SMS / API | — | Modulok |
| Telefonos support | — | Prioritás support |

---

## 4. Fizetős kiegészítők

| Kiegészítő | Tartalom | Miért fizet |
|---|---|---|
| **NAV-szinkron** | Automata számla + OPG napló, könyvelői export | 2026–28 kötelező adatút ([66](66-nav-osa-opg-lekerdezes.md)) |
| **Teljes előzmény** | Korlátlan riport, árrés, év/év | 31 nap fal felett |
| **Haladó készlet** | Beszállító, PO, beérkezés, átadás, több raktár; leltár / rendelési javaslat ha kész | Munka kiváltás |
| **Extra felhasználók** | +N seat | Seat + support |
| **Iparági modulok** | Lapszab, jelenlét, belépő, webshop※, SMS, kézi rendelés | Vertical ARPU |
| **Prioritás support** | Telefon / gyors SLA | Support költség |
| **API** | Később | Integrátorok |

**Tilos a pitchben:** e-pénztárgép bekötés / nyugta Turinovával.

---

## 5. Kapcsolat a mai planekhez

| Régi ([33](33-packages-and-addons.md)) | Freemium világ |
|---|---|
| Publikus „vedd a Boltot” | Publikus **Ingyenes + kiegészítők** |
| `bolt` / `bolt_plus` / `muhely` / `pro` | Marad **platform / nagy ügyfél** |
| `ingyenes` plan (wip) | Entitlement ⊂ Bolt, `max_seats=1`, access örök, 31 nap soft/hard |

**Öröklés (fizetős planek):** változatlan — [33](33-packages-and-addons.md), `plan-bundles.ts`.

---

## 6. Zárolt döntések

| # | Döntés | Érték |
|---|---|---|
| 1 | Örökre ingyen alap? | **Igen** |
| 2 | E-pénztárgép a pitchben? | **Nem** → NAV-szinkron |
| 3 | 31 nap riportfal? | **Igen** (építeni) |
| 4 | Publikus addon ár most? | **Nem** — pilot után |
| 5 | Self-serve most? | **Igen (MVP)** — `app…/register` → Ingyenes; lásd [71](71-self-serve-ingyenes-register.md) |
| 6 | Fő KPI | Heti aktív bolt |

---

## 7. Vizuális / packaging terv (marketing)

### Hero (Jobs / Square)
1. **INGYENES** — nagy, egy szó  
2. „készlet- és ügyviteli rendszer…” — kisebb, következő sor  
3. 2028 / felkészülés — halkabb  
4. CTA: Ingyenes fiók igénylése  
5. Trust: 1 bolt · bankkártya nélkül · nem pénztárgép  

### Három kártya (nem 4 nehéz plan)
| Kártya | Üzenet |
|---|---|
| **Ingyenes** | Örökre · 0 Ft · free bulletök |
| **Amikor nősz** | Előzmény · haladó készlet · userek — ár nélkül |
| **NAV-szinkron** | Fő upsell |

Stílus: Midday densitás · charcoal CTA · 1 primary · nincs glow · disclaimer látható.

### Összehasonlító (max. 8 sor)

| | Ingyenes | +Kiegészítők |
|---|---|---|
| Cikk + címke + alap készlet | ● | ● |
| POS 1 pult | ● | több |
| Riport | 31 nap | korlátlan |
| NAV automata | — | ● |
| Beszerzés / leltár | — | ● |
| Extra user | — | ● |
| Modulok | — | ● |
| Telefon support | — | ● |

---

## 8. Implementációs sorrend

Sorrend: **előbb igazság a termékben**, aztán copy, aztán nyilvános forgalom.  
Jelölés: **P0** = nyilvános előtt kötelező · **P1** = erős horog · **P2** = skála.

### Fázis A — Entitlement és aktiválás (P0)

| # | Feladat | Hol / megjegyzés |
|---|---|---|
| A1 | `product_plans.key = 'ingyenes'` migráció (0 Ft, nem default) | feature set ⊂ Bolt: home, kereső, POS, termékek, vonalkód-lap, alap készlet, értékesítések, export, cégadatok |
| A2 | `createPlatformTenant({ planKey: 'ingyenes' })` + `max_seats=1` + access örök (`manual` / messzi `access_until`) | [65](65-tenant-provisioning.md), platform form default = Ingyenes |
| A3 | `plan-bundles.ts` + billing: Ingyenes → üres bundel; addon skip szabályok | ne számlázz Bolt árat |
| A4 | Lead: `/ingyenes-fiok` + `contact-actions` source `ingyenes-fiok` + salesPoints | manuális 24h aktiválás |
| A5 | Middleware: `/ingyenes-fiok` publikus path | |

### Fázis B — Termékfalak, amiket a modell ígér (P0–P1)

| # | Feladat | Prio | Ha nincs |
|---|---|---|---|
| B1 | **31 nap riport / előzmény gate** (értékesítések, forgalom KPI, export ablak?) | P0 | Ne ígérd a Loyverse-falat |
| B2 | Entitlement key pl. `reports.full_history` → addon „Teljes előzmény” | P0 | |
| B3 | **Alacsony készlet jelzés** (min qty + lista/badge) | P1 | Vedd ki a free listából |
| B4 | Egyszeri **NAV bejövő → cikk** import UI | P1 | Marad csak Excel; copy igazítás |
| B5 | POS + free plan: látható **nem pénztárgép** notice | P0 | Csalódás / jogi kockázat |
| B6 | Export ellenőrzés free planen | P0 | |

### Fázis C — Addon katalógus igazítás (P1)

| # | Feladat |
|---|---|
| C1 | Product addons: `nav_sync` (vagy meglévő NAV entitlement csomagolás), `full_history`, `advanced_stock`, seat pack |
| C2 | Platform UI: addon toggle + „plan része” badge (mint Bolt+) |
| C3 | Iparági modulok: meglévő keys (lapszab, jelenlét, foot, pda, webshop※, kezi_rendelesek) — freemium pitchben külön polc |
| C4 | Addon **árak**: csak belső notes / pilot — publikus `/arak` továbbra is jégelt |

### Fázis D — Marketing / onboarding (P0 copy, P1 vizuál)

| # | Feladat |
|---|---|
| D1 | Copy **csak létező** funkciókra (xlsx nem „CSV”, ha nincs NAV egyszeri → ki) |
| D2 | Landing szekciók: Ingyenes / Amikor nősz / NAV-szinkron / disclaimer ([18](18-midday-visual-reference.md)) |
| D3 | Empty tenant onboarding: Excel sablon + első címke + első eladás checklist ([11](11-empty-tenant-and-onboarding.md)) |
| D4 | Tudásbázis 3 cikk: indulás, címke, „miért nem ad nyugtát” |

### Fázis E — Skála (P2)

| # | Feladat |
|---|---|
| E1 | Self-serve signup — **MVP kész** ([71](71-self-serve-ingyenes-register.md)); később atomic RPC ([65](65-tenant-provisioning.md)) |
| E2 | Heti aktív bolt metrika (platform KPI) |
| E3 | In-app upsell: 31 nap → „Teljes előzmény”; könyvelő → NAV-szinkron |
| E4 | Addon árteszt 10 bolt után |

---

## 9. Tesztelési sorrend

### 9.1 Belső (dev / staging) — sorrend kötött

| # | Teszt | Elvárt |
|---|---|---|
| T1 | Platform: új cég **Ingyenes** plan | `plan=ingyenes`, seat 1, entitlement ⊆ free lista |
| T2 | Owner belép → menü | Nincs lapszab, jelenlét, belépő, PDA, beszállító* (*ha advanced_stock ki) |
| T3 | Excel termékimport → cikk + vonalkód | Működik |
| T4 | Vonalkód-lap nyomtatás | PDF OK |
| T5 | POS: eladás → készlet −1 | OK; disclaimer látszik |
| T6 | Riport / értékesítés **32+ napos** adat | Free: zárva vagy üres; addon után nyílik |
| T7 | Második user meghívás | Free: tiltva / seat hiba |
| T8 | Addon: Teljes előzmény be | 32+ nap látszik |
| T9 | Addon: NAV-szinkron be | Beállítások / forgalom sync út elérhető |
| T10 | Lead űrlap `/ingyenes-fiok` | E-mail megérkezik; 4+ pont kiemelt |
| T11 | Regression: meglévő **Bolt** tenant | Változatlan jogok és bundel |

### 9.2 Pilot (éles, zárt) — kötelező nyilvános előtt

| # | Ki | Mit nézünk | Siker |
|---|---|---|---|
| P1 | **Hírös-Ablak** (saját) | Teljes free flow support nélkül (csak e-mail/tudásbázis) | 1 hét alatt: import + címke + ≥5 eladás |
| P2 | 3–5 kecskeméti bolt | Igénylés → aktiválás → első nap | ≥3/5 eljut első eladásig **telefon nélkül** |
| P3 | Support napló | Hány ticket / bolt / hét | Ha >2 „hogyan indulok” / bolt → onboarding javít, ne skálázz |
| P4 | Heti aktív | 2. hét | ≥50% a pilotboltokból aktív |

**Kill / iterate:** ha P2–P3 bukik, **ne** nyiss publikus freemiumet — előbb Excel UX / empty state / disclaimer.

### 9.3 Publikus soft launch

| # | Teszt |
|---|---|
| S1 | Marketing copy ≠ nem létező funkció (manual checklist a §3 tábla gap oszlopával) |
| S2 | Disclaimer 3 helyen (landing, igénylés, POS) |
| S3 | 30 nap: regisztráció / heti aktív / fizető funnel dashboard |
| S4 | Első 10 addon érdeklődő: árteszt beszélgetés (nem publikus árlista) |

---

## 10. Ajánlott időrend (váz)

| Idő | Mit |
|---|---|
| Hét 1–2 | A1–A5 + B1–B2 + B5 + T1–T7 |
| Hét 3–4 | D1–D3 + B3 vagy copy-cut + pilot P1 |
| Hét 5–8 | Pilot P2–P4; B4 opcionális; C1–C2 |
| Hét 9+ | Soft launch S1–S3; E* ha aktív OK |

---

## 11. Kapcsolódó wip / ne keverd

- `wip/freemium-landing` — marketing + form + plan SQL váz; **merge előtt** igazítsd a §8 gapekhez (ne ígérj NAV egyszeri / low-stock / 31 nap nélkül).  
- Main marketing: kompakt footer + bolt-first mock — freemium landing külön döntés.
