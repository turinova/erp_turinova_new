-- NAV OSA INBOUND digests — report-only (no AP workflow)
-- UI: /penzugy/bejovo · sync: lib/nav · settings backfill gomb

create table if not exists public.nav_inbound_digests (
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
  supplier_tax_number text,
  supplier_name text,
  original_invoice_number text,
  currency text,
  payment_date date,
  synced_at timestamptz not null default now(),
  unique (tenant_id, invoice_number, batch_index)
);

create index if not exists nav_inbound_digests_tenant_issue_idx
  on public.nav_inbound_digests (tenant_id, invoice_issue_date);

create index if not exists nav_inbound_digests_tenant_delivery_idx
  on public.nav_inbound_digests (tenant_id, invoice_delivery_date);

create index if not exists nav_inbound_digests_tenant_supplier_idx
  on public.nav_inbound_digests (tenant_id, supplier_tax_number);

alter table public.nav_inbound_digests enable row level security;

drop policy if exists nav_inbound_digests_select_member on public.nav_inbound_digests;
create policy nav_inbound_digests_select_member
  on public.nav_inbound_digests for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists nav_inbound_digests_insert_writer on public.nav_inbound_digests;
create policy nav_inbound_digests_insert_writer
  on public.nav_inbound_digests for insert to authenticated
  with check (public.can_write_tenant(tenant_id));

drop policy if exists nav_inbound_digests_update_writer on public.nav_inbound_digests;
create policy nav_inbound_digests_update_writer
  on public.nav_inbound_digests for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (public.can_write_tenant(tenant_id));

comment on table public.nav_inbound_digests is
  'NAV OSA INBOUND invoice digests — report only (no AP status).';

-- product_features + plan + entitlements + page_access
insert into public.product_features (key, label, category, page_key, sort_order, active)
values
  (
    '/penzugy/bejovo',
    'Bejövő számlák (riport)',
    'Pénzügy',
    '/penzugy/bejovo',
    41,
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
select p.id, '/penzugy/bejovo'
from public.product_plans p
where p.key in ('bolt', 'bolt_plus', 'pro', 'muhely', 'alap')
  and exists (select 1 from public.product_features f where f.key = '/penzugy/bejovo')
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select distinct e.tenant_id, '/penzugy/bejovo'
from public.tenant_entitlements e
where e.feature_key in ('szamlazas', '/szamlak', '/penzugy', '/penzugy/forgalom')
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select distinct
  a.tenant_id,
  a.membership_id,
  '/penzugy/bejovo',
  true
from public.tenant_membership_page_access a
where a.page_key in ('/szamlak', '/penzugy', '/penzugy/forgalom', '/beallitasok/szamlazas')
  and a.can_access = true
on conflict (membership_id, page_key) do update
set
  can_access = true,
  updated_at = now();
