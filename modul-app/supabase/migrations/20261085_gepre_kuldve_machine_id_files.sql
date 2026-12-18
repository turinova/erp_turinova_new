-- 20261085_gepre_kuldve_machine_id_files.sql
-- Kiküldés: gép id + pontos fájlnevek; gépváltáskor törlési figyelmeztetés.

alter table public.quote_cutting_plans
  add column if not exists gepre_kuldve_machine_id uuid
    references public.production_machines (id),
  add column if not exists gepre_kuldve_files jsonb,
  add column if not exists gepre_torles_pending_files text[],
  add column if not exists gepre_torles_pending_machine_name text,
  add column if not exists gepre_torles_pending_at timestamptz;

comment on column public.quote_cutting_plans.gepre_kuldve_machine_id is
  'Melyik gép kapta az utolsó sikeres kiküldést (név mellett).';
comment on column public.quote_cutting_plans.gepre_kuldve_files is
  'Kiküldött fájlok: [{ "name": "...", "role": "program"|"list" }].';
comment on column public.quote_cutting_plans.gepre_torles_pending_files is
  'Régi gép fájlnevei, ha a törlés nem sikerült — tartós figyelmeztetés.';
comment on column public.quote_cutting_plans.gepre_torles_pending_machine_name is
  'Régi gép neve a törlési figyelmeztetéshez.';
comment on column public.quote_cutting_plans.gepre_torles_pending_at is
  'Mikor került be a törlési figyelmeztetés.';
