# 71 — Self-serve Ingyenes regisztráció (MVP)

**Állapot:** implementálva (kód) · SQL: futtasd manuálisan  
**Host:** `app.optinova.hu/register` (staff) — **nem** a partner `/partner/register`  
**Kapcsolat:** [70](70-freemium-ingyenes-csomag.md) · [65](65-tenant-provisioning.md) · [19](19-supabase-setup.md)

---

## 1. Mit csinál

1. Publikus `/register` — cégnév, e-mail, jelszó, telefon, ÁSZF.
2. Service role: tenant (`max_seats=1`, `access_until=2099-12-31`, `access_source=manual`) + owner user + membership.
3. Seed: `tenant_companies`, ÁFA, fizetési módok, egységek, díjtípusok, gyártók (GPSR), beszállítók (6), termékek (12 + kép), ügyfelek (6), **POS gyorstermék (2)**, **5 demo eladás + 3 árajánlat**, **demó A4 vonalkód lap**, `tenant_onboarding`.
4. Plan: `ingyenes` → materialize entitlements.
5. Auto login → `/auth/session-bootstrap` → `/home`.

**Nem része az MVP-nek:** adószám a regisztráción (Cégadatok), PDA POS, tábla/szálas anyag, SMS addon, Google értékelés, partner host, műszakok, napi zárás, számlázás.  
Ügyfél űrlap: SMS értesítés csak `/beallitasok/sms` joggal; értékelés-kérő SMS csak `/beallitasok/google-ertekelesek` joggal.  
POS: anyag chip/keresés csak lapszab + tábla/szálas page joggal; PDA gomb csak `pda_pos` + `/pos/pda`.  
Készlet UI (hiány szöveg, oszlop, „Elöl a készletes”, stock block, beállítás) csak `/keszlet/nyito` vagy `/keszlet/mozgasok` joggal; sale → stock out a DB-ben marad (C1). Kilépés: `/ertekesitesek` ha van, különben `/home`.  
Számla a fizetésnél / billing dialóg / invoice action csak `/beallitasok/szamlazas` joggal; Ingyenes seed: `show_invoice_button=false`.  
Értékesítések/árajánlatok: `/ertekesitesek` (árajánlatok parent prefix); számla/díjbekérő CTA és készlet UI ugyanazzal a gatel; műszakok gomb csak `/ertekesitesek/muszakok` joggal.  
Vonalkód lap: `product_labels` + `/torzsadatok/vonalkod-lap` (A4 PDF; a terméklista 33×25 ZPL gomb is ezzel nyílik).

---

## 2. SQL (manuális)

```bash
# Supabase SQL editor vagy CLI:
modul-app/supabase/migrations/20261050_product_plan_ingyenes.sql
modul-app/supabase/migrations/20261051_ingyenes_adonem.sql
modul-app/supabase/migrations/20261052_ingyenes_fizetesi_modok.sql
modul-app/supabase/migrations/20261053_ingyenes_egysegek.sql
modul-app/supabase/migrations/20261054_ingyenes_dij_tipusok.sql
modul-app/supabase/migrations/20261055_ingyenes_gyartok.sql
modul-app/supabase/migrations/20261056_ingyenes_gyartok_gpsr.sql
modul-app/supabase/migrations/20261057_ingyenes_beszallitok.sql
modul-app/supabase/migrations/20261058_ingyenes_termekek.sql
modul-app/supabase/migrations/20261059_ingyenes_media.sql
modul-app/supabase/migrations/20261060_ingyenes_ugyfelek.sql
modul-app/supabase/migrations/20261061_ingyenes_pos.sql
modul-app/supabase/migrations/20261062_ingyenes_pos_no_invoice.sql
modul-app/supabase/migrations/20261063_ingyenes_ertekesitesek.sql
modul-app/supabase/migrations/20261064_ingyenes_vonalkod_lap.sql
modul-app/supabase/migrations/20261065_ingyenes_fix_ean_barcodes.sql
```

