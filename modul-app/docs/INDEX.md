# Dokumentáció — tartalomjegyzék

| Fájl | Tartalom |
|---|---|
| [00-overview.md](00-overview.md) | Vízió, célcsoport, appok viszonya, alapelvek |
| [01-stack.md](01-stack.md) | Technológiai stack, tiltott libek, legacy csak referencia |
| [02-enterprise-flat-2.0.md](02-enterprise-flat-2.0.md) | Teljes vizuális specifikáció (tokenek, elevation, tipó…) |
| [03-ux-certainty-first.md](03-ux-certainty-first.md) | UX alacsony digitális rutinra / gyenge munkamemóriára |
| [04-components.md](04-components.md) | Kötelező komponensminták (PageHeader, DataTable, FormField…) |
| [05-data-performance.md](05-data-performance.md) | Vercel + Supabase, táblák, query, virtualizáció |
| [06-copy-hungarian.md](06-copy-hungarian.md) | Magyar UX writing szabályok |
| [07-checklist.md](07-checklist.md) | Fejlesztői / PR checklist |
| [08-separation-boundaries.md](08-separation-boundaries.md) | **Külön app** — nincs kód legacy-ból |
| [09-keyboard-and-data-entry.md](09-keyboard-and-data-entry.md) | Billentyűzetes flow, scanner, Excel paste |
| [10-permissions-and-tenancy.md](10-permissions-and-tenancy.md) | Jogosultság, tenant-váltás, impersonation |
| [11-empty-tenant-and-onboarding.md](11-empty-tenant-and-onboarding.md) | Első 20 perc, empty state, import |
| [12-offline-conflict-and-recovery.md](12-offline-conflict-and-recovery.md) | Mentési hiba, draft, konkurens szerkesztés |
| [13-numbers-units-formats.md](13-numbers-units-formats.md) | Pénz, ÁFA, egységek, kerekítés |
| [14-responsive-and-devices.md](14-responsive-and-devices.md) | Desktop / tablet / phone szabályok |
| [15-print-and-documents.md](15-print-and-documents.md) | Print, PDF, címke, fekete-fehér olvashatóság |
| [16-reference-screen.md](16-reference-screen.md) | Lista + űrlap etalon képernyő-spec |
| [17-saas-architecture.md](17-saas-architecture.md) | **Komplett SaaS struktúra** — deploy, tenancy, platform gerinc, DR |
| [18-midday-visual-reference.md](18-midday-visual-reference.md) | **Vizuális north star** — Linear light + Midday ritmus, no AGPL copy |
| [19-supabase-setup.md](19-supabase-setup.md) | **Supabase auth + tenancy** setup (env, SQL, seed) |
| [20-session-snapshot.md](20-session-snapshot.md) | **P2 session snapshot** — aláírt cookie, lean middleware |
| [20-partner-portal.md](20-partner-portal.md) | **Partner portal** — online asztalos, add-on, fázisok |
| [52-partner-turinova-host-prep.md](52-partner-turinova-host-prep.md) | Partner host `turinova.hu` előkészítés (staff marad app.optinova) |
| [21-platform-ops.md](21-platform-ops.md) | **Platform ops** — 1–2 fős üzem, P0 döntések, admin host |
| [22-performance-playbook.md](22-performance-playbook.md) | **Lightning-fast fenntartás** — P0–P2 döntések, mérés, regresszió |
| [23-lapszabaszat-addon.md](23-lapszabaszat-addon.md) | Lapszabászat add-on — entitlements, nav, deps |
| [24-beszerzes-workflow.md](24-beszerzes-workflow.md) | **Beszerzés workflow** — beszállító → rendelés → beérkezés → készlet; edge case-ek |
| [25-warehouses.md](25-warehouses.md) | Raktárak MVP |
| [26-beerkezesek.md](26-beerkezesek.md) | Beérkezések + stock receive |
| [27-keszlet-atadasok.md](27-keszlet-atadasok.md) | **Áttárolás + mozgások** — azonnali transfer, ledger lista |
| [28-ertekesites-workflow.md](28-ertekesites-workflow.md) | **Értékesítés** — manuális sale, kedvezmény, fizetés, stock out; POS/webshop-ready |
| [31-pos-muszakzaras.md](31-pos-muszakzaras.md) | **POS műszak** — pénztár, zárás, audit |
| [32-arajanlat-workflow.md](32-arajanlat-workflow.md) | **Termék árajánlat** — papír → eladás; külön a lapszabászattól |
| [33-packages-and-addons.md](33-packages-and-addons.md) | **Csomagok** — Bolt / Bolt+ / Pro / Műhely (árak) |
| [46-csomagok-funkcio-matrix.md](46-csomagok-funkcio-matrix.md) | **Funkció×csomag mátrix** — CloudERP-mélység, route + edge |
| [34-jelenlet-addon.md](34-jelenlet-addon.md) | **Jelenlét** — dolgozók, naptár, távollét, Pi terminál |
| [jelenlet-pi.md](jelenlet-pi.md) | Jelenlét terminál sync (platform-managed) |
| [53-jelenlet-pi-modul-atallas.md](53-jelenlet-pi-modul-atallas.md) | **Terv:** Pi átállítása a modul-appra (3 végpont + Pi adatréteg csere, tenanthoz kötött eszköz) |
| [54-partner-feedback-ux.md](54-partner-feedback-ux.md) | **Partner visszajelzés** — NPS 0–10 (90 naponta) + mindig elérhető javaslat + platform inbox |
| [55-google-cegprofil.md](55-google-cegprofil.md) | **Google cégprofil** — értékelő link, `/g/{kód}`, státusz/QR/SMS/partner értékeléskérés |
| [56-jelenlet-esp32-kr602m.md](56-jelenlet-esp32-kr602m.md) | **Jelenlét ESP32 + KR602M** — Pi+touch helyett; BOM, bekötés, elnapolt hardver |
| [35-home-kpis.md](35-home-kpis.md) | **Home KPI-k** — jégelt lista (kereskedő Alap + addonok) |
| [36-szamlazas-workflow.md](36-szamlazas-workflow.md) | **Számlázás** — Számlázz.hu Agent, `/szamlak` (Alap) |
| [37-lapszabaszat-quote-workflow.md](37-lapszabaszat-quote-workflow.md) | **Lapszabászat ajánlat→gyártás** — státusz, detail CTA, hol mit |
| [72-szabas-gyartasba-adas-pipeline.md](72-szabas-gyartasba-adas-pipeline.md) | **Szabástérkép Gyártásba adás** — egy gomb (Turinova pipeline + Korpusz) |
| [38-agent-commerce.md](38-agent-commerce.md) | **Agent-ready B2C bolt** — PDP + checkout, Stripe wallet, feed/LLM adat |
| [39-webshop-addon.md](39-webshop-addon.md) | **Webshop add-on** — W1 aktív (`WEBSHOP_ENABLED`); részletek [50](50-webshop-w1.md); archív kereső v2: `archive/webshop` |
| [40-storefront-catalog-ai.md](40-storefront-catalog-ai.md) | **Storefront katalógus + AI** — `/bolt`, kereső, szűrők, JSON-LD graph, feedek, Agent Top kapu |
| [41-webshop-legal.md](41-webshop-legal.md) | **Webshop jogi oldalak** — generált ÁSZF/adatkezelés/elállás…, online elállás, verziók, Webshop → Jogi oldalak / Elállások |
| [42-ugyfelrendeles.md](42-ugyfelrendeles.md) | **Ügyfélrendelés** — special order, 4 státusz, PO + foglalás + SMS (Alap) |
| [43-atveteli-blokk.md](43-atveteli-blokk.md) | **Átvételi blokk** — Opti hőnyomtató elismervény, Lapszabászat ajándék |
| [44-penzugy-finance.md](44-penzugy-finance.md) | **Pénzügy** — AR, ÁFA, export, kifiz Agent, soft-lock |
| [45-pda-pos-addon.md](45-pda-pos-addon.md) | **PDA POS add-on** — gombos kézi eladás + árellenőrzés, 7 900 Ft |
| [47-opti-panel-import.md](47-opti-panel-import.md) | **Opti panel import** — szöveg + Anthropic kép; csak Szál/Kereszt/Db; certainty UI |
| [48-nav-inbound-ap.md](48-nav-inbound-ap.md) | **NAV bejövő AP** — backlog ötlet: inbox, match, spend/ár (később) |
| [49-vonalkod-lap.md](49-vonalkod-lap.md) | **Vonalkód lap** — A4 PDF rács (irodai nyomtató); nem ZPL 33×25 |
| [50-webshop-w1.md](50-webshop-w1.md) | **Webshop W1** — plug-and-play Live + Agent Top (OpenAI 9), Stripe/W2/W3 fázisok |
| [57-partner-teya-card-payment.md](57-partner-teya-card-payment.md) | **Partner fizetés + számlázás** — utalás/Autokassza/IPN, Teya kártya, előleg/végszámla, tenant útmutató `/penzugy/utmutato` |
| [58-ios-vezetoi-app.md](58-ios-vezetoi-app.md) | **Vezetői iOS app** — SaaS tenant staff belép, saját cég riportok (Expo); kód: `vezetoi-mobile/` |
| [59-ios-vezetoi-ux.md](59-ios-vezetoi-ux.md) | **Vezetői iOS UX / wireframe** — Midday+Square+Shopify+Jobs; tab IA, hero Ma, Figyelem |
| [60-bolti-kiosk.md](60-bolti-kiosk.md) | **Bolti lapszab kiosk** — tenant `/k/[slug]`, önálló rendelés, UX mock → P1 persist |
| [61-bolti-kiosk-ux.md](61-bolti-kiosk-ux.md) | **Bolti kiosk UX / layout** — wizard, shell, él-tap, guardrail; mock teszt |
| [62-bolti-kiosk-pult-workflow.md](62-bolti-kiosk-pult-workflow.md) | **Kiosk → pult workflow** — draft, név+tel azonosítás, módosít → nyomtat → aláír → Megrendelés |
| [63-bolti-kiosk-raspberry-pi.md](63-bolti-kiosk-raspberry-pi.md) | **Bolti kiosk Raspberry Pi 5** — Imager, Chromium kiosk, dinamikus nyitvatartás (±5 perc), Wi‑Fi watchdog |
| [64-kezi-varolista.md](64-kezi-varolista.md) | **Kézi rendelések + kézi várólista** — beszerzés nélküli bolti rendelés, Megjött+SMS, átadás keresőből |
| [65-tenant-provisioning.md](65-tenant-provisioning.md) | **Új tenant létrehozás (terv)** — jelenlegi flow hiányai, bulletproof RPC + wizard, alapadat seed szintek, read_only |
| [66-nav-osa-opg-lekerdezes.md](66-nav-osa-opg-lekerdezes.md) | **NAV lekérdezés** — OSA/OPG; P0 UI `/beallitasok/nav` + `/penzugy/forgalom`; offline `nav-exports/` |
| [67-ar-figyelo.md](67-ar-figyelo.md) | **Ár figyelő** — NAV bejövő tétel → sheet/linear törzsár javaslat; Pult menü + badge |
| [68-soft-keszlet-archived.md](68-soft-keszlet-archived.md) | **Soft készlet ARCHÍV** — számla szerinti közelítő egyenleg; UI + írás kikötve (nyitó nélkül félrevezető volt) |
| [69-platform-ownership.md](69-platform-ownership.md) | **Platform tulajdon** — Mező Dávid EV; domain + Vercel + infra checklist |
| [70-freemium-ingyenes-csomag.md](70-freemium-ingyenes-csomag.md) | **Freemium** — Ingyenes csomag + kiegészítők; implementáció + teszt sorrend (terv) |
| [71-self-serve-ingyenes-register.md](71-self-serve-ingyenes-register.md) | **Self-serve Ingyenes** — `/register`, plan SQL, seat=1, home checklist |

