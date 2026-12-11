# 20 — Partner portal (online asztalos rendelés)

**Állapot:** Fázis 0–8 (platform áttekintés GMV/partner KPI + partnerek lista). Tovább: staff szűrők.

Kapcsolódó: `17-saas-architecture.md`, `08-separation-boundaries.md`, `19-supabase-setup.md`.  
**Bankkártya (Teya) + automatikus előleg/végszámla:** [57-partner-teya-card-payment.md](57-partner-teya-card-payment.md) — C1 credential kész; checkout/webhook/auto számla hátra.  
Legacy ötletforrás (nem kód): `customer-portal` — regisztráció, cégválasztó, Opti → submit.

---

## 1. Egy mondatos döntés

> **Asztalosok (partnerek) a `turinova.hu`-n regisztrálnak (Nov 9+; addig / legacy: `optinova.hu`), nem tenant seat-ek; a kiválasztott cég anyagával/árával Optiznak; első draft mentéskor létrejön a cég ügyféltörzsében a linked customer; beküldés = draft + `portal_submitted_at`, staff az `app.optinova.hu`-n Online jelzéssel látja (staff domain egyelőre nem költözik).** A tenant ezt **add-onként** kapcsolja.  
> Host előkészítés: [52-partner-turinova-host-prep.md](52-partner-turinova-host-prep.md).

---

## 2. Host / szerep

| Host | Ki | Auth | Publikus URL |
|------|-----|------|----------------|
| `app.optinova.hu` | Tenant staff | `tenant_memberships` + seat/session | `/login`, `/home`, … (**marad**; nem `app.turinova` most) |
| `turinova.hu` (+ `www`) | Partner (asztalos) — **prod Nov 9+** | `partner_profiles` — **nem** membership, **nem** seat | `/login`, `/home`, `/opti`, … (tiszta; belső rewrite → `/partner/*`) |
| `optinova.hu` (+ `www`) | Partner — legacy / dev alias | ugyanaz | ugyanaz, amíg a forgalom át nem megy |

Staff single-login kick / logout: `staffLoginPath(surface)` — partner hoston **`/ceges-belepes`**, soha partner `/login` (path-ambiguity).

Egy Vercel deploy, middleware host alapján.  
**V1:** ugyanaz az email **nem** lehet staff + partner egyszerre.  
**Nincs átlinkelés** a két login között — rossz fióktípusnál csak szöveges hiba a helyes domainnel.

Local: `partner.localhost` vagy `MODUL_AUTH_SURFACE=partner` → clean URL-ek; staff hoston a `/partner/*` path-mode megmarad fejlesztéshez.

---

## 3. Partner UI (későbbi fázisok)

Kezdőlap · Kereső · Opti · Ajánlatok · Megrendelések · Beállítások.  
**Out of V1:** NETTFRONT, Ügyfélajánlat, SMS, kedvezmény-mátrix (SKU/ügyfél), widget, legacy 400-as migráció.  
**Bent V1+:** tenant-szintű **Online kedvezmény** (−% / −Ft) portal Opti ajánlatokra — lásd §4 / 5b.

---

## 4. Üzleti flow (zárolt)