`20261050`–`56` törzs.  
`20261057` Beszállítók jog + 6 placeholder (HU/AT/PL/UK).  
`20261058` Termékek jog + 12 placeholder (gyártó/beszállító/egység/ÁFA/ár + `/images/free-seed/`).  
`20261059` Média jog. Új regisztrációnál a TS seed feltölti a képeket a `tenant-media` bucketbe + `media_files`.  
`20261060` Ügyfelek jog + 6 placeholder (SMS / review consent off).  
`20261061` POS + POS beállítások + 2 gyorstermék (VZ-LED-01, ZS-POLC-02).  
`20261062` Ingyenes `show_invoice_button=false`.  
`20261063` Értékesítések jog + demo E-SEED / A-SEED (5 eladás, 3 árajánlat).  
`20261064` Vonalkód lap + `product_labels` + demó A4 lap (6 seed SKU).  
`20261065` Seed EAN check digit javítás (címke + A4 előnézet).

Feature set:

- `/home`
- `/beallitasok/profil`
- `/beallitasok/cegadatok`
- `/beallitasok/felhasznalok`
- `/torzsadatok/rendszer/adonem`
- `/torzsadatok/rendszer/fizetesi-modok`
- `/torzsadatok/rendszer/egysegek`
- `/torzsadatok/rendszer/dij-tipusok`
- `/torzsadatok/rendszer/gyartok`
- `/beszallitok`
- `/torzsadatok/alapanyagok/termekek`
- `/torzsadatok/rendszer/media`
- `/ugyfelek`
- `/pos`
- `/pos/beallitasok`
- `/ertekesitesek`
- `product_labels`
- `/torzsadatok/vonalkod-lap`

Ha a migráció nincs lefuttatva, a regisztráció hibát ad: *„Az Ingyenes csomag még nincs telepítve…”*.

---

## 3. Kódfájlok

| Fájl | Szerep |
|---|---|
| `src/lib/auth/self-serve-register.ts` | `registerSelfServeTenantAction` |
| `src/app/(auth)/register/page.tsx` | UI |
| `src/components/auth/register-form.tsx` | űrlap |
| `src/lib/supabase/middleware.ts` | `/register` publikus staff |
| `src/components/auth/login-form.tsx` | link a regisztrációra |
| `src/app/(app)/home/page.tsx` | freemium checklist ha nincs POS entitlement |
| `src/components/home/freemium-setup-checklist.tsx` | checklist UI |
| `src/components/users/users-client.tsx` | seat=1 copy |
| `src/lib/platform/entitlement-actions.ts` | `assignDefaultPlanAndMaterialize(..., planKey?)` |
| `src/lib/platform/plan-bundles.ts` | `ingyenes` plan key |

---

## 4. Teszt checklist

| # | Lépés | Elvárt |
|---|---|---|
| 1 | Futtasd `20261050` | `select key from product_plans where key='ingyenes'` → 1 sor |
| 2 | `app…/register` kitöltés | redirect `/home`, checklist |
| 3 | Cégadatok → adószám | checklist pipa |
| 4 | Felhasználók → Hozzáadás | disabled + Ingyenes copy |
| 5 | Logout → login | belépés OK |
| 6 | Dupla e-mail | „már foglalt” |
| 7 | Partner e-mail | foglalt / más e-mail üzenet |
| 8 | Meglévő Bolt tenant | változatlan menü (nem checklist) |

---

## 5. Zárolt döntések (MVP)

| # | Döntés |
|---|---|
| 1 | Self-serve **igen** (70 §6 #5 felülírva ehhez az MVP-hez) |
| 2 | Mezők: cégnév + e-mail + jelszó + telefon; adószám később |
| 3 | Seat = 1; access örök (`manual` + messzi dátum) |
| 4 | Feature set szándékosan szűk — bővítés külön PR (POS, cikk, címke) |
