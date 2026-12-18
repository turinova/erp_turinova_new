-- 20261082_quote_cutting_plans_gepre_kuldve.sql
-- Sikeres „Kiküldés a gépre” időbélyeg + gépnév (ajánlat Megrendelés infó).

alter table public.quote_cutting_plans
  add column if not exists gepre_kuldve_at timestamptz,
  add column if not exists gepre_kuldve_kiadas integer,
  add column if not exists gepre_kuldve_machine_name text;

alter table public.quote_cutting_plans
  drop constraint if exists quote_cutting_plans_gepre_kuldve_kiadas_check;

alter table public.quote_cutting_plans
  add constraint quote_cutting_plans_gepre_kuldve_kiadas_check
  check (
    gepre_kuldve_kiadas is null
    or gepre_kuldve_kiadas >= 1
  );

comment on column public.quote_cutting_plans.gepre_kuldve_at is
  'Utolsó sikeres gépre írás (FS Access). ZIP tartalék nem állítja.';
comment on column public.quote_cutting_plans.gepre_kuldve_kiadas is
  'Melyik kiadás fájljai mentek a gépre.';
comment on column public.quote_cutting_plans.gepre_kuldve_machine_name is
  'Gépnév a kiküldéskor (snapshot).';