1. Partner regisztrál → `partner_profiles`.
2. Nyilvános listából választ tenanthoz (csak ahol add-on + `active`).
3. Kereső / Opti = annak a tenantnak törzse + árazása.
4. **Első draft mentés (modell A)** → `ensure_partner_customer(tenant_id)` → `customers` + `quotes` (`source=portal`, `status=draft`, `portal_submitted_at` null).
5. **Beküldés** → kötelező fizetési mód (tenant aktív + `partner_visible` `payment_methods` + comment); **szerver árellenőrzés** a mai katalógushoz (`partner-price-check.ts`): eltérésnél a beküldés megáll („Nyisd meg és mentsd újra”). Snapshot: `preferred_payment_method_id/name/comment`; `portal_submitted_at = now()`; status marad `draft`; **partner** nem szerkeszthet tovább; **staff** Optiban / detailen úgy kezeli, mintha saját ajánlat lenne (`draft`\|`ordered`). (Szándék ≠ `quote_payments`.)
5b. **Online kedvezmény (opcionális):** `/beallitasok/partner` → `online_discount_*` (−% max 50 vagy −Ft). Portal Opti mentéskor (`savePartnerOptiQuote` / staff `saveOptiQuote` ha `source=portal`) automatikus `quote_fees` credit: név „Online kedvezmény”, `comment=system:partner_online_discount`. Bázis = lapszabászat + termék; egyéb díjak nélkül. Soft-delete a settingsből kapcsolható ki (kézi törlés tiltva). Nyitott draft a következő mentéskor frissül. Staff saját (`source=opti`) ajánlatra **nem** vonatkozik. Migráció: `20261068_partner_online_discount.sql`.
6. **Automatikus díjbekérő (opcionális):** `/beallitasok/partner` → `auto_proforma_on_transfer` + `auto_proforma_due_days`. Átutalás + Agent kulcs + kapcsoló → beküldés után `after()` + service role kiállít díjbekérőt (`runAutoProforma`). Állapot: `quotes.auto_proforma_*`. Hiba / hiányos számlázási adat → `failed` / `skipped`, staff újraküldés az ajánlat detailen. **Ops:** service role + `CRON_SECRET` + cron `GET /api/cron/auto-proforma` (Bearer) — pending ~2 perc után rescue, stuck processing ~10 perc → `failed`. Díjbekérő mehet rendelésszám nélkül is (beküldött portal quote, Számlázz rendelésszám = ajánlatszám).
7. Staff: Online / Új beküldés (home inbox, díjbekérő oszlop) → meglévő convert → order / gyártás; preferred mód előválasztás / megjelenítés. Beküldött ajánlatot **ne törölj** — **Archívumba** (`archived_at`): eltűnik az aktív `/ajanlatok` + home inboxból (`?archived=1` chip), partnernél megmarad (open szűrőből kiesik; closed/all + detail badge). Convert → order törli az archívumot. Élő díjbekérőnél archívum **nem** sztornóz (confirm figyelmeztet).
8. Partner Megrendelések: `portal_submitted_at IS NOT NULL` (+ későbbi státuszok). Partner díjbekérő szöveg **csak** `quotes.auto_proforma_status`-ból (`partnerAutoProformaCopy`); átutalás önmagában nem ígér díjbekérőt. Draft + `issued` → „Fizetésre vár (díjbekérő elküldve)”; detailen badge + mondat; `failed`/`skipped` → „A díjbekérőt a cég intézi.” (belső ok nélkül). **Manuális staff díjbekérő** portal beküldött ajánlaton szintén `auto_proforma_status=issued` (partner tábla = valóság).
9. **Számlázási kapu (auto díjbekérő):** átutalás + auto ON + hiányos cím/e-mail → beküldés **tiltva**, warning + „Számlázási adatok kitöltése” → `/beallitasok?return=…#szamlazas`. Szerver: `billing_incomplete`. Mentés után `ensure_partner_customer` sync + quote billing snapshot + return `?submit=1` újra nyitja a dialógust. Auto futás előtt service role sync: `partner_profiles` → `customers` + quote snapshot (drift ellen).

Egy partner × egy tenant = **egy** `customers` sor (`partner_profile_id`). Másik cég = másik customer sor.

---

## 5. Entitlement

| Kulcs | Szerep |
|-------|--------|
| Feature `partner_orders` | Képesség (nem staff `page_key`) |
| Add-on `partner_orders` | „Online partner rendelés” — platform kapcsolja tenanton |

**Nincs** az Alap planban. Lista / katalógus / mentés csak ha `tenant_entitlements` tartalmazza + tenant `active`.

---

## 6. Adatmodell (Fázis 1)

