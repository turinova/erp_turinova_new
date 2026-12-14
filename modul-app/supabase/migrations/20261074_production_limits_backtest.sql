-- L1c: géplimitek a valós napi fm 75. percentilisére (backteszt 2025-11 → 2026-12, Hírös).
-- Valós p50 / p75: Gyuri 168 / 199, Gabbiani 345 / 500, Sigma 511 / 640.
-- A régi limitek (160 / 380 / 550) a napok 44–55%-án alatta voltak a valós vágásnak,
-- a terhelés pedig nem jelezte előre a késést → a kemény limit csak feleslegesen tolta a napot.
-- Gyuri max_job_fm 20 → 30 (Gyuri munkák p95 = 31 fm; >20 fm találat 87% vs automata kis munkán 81%).
-- Csak akkor ír, ha még az induló (20261070) érték van beállítva — kézi módosítást nem írja felül.
-- Futtasd manuálisan a Supabase SQL editorban.

update public.production_machines
set usage_limit_per_day = 200, max_job_fm = 30, updated_at = now()
where deleted_at is null
  and machine_type = 'manual'
  and lower(name) like '%gyuri%'
  and usage_limit_per_day = 160
  and coalesce(max_job_fm, 20) = 20;

update public.production_machines
set usage_limit_per_day = 500, updated_at = now()
where deleted_at is null
  and machine_type = 'auto'
  and lower(name) like '%gabbiani%'
  and usage_limit_per_day = 380;

update public.production_machines
set usage_limit_per_day = 640, updated_at = now()
where deleted_at is null
  and machine_type = 'auto'
  and lower(name) like '%sigma%'
  and usage_limit_per_day = 550;

comment on column public.production_machines.max_job_fm is
  'Csak manual: max. egy megrendelés szabás fm (pl. Gyuri 30). NULL = a kézi gép nem kap javaslatot.';