**Forrásigazság sorrend:** `07-checklist` betartása = a többi doc összefoglalója. Konfliktusnál: overview → ux → **18 vizuális sűrűség** → flat 2.0 színek → stack. Tenancy / deploy: **`17`**. Platform tulajdon: **`69`**. Auth setup: **`19`**. Partner (asztalos): **`20-partner-portal`**. Partner visszajelzés: **`54`**. Session snapshot: **`20-session-snapshot`**. Platform ops: **`21`**. Teljesítmény: **`22`** (+ `05`). Beszerzés domain: **`24`**. Csomagok ár: **`33`**. Freemium / Ingyenes terv: **`70`**. Self-serve register: **`71`**. Funkció mátrix: **`46`**. Jelenlét: **`34`**. ESP32/KR602M hardver: **`56`**. Home KPI: **`35`**. Számlázás: **`36`**. Lapszabászat quote pipeline: **`37`**. Agent commerce: **`38`**. Webshop add-on: **`39`** + W1 **`50`**. Ügyfélrendelés: **`42`**. Átvételi blokk: **`43`**. Opti panel import: **`47`**. NAV bejövő AP (backlog): **`48`**. NAV OSA + OPG lekérdezés (offline): **`66`**. Vonalkód lap (A4 PDF): **`49`**. Partner Teya kártya / auto számlázás: **`57`**. Vezetői iOS (tenant riport): **`58`**. UX/wireframe: **`59`**. Bolti kiosk: **`60`** + UX **`61`** + pult workflow **`62`**.