| Elem | Megjegyzés |
|------|------------|
| `partner_profiles` | PK = `auth.users.id`; billing; `selected_tenant_id` |
| `customers.partner_profile_id` | Unique `(tenant_id, partner_profile_id)` élő sorokra |
| Név-unique | Csak staff ügyfelekre (`partner_profile_id IS NULL`) |
| `quotes.partner_profile_id` | Ki küldte |
| `quotes.portal_submitted_at` | Mentve vs beküldve |
| `quotes.preferred_payment_method_*` | Beküldéskori fizetési mód + comment snapshot |
| `quotes.auto_proforma_status/note/at` | Automatikus díjbekérő állapot (pending→processing→issued\|failed\|skipped) |
| `tenant_partner_settings.auto_proforma_*` | Kapcsoló + fizetési határidő nap |
| `tenant_partner_settings.online_discount_*` | Online kedvezmény (−% / −Ft) portal Opti ajánlatokra |
| `payment_methods.kind` + `partner_visible` | Fix rendszer módok (cash/card/transfer/szep_card/cod); nincs törlés / átnevezés |
| `ensure_partner_customer(uuid)` | Idempotens RPC (email merge, revive, insert) |

RLS váz: partner saját profil; saját portal quote-ok; katalógus SELECT csak `selected_tenant` + add-on; staff policy változatlan. Production / order írás csak membership.

---

## 7. Implementációs fázisok (kézi teszt stopokkal)

| Fázis | Tartalom | Te teszteléd |
|-------|----------|--------------|
| **0** | Ez a doc | OK jel |
| **1** | Migration + add-on seed + RPC/RLS | SQL: add-on, RPC 2× → 1 customer |
| **2** | Host + auth kapu (`/partner/login|register`) | Regisztráció / staff↔partner tiltás; seat csak staff |
| **2b** | Regisztráció wizard: fiók + számlázás + default cég | 3 lépés, céglista API, validáció |
| **3** | Partner shell + Beállítások (jelszó, fióktörlés) | Profil mentés / jelszó / TORLES törlés |
| **4** | Partner Kereső (kapcsolt cég anyagai) | q + lista mint staff, detail link nélkül |
| **5** | Opti + draft A | Customer + hidden unsubmitted staff |
| **6** | Submit + lock + staff badge (+ partner listák) | Szerkesztés tiltva; Online badge |
| **7** | Partner detail (PDF + megjegyzés) + Megrendelések követés | Státusz / fizetés / `production_date`; gép nem partneren |
| **8** | Platform: partner lista/detail + GMV/aktivitás KPI | `ordered_at`; read-only partnerek |
| 9 | Keményedés | Külön |

---

## 8. Tesztchecklist — Fázis 1 (SQL)

Migráció: `supabase/migrations/20260331_partner_portal.sql`.

1. `product_features` / `product_addons` / `product_addon_features` — van `partner_orders`.
2. Tenanton add-on enable + materialize → `tenant_entitlements` tartalmazza `partner_orders`.
3. Partner user + `partner_profiles` sor (staff membership nélkül).
4. `select ensure_partner_customer('<tenant_id>')` kétszer → ugyanaz az `id`.
5. Meglévő emailű staff customer → második ensure **linkeli**, nem duplikál.
6. `tenant_accepts_partner_orders(id)` true csak active + entitlement mellett.

---

## 9. Tesztchecklist — Fázis 2

Local (staff host, pl. `localhost:3010`):

1. `/partner/register` → új email → `partner_profiles` sor + `/partner/home`
2. Ugyanazzal a fiókkal `/login` (staff) → hiba: partner fiók
3. Staff userrel `/partner/login` → hiba: céges fiók
4. Partner session mellett **nincs** `modul_session_nonce` kötelező (másik böngészőben is beléphet)
5. Staff belépés továbbra is single-session (nonce)
6. Opcionális: `MODUL_AUTH_SURFACE=partner` → `/login` redirect `/partner/login`

