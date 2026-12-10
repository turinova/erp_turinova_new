# 69 — Platform tulajdon / üzemeltető

**Állapot:** 2026-12-10 — zárolt.  
**Kapcsolat:** [17](17-saas-architecture.md) · [21](21-platform-ops.md) · [33](33-packages-and-addons.md) · [08](08-separation-boundaries.md)

---

## 0. Egy mondat

> A **modul-app SaaS platform** (szoftver, infrastruktúra, domain, brand üzemeltetés) jogi tulajdonosa és üzemeltetője: **Mező Dávid egyéni vállalkozó**. Domain és Vercel is az ő nevén.

**Nem** keverendő a tenant UI „owner” szerepkörével (az ügyfélcég belső adminja).

---

## 1. Platform vs tenant adat

| | Platform (EV) | Tenant ügyfél |
|---|---|---|
| Mi | Kód, deploy, domain, SaaS számlázás, platform ops | Cég törzs, forgalom, készlet, nyugták |
| Kié | **Mező Dávid EV** | Az adott tenant cég |
| Példa | `app.optinova.hu`, Vercel projekt, Supabase projekt | HIRÖS-ABLAK forgalom / termékek |

Tenant adatot a platform **üzemeltet** (RLS + backup), de **nem** veszi át tulajdonba.

---

## 2. Asset checklist (jelenlegi: EV)

| Asset | Tulajdonos / account | Elvárás |
|---|---|---|
| Domain (registrar + WHOIS) | Mező Dávid | Account holder = ő |
| DNS | ugyanaz | |
| Vercel (team + projekt + billing) | Mező Dávid = **Owner** | Members → Owner; számla rá |
| Supabase projekt | Mező Dávid org/account | |
| Git repo (ha van remote) | Mező Dávid admin | |
| Számlázz.hu / Teya / Resend / egyéb SaaS kulcsok | EV számlázási adat ahol értelmes | Secrets: Vercel env — ne commit |
| Szoftver IP | Saját kód | Midday/Cal/Dub product UI forrás **tilos** (AGPL) — lásd `18` |

Frissítsd ezt a táblát, ha account átkerül (pl. Kft).

### Jogi szövegek (marketing)

- Forrás: `lib/marketing/contact.ts` (`COMPANY_LEGAL`) + `content/legal/{impresszum,aszf,adatkezeles}.md`
- Publikus megjelenés: teljes cégadat **csak** `/impresszum` (+ ÁSZF / adatkezelés szövegben). Footer / kapcsolat / legal chrome: **csak link** Impresszumra (+ e-mail) — nincs adószám / cím / EV név a láblécben
- **TODO:** EV adószám + nyilvántartási szám pótlása az Impresszumban és `COMPANY_LEGAL.taxNumber` / `registrationNumber` mezőkben (ne a Kft. `11421386`)

---

## 3. Számlázás (SaaS díj)

- Előfizetés / kickstart / go-live → **EV számla** (amíg Kft nincs).
- Tenant self-serve fizetés **nincs** — manuális billing: [21](21-platform-ops.md), árak: [33](33-packages-and-addons.md).

---

## 4. Átállás Kft-re (később, nem kötelező most)

Ha Kft lesz a platform cégekötete:

1. Domain registrar → Kft  
2. Vercel team Owner + billing → Kft / új Owner user  
3. Supabase org → Kft  
4. Ügyfélszerződések + ÁSZF impresszum frissítés  
5. SaaS számlázás Kft-re  

Addig ez a doc marad az igazság: **EV Mező Dávid**.

---

## 5. Mit NEM jelent

- Tenant `owner` membership ≠ platform tulajdonos  
- Partner / asztalos fiók ≠ platform ownership  
- Ingyenes / próba tenant ≠ IP átadás  
- Hardveres ePG / Teya terminál = **harmadik fél** eszköze; a platform a szoftver + integráció

---

## 6. Agent / ops checklist

1. Új infra account → default: Mező Dávid EV.  
2. Vercel Owner-csere / projekt transfer előtt olvasd ezt a docot.  
3. Konfliktus „kié a domain / deploy?” → **ez a fájl nyer**.
