-- Savos: cut_controller (sigma/gabbiani) + cut_settings jsonb
-- Futtasd manuálisan a Supabase SQL editorban is.

alter table public.production_machines
  add column if not exists cut_controller text,
  add column if not exists cut_settings jsonb;

alter table public.production_machines
  drop constraint if exists production_machines_cut_controller_check,
  drop constraint if exists production_machines_cut_settings_check;

alter table public.production_machines
  add constraint production_machines_cut_controller_check
    check (cut_controller in ('sigma', 'gabbiani')),
  add constraint production_machines_cut_settings_check
    check (jsonb_typeof(cut_settings) = 'object');

comment on column public.production_machines.cut_controller is
  'Táblafelosztó vezérlése: sigma (.012) vagy gabbiani (.xPrg). NULL = kézi gép.';
comment on column public.production_machines.cut_settings is
  'Sávos vágóprofil felülírások, csak az alaptól eltérő érték. NULL = kód alapérték.';

update public.production_machines set cut_controller = 'sigma'
  where cut_controller is null and name ilike '%sigma%';
update public.production_machines set cut_controller = 'gabbiani'
  where cut_controller is null and name ilike '%gabbiani%';

select id, name, cut_controller, cut_settings
from public.production_machines
order by name;