### Fázis 2b — regisztráció bővítés

1. `/partner/register` 3 lépés: fiók → számlázás → cég
2. Mobil kötelező; adószám/cégjegyzék → cím kötelező
3. `GET /api/partner/companies` csak `partner_orders` + active tenanteket ad
4. Profilban `selected_tenant_id` + billing mezők kitöltve
5. Home mutatja a cég **nevét**, nem csak UUID-t

### Fázis 3 — Beállítások

1. `/partner/beallitasok` — profil + cég mentés
2. Jelszócsere (jelenlegi ellenőrzés)
3. Fiók törlés: `TORLES` + jelszó → auth user törlés; beküldött quote megmarad a cégnél
4. Shell nav: Kezdőlap + Beállítások élő; többi stub

### Fázis 4 — Kereső

1. Kapcsolt cég nélkül → figyelmeztetés + Beállítások
2. `q` keresés → kapcsolt tenant anyagai, árak
3. Nincs staff törzsadat detail link

### Fázis 5 — Opti + draft A

1. Migráció (opcionális, de ajánlott): `20260401_partner_generate_quote_number.sql`
2. `/partner/opti` — kapcsolt cég anyag + élzáró + vágási díj
3. Optimalizálás + mentés → `ensure_partner_customer` + `quotes.source=portal`, `portal_submitted_at` null
4. Q-szám: RPC ha elérhető, különben service-role allokáció (`partner-quote-number.ts`)
5. Második mentés ugyanarra a `quote_id`-re frissít
6. Staff `/ajanlatok` **nem** listázza az elküldetlen portal draftot
7. Staff detail URL → 404 / nincs a nem beküldött portal draft

### Fázis 6 — Beküldés + listák + Online

1. `/partner/ajanlatok` — elküldetlen draftok; részleteken Beküldés / Törlés
2. Beküldés → `portal_submitted_at`; **partner** nem szerkeszthet tovább
3. **Staff** a beküldött portal ajánlatot Optiban (`/opti?quote_id=`) úgy szerkesztheti, mint saját draft/order-t (`draft`\|`ordered`). A `portal_submitted_at` **nem** staff-lock (`lib/quotes/portal-opti-edit.ts`, `getQuoteForOptiEdit`). Élő díjbekérő + összegváltozás → mentés confirm; aktív előleg/végszámla → mentés tiltva.
4. `/partner/megrendelesek` — beküldött tételek (olvasható)
5. Staff `/ajanlatok` — megjelenik + **Online** badge
6. Opti mentés után redirect → partner Ajánlatok (partner) / staff detail

### Fázis 7 — Detail + Megrendelések követés

1. Partner detail (PDF, megjegyzés) staff layouttal
2. `/partner/megrendelesek`: Fizetés + Státusz badge (partner label/tone) + **Gyártás** = csak `production_date`
3. Detail: fizetés badge partnernek; gyártás dátum; **gyártógép / vonalkód nem** partneren
4. Label: Beküldve / Megrendelve / Gyártásban / Gyártás kész / Átadva / Törölve (`partner-status-labels.ts`)
5. Tone: `ready` = success, `ordered` = info
6. `quotes.project_name` — Opti + detail szerkesztés; **max 40** karakter; lista a szám alatt; **PDF fejlécen** (ha meg van adva)
7. Partner megrendelés detail: befizetés lista (összeg, dátum, mód) + fizetve/hátralék; belső comment rejtve
8. Partner listák (`partner-quotes-list-client.tsx`):
   - **Beküldött rendeléseim:** KPI sáv (Elvihető · Gyártásban · Fizetendő hátralék · Idén beküldve; kattintható szűrők) + URL `status` chip (`open` default · `ready` · `in_production` · `due` · `closed` · `all`; keresésnél mindig `all`). Oszlopok: Rendelés · Állapot (badge + következő lépés mondat) · Fizetendő · Összeg · „Részletek”.
   - **Ajánlataim:** KPI (beküldetlen db · összérték · legrégebbi). Sorakció: „Szerkesztés” (Opti) + „Beküldés…” (`PartnerSubmitDialog` a listából).
   - Egy kapcsolt cég egyszerre, de váltás után régi sorok más céghez tartozhatnak → „Cég: X” csak eltérő cégnél; másik cég draftja nem küldhető be / szerkeszthető („Cég váltása” link).
   - Az egész sor kattintható → detail.
