-- Ár figyelő v2: automatikus frissítés küszöb alatt, futásnapló, visszavonás,
-- fő beszállító, beszállítói profil, VTSZ leválasztás a cikkszámokról.
-- Manuálisan futtatható, többször is (idempotens).

-- ---------------------------------------------------------------------------
-- 1) Tenant beállítások
-- ---------------------------------------------------------------------------
create table if not exists public.ar_figyelo_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  -- Nem használt: az Ár figyelő soha nem frissít árat magától.
  auto_apply_enabled boolean not null default false,
  auto_apply_max_pct numeric(5, 2) not null default 8
    check (auto_apply_max_pct >= 0 and auto_apply_max_pct <= 50),
  auto_recalc_sell boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table public.ar_figyelo_settings is
  'Ár figyelő: automatikus árfrissítés küszöbe (%-ban) és eladási ár kezelése.';

alter table public.ar_figyelo_settings enable row level security;

drop policy if exists ar_figyelo_settings_select_member on public.ar_figyelo_settings;
create policy ar_figyelo_settings_select_member
  on public.ar_figyelo_settings for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists ar_figyelo_settings_insert_writer on public.ar_figyelo_settings;
create policy ar_figyelo_settings_insert_writer
  on public.ar_figyelo_settings for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists ar_figyelo_settings_update_writer on public.ar_figyelo_settings;
create policy ar_figyelo_settings_update_writer
  on public.ar_figyelo_settings for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 2) Futásnapló (reggeli ellenőrzés / kézi / régi számlák)
-- ---------------------------------------------------------------------------
create table if not exists public.ar_figyelo_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  source text not null default 'cron'
    check (source in ('cron', 'manual', 'backfill')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  error text,
  invoices integer not null default 0,
  lines integer not null default 0,
  auto_applied integer not null default 0,
  new_pending integer not null default 0,
  new_unknown integer not null default 0
);

create index if not exists ar_figyelo_runs_tenant_started_idx
  on public.ar_figyelo_runs (tenant_id, started_at desc);

alter table public.ar_figyelo_runs enable row level security;

drop policy if exists ar_figyelo_runs_select_member on public.ar_figyelo_runs;
create policy ar_figyelo_runs_select_member
  on public.ar_figyelo_runs for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists ar_figyelo_runs_insert_writer on public.ar_figyelo_runs;
create policy ar_figyelo_runs_insert_writer
  on public.ar_figyelo_runs for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists ar_figyelo_runs_update_writer on public.ar_figyelo_runs;
create policy ar_figyelo_runs_update_writer
  on public.ar_figyelo_runs for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 3) Ártörténet: automatikus jelölés + visszavonás
-- ---------------------------------------------------------------------------
alter table public.material_price_history
  add column if not exists auto_applied boolean not null default false,
  add column if not exists supplier_id uuid references public.suppliers (id) on delete set null,
  add column if not exists invoice_issue_date date,
  add column if not exists old_sell_net numeric(12, 0),
  add column if not exists new_sell_net numeric(12, 0),
  add column if not exists reverted_at timestamptz,
  add column if not exists reverted_by uuid references auth.users (id) on delete set null;

create index if not exists material_price_history_tenant_created_idx
  on public.material_price_history (tenant_id, created_at desc);

drop policy if exists material_price_history_update_writer on public.material_price_history;
create policy material_price_history_update_writer
  on public.material_price_history for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 4) Javaslat: ki döntött (auto / user)
-- ---------------------------------------------------------------------------
alter table public.material_price_proposals
  add column if not exists decided_by text
    check (decided_by is null or decided_by in ('auto', 'user'));

create index if not exists material_price_proposals_tenant_material_date_idx
  on public.material_price_proposals (tenant_id, material_kind, material_id, invoice_issue_date desc)
  where material_id is not null;

create index if not exists material_price_proposals_tenant_skipped_idx
  on public.material_price_proposals (tenant_id, updated_at desc)
  where status = 'skipped_noise';

-- ---------------------------------------------------------------------------
-- 5) Fő beszállító: csak az ő számlája frissíthet automatikusan
-- ---------------------------------------------------------------------------
alter table public.supplier_material_maps
  add column if not exists is_primary boolean not null default true;

-- Meglévő adatok: anyagonként a legkorábban párosított beszállító a fő.
with first_sup as (
  select distinct on (tenant_id, material_kind, material_id)
    tenant_id, material_kind, material_id, supplier_id
  from public.supplier_material_maps
  order by tenant_id, material_kind, material_id, created_at asc
)
update public.supplier_material_maps m
set is_primary = (m.supplier_id = f.supplier_id)
from first_sup f
where m.tenant_id = f.tenant_id
  and m.material_kind = f.material_kind
  and m.material_id = f.material_id
  and m.is_primary is distinct from (m.supplier_id = f.supplier_id);

-- ---------------------------------------------------------------------------
-- 6) Beszállítói profil (null = automatikus felismerés név alapján)
-- ---------------------------------------------------------------------------
alter table public.suppliers
  add column if not exists ar_profile text;

comment on column public.suppliers.ar_profile is
  'Ár figyelő számla-értelmezési profil: forest | erfa | fafer | hranipex | generic. Null = automatikus.';

-- ---------------------------------------------------------------------------
-- 7) VTSZ külön oszlopba (nem cikkszám — sok dekor ugyanaz a VTSZ)
-- ---------------------------------------------------------------------------
alter table public.nav_inbound_invoice_lines
  add column if not exists vtsz text;

-- Régi sorok: 8 jegyű kód VTSZ-nek számít, ha nincs ilyen termék cikkszám.
with split as (
  select
    l.id,
    (
      select string_agg(c, ',')
      from jsonb_array_elements_text(l.product_codes) c
      where c ~ '^\d{8}$'
        and not exists (
          select 1 from public.accessories a
          where a.tenant_id = l.tenant_id
            and a.deleted_at is null
            and lower(a.sku) = lower(c)
        )
    ) as vtsz,
    coalesce(
      (
        select jsonb_agg(c)
        from jsonb_array_elements_text(l.product_codes) c
        where not (
          c ~ '^\d{8}$'
          and not exists (
            select 1 from public.accessories a
            where a.tenant_id = l.tenant_id
              and a.deleted_at is null
              and lower(a.sku) = lower(c)
          )
        )
      ),
      '[]'::jsonb
    ) as rest
  from public.nav_inbound_invoice_lines l
  where l.vtsz is null
    and exists (
      select 1 from jsonb_array_elements_text(l.product_codes) c
      where c ~ '^\d{8}$'
    )
)
update public.nav_inbound_invoice_lines l
set vtsz = s.vtsz,
    product_codes = s.rest
from split s
where l.id = s.id
  and s.vtsz is not null;

-- A VTSZ alapú csoportkulcsot a következő futás újraszámolja (needs_match sorok).
update public.material_price_proposals p
set group_key = null
where p.status = 'needs_match'
  and p.group_key ~ '^code:\d{8}$';
