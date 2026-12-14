-- L1b: ígért kész nap + esemény bővítés
-- Futtasd manuálisan a Supabase SQL editorban (20261072 után).
-- Naptár (évvége zárás): NE seedeld foglalási lyukból — a műhely mondja meg (Jelenlét UI).

-- 1) Ígéret a rendelésen
alter table public.quotes
  add column if not exists planned_ready_date date;

comment on column public.quotes.planned_ready_date is
  'L1b: pultnak ígért kész-nap (szabás + méretlépcső). Ügyfélnek csak ≥80% hit után.';

-- 2) production_suggestion_events bővítés (meglévő 20261072 tábla)
alter table public.production_suggestion_events
  add column if not exists planned_ready_date date;

alter table public.production_suggestion_events
  add column if not exists fm numeric(10, 2);

alter table public.production_suggestion_events
  add column if not exists edge_m numeric(10, 2);

alter table public.production_suggestion_events
  add column if not exists has_edge boolean;

alter table public.production_suggestion_events
  add column if not exists same_day_override boolean not null default false;

alter table public.production_suggestion_events
  add column if not exists ready_date date;

alter table public.production_suggestion_events
  add column if not exists hit boolean;

comment on column public.production_suggestion_events.same_day_override is
  'Mentett gyártási nap = ma (kézi). Kiesik az elfogadási arányból.';

comment on column public.production_suggestion_events.hit is
  'Kész-jelöléskor: ready_date <= az első ígéret planned_ready_date. Csak L1b utáni rendeléseknél.';
