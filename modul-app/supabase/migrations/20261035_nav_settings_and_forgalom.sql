-- NAV OSA/OPG: tenant settings + outbound digests + OPG files/receipts + page_access
-- Kapcsolat: docs/66-nav-osa-opg-lekerdezes.md · UI: /beallitasok/nav · /penzugy/forgalom

-- ---------------------------------------------------------------------------
-- 1) Settings
-- ---------------------------------------------------------------------------
create table if not exists public.tenant_nav_settings (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  login text,
  password text,
  sign_key text,
  tax_number text,
  osa_enabled boolean not null default true,
  opg_enabled boolean not null default false,
  last_osa_sync_at timestamptz,
  last_opg_sync_at timestamptz,
  last_error text,
  last_error_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tenant_nav_settings enable row level security;

drop policy if exists tenant_nav_settings_select_member on public.tenant_nav_settings;
create policy tenant_nav_settings_select_member
  on public.tenant_nav_settings for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists tenant_nav_settings_insert_writer on public.tenant_nav_settings;
create policy tenant_nav_settings_insert_writer
  on public.tenant_nav_settings for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists tenant_nav_settings_update_writer on public.tenant_nav_settings;
create policy tenant_nav_settings_update_writer
  on public.tenant_nav_settings for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

comment on table public.tenant_nav_settings is
  'NAV Online Számla + OPG technikai user (tenant). Jelszó/aláírókulcs mint agent_key.';

-- ---------------------------------------------------------------------------
-- 2) Outbound invoice digests
-- ---------------------------------------------------------------------------
create table if not exists public.nav_outbound_digests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  invoice_number text not null,
  batch_index text not null default '',
  invoice_operation text,
  invoice_category text,
  invoice_issue_date date,
  invoice_delivery_date date,
  invoice_net_amount_huf numeric(18, 2),
  invoice_vat_amount_huf numeric(18, 2),
  customer_tax_number text,
  original_invoice_number text,
  currency text,
  synced_at timestamptz not null default now(),
  unique (tenant_id, invoice_number, batch_index)
);

create index if not exists nav_outbound_digests_tenant_issue_idx
  on public.nav_outbound_digests (tenant_id, invoice_issue_date);

create index if not exists nav_outbound_digests_tenant_delivery_idx
  on public.nav_outbound_digests (tenant_id, invoice_delivery_date);

alter table public.nav_outbound_digests enable row level security;

drop policy if exists nav_outbound_digests_select_member on public.nav_outbound_digests;
create policy nav_outbound_digests_select_member
  on public.nav_outbound_digests for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists nav_outbound_digests_insert_writer on public.nav_outbound_digests;
create policy nav_outbound_digests_insert_writer
  on public.nav_outbound_digests for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_outbound_digests_update_writer on public.nav_outbound_digests;
create policy nav_outbound_digests_update_writer
  on public.nav_outbound_digests for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 3) OPG files + receipts
-- ---------------------------------------------------------------------------
create table if not exists public.nav_opg_files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  cash_register_id text not null,
  file_number integer not null,
  fetched_at timestamptz not null default now(),
  content_sha text,
  unique (tenant_id, cash_register_id, file_number)
);

create table if not exists public.nav_opg_receipts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  cash_register_id text not null,
  file_number integer,
  receipt_no text not null,
  dts timestamptz not null,
  sum_gross numeric(18, 2) not null default 0,
  pay_cash numeric(18, 2) not null default 0,
  pay_card numeric(18, 2) not null default 0,
  cnc text not null default '0',
  unique (tenant_id, cash_register_id, receipt_no, dts)
);

create index if not exists nav_opg_receipts_tenant_dts_idx
  on public.nav_opg_receipts (tenant_id, dts);

alter table public.nav_opg_files enable row level security;
alter table public.nav_opg_receipts enable row level security;

drop policy if exists nav_opg_files_select_member on public.nav_opg_files;
create policy nav_opg_files_select_member
  on public.nav_opg_files for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists nav_opg_files_insert_writer on public.nav_opg_files;
create policy nav_opg_files_insert_writer
  on public.nav_opg_files for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_opg_files_update_writer on public.nav_opg_files;
create policy nav_opg_files_update_writer
  on public.nav_opg_files for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_opg_receipts_select_member on public.nav_opg_receipts;
create policy nav_opg_receipts_select_member
  on public.nav_opg_receipts for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists nav_opg_receipts_insert_writer on public.nav_opg_receipts;
create policy nav_opg_receipts_insert_writer
  on public.nav_opg_receipts for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_opg_receipts_update_writer on public.nav_opg_receipts;
create policy nav_opg_receipts_update_writer
  on public.nav_opg_receipts for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

-- ---------------------------------------------------------------------------
-- 4) product_features + plan + entitlements + page_access
-- ---------------------------------------------------------------------------
insert into public.product_features (key, label, category, page_key, sort_order, active)
values
  (
    '/penzugy/forgalom',
    'Bizonylati forgalom',
    'Pénzügy',
    '/penzugy/forgalom',
    40,
    true
  ),
  (
    '/beallitasok/nav',
    'NAV kapcsolat',
    'Beállítások',
    '/beallitasok/nav',
    52,
    true
  )
on conflict (key) do update
set
  label = excluded.label,
  category = excluded.category,
  page_key = excluded.page_key,
  sort_order = excluded.sort_order,
  active = true;

insert into public.product_plan_features (plan_id, feature_key)
select p.id, v.feature_key
from public.product_plans p
cross join (
  values
    ('/penzugy/forgalom'),
    ('/beallitasok/nav')
) as v(feature_key)
where p.key in ('bolt', 'bolt_plus', 'pro', 'muhely', 'alap')
  and exists (select 1 from public.product_features f where f.key = v.feature_key)
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select distinct e.tenant_id, v.feature_key
from public.tenant_entitlements e
cross join (
  values
    ('/penzugy/forgalom'),
    ('/beallitasok/nav')
) as v(feature_key)
where e.feature_key in ('szamlazas', '/szamlak', '/penzugy')
on conflict do nothing;

-- DISTINCT: egy membershipnek több forrás-oldala is lehet (/szamlak + /penzugy…)
-- → ugyanaz a (membership_id, page_key) ne szerepeljen kétszer az INSERT-ben
insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select distinct
  a.tenant_id,
  a.membership_id,
  v.page_key,
  true
from public.tenant_membership_page_access a
cross join (
  values
    ('/penzugy/forgalom'),
    ('/beallitasok/nav')
) as v(page_key)
where a.page_key in ('/szamlak', '/penzugy', '/beallitasok/szamlazas')
  and a.can_access = true
on conflict (membership_id, page_key) do update
set
  can_access = true,
  updated_at = now();

-- Credential: tenant UI `/beallitasok/nav` — ne seedeld jelszót/aláírókulcsot migrációba.
