-- Műhelyszabályok (cégenként): keskeny-darab szabályok a gépprofiltől függetlenül.
-- Oldal: /beallitasok/muhelyszabalyok (nem Törzsadatok).
-- Futtasd manuálisan a Supabase SQL editorban.
-- Alap: elzárt 130 (60–300), nyers 60 (40–300), hasítás 10 (0–50); kapcsolók be.

-- ---------------------------------------------------------------------------
-- tenant_workshop_settings (1 sor / tenant)
-- ---------------------------------------------------------------------------
create table if not exists public.tenant_workshop_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  elzart_rahagyas boolean not null default true,
  min_elzart integer not null default 130,
  nyers_rahagyas boolean not null default true,
  min_nyers integer not null default 60,
  osszevonas boolean not null default true,
  hasitas integer not null default 10,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenant_workshop_settings_min_elzart_check
    check (min_elzart between 60 and 300),
  constraint tenant_workshop_settings_min_nyers_check
    check (min_nyers between 40 and 300),
  constraint tenant_workshop_settings_hasitas_check
    check (hasitas between 0 and 50)
);

comment on table public.tenant_workshop_settings is
  'Műhelyszabályok (keskeny darab): élzárt/nyers ráhagyás, összevonás — új számolásra érvényes.';

alter table public.tenant_workshop_settings enable row level security;

drop policy if exists tenant_workshop_settings_select_member
  on public.tenant_workshop_settings;
create policy tenant_workshop_settings_select_member
  on public.tenant_workshop_settings
  for select
  to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists tenant_workshop_settings_insert_writer
  on public.tenant_workshop_settings;
create policy tenant_workshop_settings_insert_writer
  on public.tenant_workshop_settings
  for insert
  to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists tenant_workshop_settings_update_writer
  on public.tenant_workshop_settings;
create policy tenant_workshop_settings_update_writer
  on public.tenant_workshop_settings
  for update
  to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- Átvitel: gép cut_settings minElzart / minNyers, ha eltér az alaptól (130 / 60)
-- Több gépnél tenantonként az első (név szerint) nem-alap érték nyer.
-- CTE (nincs temp tábla → nincs RLS figyelmeztetés).
-- ---------------------------------------------------------------------------

