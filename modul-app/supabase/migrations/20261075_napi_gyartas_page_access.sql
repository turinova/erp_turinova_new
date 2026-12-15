-- Napi gyártás board: /gyartas
-- Lapszabászat addon page — ugyanaz a kör, mint /megrendelesek.
-- Futtasd manuálisan a Supabase SQL editorban.

insert into public.product_features (key, label, category, page_key, sort_order, active)
values (
  '/gyartas',
  'Napi gyártás',
  'Műhely',
  '/gyartas',
  58,
  true
)
on conflict (key) do update
set
  label = excluded.label,
  category = excluded.category,
  page_key = excluded.page_key,
  sort_order = excluded.sort_order,
  active = true;

-- Lapszabászat addon → feature
insert into public.product_addon_features (addon_id, feature_key)
select a.id, '/gyartas'
from public.product_addons a
where a.key = 'lapszabaszat'
on conflict do nothing;

-- Entitlement: akinek van /megrendelesek (lapszab tenant)
insert into public.tenant_entitlements (tenant_id, feature_key)
select distinct e.tenant_id, '/gyartas'
from public.tenant_entitlements e
where e.feature_key = '/megrendelesek'
on conflict do nothing;

-- Page access: aki a Megrendeléseket látja
insert into public.tenant_membership_page_access (
  tenant_id,
  membership_id,
  page_key,
  can_access
)
select
  a.tenant_id,
  a.membership_id,
  '/gyartas',
  true
from public.tenant_membership_page_access a
where a.page_key = '/megrendelesek'
  and a.can_access = true
on conflict (membership_id, page_key) do update
set
  can_access = true,
  updated_at = now();