9. Partner kezdőlap (`components/partner/home/*`), célcsoport: 50+ asztalos, kevés IT rutin:
   - Sorrend: archívum sáv (customer-portal régi adatok, `lib/partner/archive-notice.ts`, nem bezárható, `ARCHIVE_UNTIL_ISO` után eltűnik) → napszakos üdvözlés + „Cég váltása” → 4 teli csempe (Új rendelés = egyetlen primary, Ajánlataim, Rendeléseim, Anyagkereső) → **visszajelzés sáv** (NPS 0–10 90 naponta, egyébként mindig elérhető javaslat; lásd [54](54-partner-feedback-ux.md)) → Legutóbbi rendeléseim (5) + Kapcsolat (cím/útvonal, email, web, nyitvatartás „Most nyitva / Zárva”; **nincs** telefonszám a Kapcsolat kártyán) → „Hogyan működik?” (nyitva, ha nincs beküldött rendelés) → GYIK (csukva).
   - **Szándékos kivétel a `02`/`18` sűrűség alól, csak ezen az oldalon:** 15px törzs, 26px H1, 44px fő gombok; teli színes csempék (`--tile-*` token, nav domain hue, fehér szövegre ≥4.5:1). Gradiens / glow továbbra is tilos.
   - Nincs „teendő” blokk (döntés). Időfüggő szöveg (napszak, nyitva, archívum) szerveren számolva → nincs hydration eltérés.
   - Edge: nincs kapcsolt cég → „Cég kiválasztása” kártya a csempék helyén; cég nem fogad rendelést → szürke Opti csempe + telefon; hiányzó elérhetőség / nyitvatartás → sorok elrejtve.
   - Nyitvatartás: `tenant_companies.opening_hours` (jsonb, `mon..sun → [{from,to}]`) + `opening_hours_note` — migráció `20260635`, szerkesztő: staff Cégadatok → Nyitvatartás. Logika + teszt: `lib/opening-hours.ts`.

### Fázis 8 — Platform KPI + partnerek

1. `/platform` — Aktivitás / GMV (HUF) / Partner sáv; 7 nap Δ
2. Megrendelés KPI: `quotes.ordered_at` (migráció `20260404`)
3. `/platform/partnerek` lista + detail (disable / unlink / set tenant)
4. Attention / Teendők: partner cég nélkül / sosem login / kikapcsolva
5. Tenant detail: GMV 30 nap, linked partners, portal beküldés 30 nap

---

## 10. Explicit NEM (V1)

- Partner seat / `app_user_sessions`
- Staff + partner ugyanaz az email
- Beküldés után partner edit
- Dual-DB / legacy portal bridge
- Kódimport `customer-portal`-ból
- Partneren gyártógép / vonalkód megjelenítés
- Partner befizetés rögzítés / belső payment comment
- Auth ban partner disable-nél (csak app-szintű `status`)
- Resend / saját mailer a reset/invite-hez (Supabase Auth email)

---

## 11. Legacy migráció (customer-portal → partner)

**Cél:** a régi `portal_customers` fiókok előre létrejönnek a SaaS Auth + `partner_profiles` alatt; **nincs** tömeges „itt a jelszavad” email. Az első belépés = egyszeri jelszó-beállítás.