-- Jelentés: melyik gépnél volt eltérés (üres = mindenki alapértéken volt)
with raw as (
  select
    pm.tenant_id,
    pm.id as machine_id,
    pm.name as machine_name,
    (
      case
        when coalesce(pm.cut_settings ->> 'minElzart', pm.cut_settings #>> '{csikok,minElzart}')
          ~ '^[0-9]+([.][0-9]+)?$'
        then round(
          coalesce(
            (pm.cut_settings ->> 'minElzart')::numeric,
            (pm.cut_settings #>> '{csikok,minElzart}')::numeric
          )
        )::integer
        else null
      end
    ) as min_elzart,
    (
      case
        when coalesce(pm.cut_settings ->> 'minNyers', pm.cut_settings #>> '{csikok,minNyers}')
          ~ '^[0-9]+([.][0-9]+)?$'
        then round(
          coalesce(
            (pm.cut_settings ->> 'minNyers')::numeric,
            (pm.cut_settings #>> '{csikok,minNyers}')::numeric
          )
        )::integer
        else null
      end
    ) as min_nyers
  from public.production_machines pm
  where pm.deleted_at is null
    and pm.cut_settings is not null
    and jsonb_typeof(pm.cut_settings) = 'object'
),
elteres as (
  select *
  from raw
  where not (
      (min_elzart is null or min_elzart = 130)
      and (min_nyers is null or min_nyers = 60)
    )
    and (min_elzart is null or min_elzart between 60 and 300)
    and (min_nyers is null or min_nyers between 40 and 300)
)
select
  tenant_id,
  machine_id,
  machine_name,
  min_elzart,
  min_nyers
from elteres
order by tenant_id, machine_name;

with raw as (
  select
    pm.tenant_id,
    pm.id as machine_id,
    pm.name as machine_name,
    (
      case
        when coalesce(pm.cut_settings ->> 'minElzart', pm.cut_settings #>> '{csikok,minElzart}')
          ~ '^[0-9]+([.][0-9]+)?$'
        then round(
          coalesce(
            (pm.cut_settings ->> 'minElzart')::numeric,
            (pm.cut_settings #>> '{csikok,minElzart}')::numeric
          )
        )::integer
        else null
      end
    ) as min_elzart,
    (
      case
        when coalesce(pm.cut_settings ->> 'minNyers', pm.cut_settings #>> '{csikok,minNyers}')
          ~ '^[0-9]+([.][0-9]+)?$'
        then round(
          coalesce(
            (pm.cut_settings ->> 'minNyers')::numeric,
            (pm.cut_settings #>> '{csikok,minNyers}')::numeric
          )
        )::integer
        else null
      end
    ) as min_nyers
  from public.production_machines pm
  where pm.deleted_at is null
    and pm.cut_settings is not null
    and jsonb_typeof(pm.cut_settings) = 'object'
),
elteres as (
  select *
  from raw
  where not (
      (min_elzart is null or min_elzart = 130)
      and (min_nyers is null or min_nyers = 60)
    )
    and (min_elzart is null or min_elzart between 60 and 300)
    and (min_nyers is null or min_nyers between 40 and 300)
)
insert into public.tenant_workshop_settings (
  tenant_id,
  min_elzart,
  min_nyers
)
select distinct on (e.tenant_id)
  e.tenant_id,
  coalesce(e.min_elzart, 130),
  coalesce(e.min_nyers, 60)
from elteres e
order by e.tenant_id, e.machine_name
on conflict (tenant_id) do update
set
  min_elzart = excluded.min_elzart,
  min_nyers = excluded.min_nyers,
  updated_at = now();

-- Gépprofilból kivevő: flat + nested csikok kulcsok
update public.production_machines pm
set cut_settings = (
  case
    when pm.cut_settings ? 'csikok' then
      (pm.cut_settings - 'minElzart' - 'minNyers')
        || jsonb_build_object(
          'csikok',
          (pm.cut_settings -> 'csikok') - 'minElzart' - 'minNyers' - 'hasitas'
            - 'elzartRahagyas' - 'nyersRahagyas' - 'osszevonas' - 'kihagy'
        )
    else
      pm.cut_settings - 'minElzart' - 'minNyers'
  end
)
where pm.cut_settings is not null
  and (
    pm.cut_settings ? 'minElzart'
    or pm.cut_settings ? 'minNyers'
    or pm.cut_settings ? 'csikok'
  );

-- Üres csikok objektum takarítás
update public.production_machines
set cut_settings = cut_settings - 'csikok'
where cut_settings is not null
  and cut_settings ? 'csikok'
  and cut_settings -> 'csikok' = '{}'::jsonb;

-- Üres cut_settings → null
update public.production_machines
set cut_settings = null
where cut_settings is not null
  and cut_settings = '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Oldal: Beállítások → Műhelyszabályok (lapszabászat)
-- ---------------------------------------------------------------------------
insert into public.product_features (key, label, category, page_key, sort_order, active)
values (
  '/beallitasok/muhelyszabalyok',
  'Műhelyszabályok',
  'Beállítások',
  '/beallitasok/muhelyszabalyok',
  171,
  true
)
on conflict (key) do update
set
  label = excluded.label,
  category = excluded.category,
  page_key = excluded.page_key,
  sort_order = excluded.sort_order,
  active = true;

insert into public.product_addon_features (addon_id, feature_key)
select a.id, '/beallitasok/muhelyszabalyok'
from public.product_addons a
where a.key = 'lapszabaszat'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select distinct e.tenant_id, '/beallitasok/muhelyszabalyok'
from public.tenant_entitlements e
where e.feature_key = '/beallitasok/opti'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id,
  membership_id,
  page_key,
  can_access
)
select
  a.tenant_id,
  a.membership_id,
  '/beallitasok/muhelyszabalyok',
  true
from public.tenant_membership_page_access a
where a.page_key = '/beallitasok/opti'
  and a.can_access = true
on conflict (membership_id, page_key) do update
set
  can_access = true,
  updated_at = now();
