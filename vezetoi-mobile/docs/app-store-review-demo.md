# App Store Review — demófiók + seed

Cél: az Apple reviewer belép `review@turinova.hu`-val, és **azonnal lát adatot** a Kezdőlapon, Jelenléten és Belépőkön (üres dashboard = 4.2 / 2.1 kockázat).

## Lépések (sorrendben)

### 1) Auth user (Dashboard — SQL előtt!)

1. Nyisd a **éles** Supabase projektet (ugyanaz, amit a preview/production app használ).
2. **Authentication → Users → Add user**
   - Email: `review@turinova.hu`
   - Password: válassz erőset (pl. `ReviewTurinova2026!`) — **írd fel**, ez megy a Review Notes-ba
   - ✅ **Auto Confirm User** (email confirmed)
   - ❌ Ne kapcsold be a MFA / 2FA-t
3. Mentés. Ellenőrzés: a user listában megjelenik, Confirmed.

> Ha az email már létezik: ne hozz létre újat — a seed SQL a meglévő usert köti a demó tenanthez. Állítsd be a jelszót (Reset password / Update user), és kapcsold ki MFA-t.

### 2) Seed SQL

1. Supabase → **SQL Editor → New query**
2. Másold be: [`app-store-review-demo-seed.sql`](./app-store-review-demo-seed.sql)
3. **Run**
4. A Notice / eredmény sorban látnod kell: `tenant_id=…`, `user_id=…`, `ok`

Ha hibát kapsz: `Nincs Auth user: review@turinova.hu` → lépés 1 hiányzik.

Újrafuttatás: a script **idempotens** (slug / email alapján upsertel, seed adatot töröl-újraír a demó tenantre).

### 3) Gyors ellenőrzés az appban

Telepített preview buildön:

1. Kijelentkezés → belépés: `review@turinova.hu` + a jelszó
2. Cég: **Turinova Review Demo**
3. Kezdőlap: legyen rendelés / ajánlat összeg
4. Jelenlét: mai nap, több dolgozó, van aki „bent”
5. Belépők: mai belépők > 0, eszköz nem „nincs”
6. Több → Adatkezelés / Támogatás / Fiók törlés

### 4) Review Notes (App Store Connect, angol)

```
Demo account (no 2FA / no MFA):
Email: review@turinova.hu
Password: <a 2. lépésben választott jelszó>

This is a B2B leadership app for Turinova ERP customers (multi-tenant).
Accounts are provisioned by the company admin — there is no public sign-up.
Account deletion request: More → "Fiók törlésének kérése" (email to info@turinova.hu).

Face ID / biometrics: optional. After sign-in the app does NOT force Face ID.
Enable/disable under More → Face ID. Use password anytime via "Jelszóval belépés".

Walkthrough:
1. Sign in with the demo account (email + password)
2. Home — today’s orders / quotes / foot traffic / “Bent most”
3. Jelenlét — attendance for today; tap days in the week strip
4. Belépők — visitor counts (Ma / 7 nap / Hónap)
5. Több — privacy policy, support, account deletion request, optional Face ID

Cold-start tested on physical iPhone (TestFlight release build): launch → sign-in
reachable offline/slow network without hang. Startup timeouts + error boundary added
after App Review “crashed after initial launch” report (build 6 had 0 TestFlight crashes).

Intended distribution: Unlisted App (partner / customer leadership BYOD).
```

### 5) Production build (kész) + submit

Production IPA (buildNumber **3**):  
https://expo.dev/accounts/turinova/projects/vezetoi-mobile/builds/a7a068fa-c90f-4efc-b5f5-529c2c876ac0

**Submithez kell egy App Store Connect app** (még nincs `ascAppId` az `eas.json`-ban):

1. [App Store Connect](https://appstoreconnect.apple.com) → **My Apps → + → New App**
   - Platforms: iOS  
   - Name: **Turinova Admin**  
   - Primary language: Hungarian  
   - Bundle ID: `hu.optinova.vezetoi`  
   - SKU: `vezetoi-mobile`  
   - User Access: Full Access  
2. Az app oldal URL-jéből / App Information → **Apple ID** (szám) = `ascAppId`
3. Tedd az `eas.json` `submit.production` alá:
   ```json
   "submit": {
     "production": {
       "ios": { "ascAppId": "XXXXXXXXXX" }
     }
   }
   ```
4. Majd:
   ```bash
   cd vezetoi-mobile
   npx eas-cli submit -p ios --id a7a068fa-c90f-4efc-b5f5-529c2c876ac0 --non-interactive
   ```
5. ASC → a verzió → **App Privacy**, képernyőképek (6,9"), Support URL, Privacy Policy:  
   `https://app.optinova.hu/adatkezelesi-tajekoztato`  
   Review Notes: fenti demó sablon + *Intended for unlisted distribution.*
6. Submit for Review → utána [Unlisted kérvény](https://developer.apple.com/support/unlisted-app-distribution/)

## Demó adatok (mit hoz létre a SQL)

| Terület | Tartalom |
|--------|----------|
| Tenant | `Turinova Review Demo` / slug `app-store-review` |
| Tagság | owner, active |
| Entitlement | jelenlét, belépők, lapszabászat oldalak |
| Jelenlét | 8 dolgozó + mai / elmúlt napok attendance |
| Belépők | 1 eszköz + crossings (ma + előző napok) |
| Rendelés / ajánlat | demó customer + quotes (ordered + draft) |

**Ne** használd éles ügyfél tenantet — ez külön demó cég.