| | |
|---|---|
| Forrás CSV | `scripts/data/portal_customers.csv` (PII — gitignore) |
| Default tenant | Hírös-Ablak Kft. `45dd7c02-28e9-4f4a-b74c-704f63437927` |
| Legacy company | `fa023793-d212-4a6c-9a2b-b3c1e9f94ea2` → fenti tenant |
| Schema | `20260569_partner_must_set_password.sql` (`must_set_password`, `legacy_portal_customer_id`) |
| Script | `scripts/migrate-portal-partners.mjs` |

### Futtatás

1. SQL: `20260569_partner_must_set_password.sql`
2. Hírös: `partner_orders` entitlement + `tenant_accepts_partner_orders` = true
3. Dry-run: `npm run migrate:portal-partners -- --dry-run`
4. Smoke: `npm run migrate:portal-partners -- --apply --limit=5`
5. Teljes: `npm run migrate:portal-partners -- --apply`

Report: `scripts/import-reports/portal_partners_*.csv` (gitignore).

### First-login UX

1. Partner `/login`: ha az emailhez `must_set_password = true` (blur vagy hibás jelszó) → soft szöveg + **claim űrlap** (új jelszó + megerősítés; ha van mobil a profilban → utolsó 4 számjegy).
2. `partnerClaimPasswordAction`: service-role `updateUserById` (password + email_confirm) → `must_set_password = false` → `signInWithPassword` → home. **Nincs recovery email** az első belépéshez.
3. Rate limit: email + IP, max 5 / óra / instance. Staff membership → tiltva. `disabled` → tiltva.
4. Tartalék: „Elfelejtetted a jelszavad?” → recovery email. **Supabase Reset password template (kötelező SSR):**  
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/uj-jelszo`  
   (ne `{{ .ConfirmationURL }}` / PKCE — más böngészőben elbukik). Site URL = `https://turinova.hu`.  
   `/auth/confirm` először `verifyOtp(token_hash)`, cookie a redirect response-on; `code` csak legacy.
5. Nincs „Hibás jelszó” elsődleges üzenet migrált fióknál.

### Explicit NEM (P0)

- Régi Auth jelszó-hash másolása (másik Supabase projekt)
- NETTFRONT / portal quote történet
- Workshop logo data URL
- Tömeges jelszó-email
- First-login primary path = Supabase PKCE recovery email (törékeny mobil/www)

## 12. Email megerősítés (regisztráció)

**Supabase (prod):** Confirm email = ON · Custom SMTP feladó `noreply@turinova.hu` · Site URL `https://turinova.hu` · Rate limit (emails/óra) ≥ 30.  
**Confirm signup template:** `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup&next=/home` (nem `ConfirmationURL`).

| Eset | Viselkedés |
|---|---|
| Új regisztráció | `signUp` → profil insert → „Nézd meg a postaládádat” képernyő (cím, spam tipp, újraküldés 60 mp várakozással, „Kezdd újra”) |
| Link katt | `verifyOtp` → session → `/home` (más eszközön is) |
| Link lejárt / már használt | `/login?reason=confirm_link` — a levelezők előre megnyitják a linket, a cím ilyenkor már megerősített → „egyszerűen lépj be” |
| Belépés megerősítés előtt | hibaüzenet + „Új levelet kérek” |
| Újraregisztrál megerősítés előtt | nincs hiba: új levél + postaláda képernyő (az első jelszó marad; elfelejtett jelszó is megerősít) |
| Megerősített fiók újraregisztrál | „Már van fiókod” + Belépés / Új jelszót kérek |
| Migrált (`must_set_password`) | regisztráció helyett „Lépj be, ott beállíthatod a jelszavad”; claim flow változatlan (`email_confirm: true`, nincs levél) |
| Recovery link hibás | változatlan: `/elfelejtett-jelszo?reason=link_invalid` |

Újraküldés: `partnerResendConfirmationAction` (`auth.resend type=signup`), mindig ugyanaz a válasz (nincs fiók-felderítés), migrált fióknak nem küld; in-memory limit 5 / óra / email és IP.
