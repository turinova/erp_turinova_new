-- Ingyenes plan: Díjtípusok oldal + Szállítás / Csomagolás / Raklap (áras, ÁFA 27%, db).

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/rendszer/dij-tipusok'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/rendszer/dij-tipusok'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/rendszer/dij-tipusok', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

insert into public.fee_types (
  tenant_id, tax_rate_id, unit_id, name, price_net, active
)
select
  t.id,
  tr.id,
  u.id,
  v.name,
  v.price_net,
  true
from public.tenants t
join public.product_plans p on p.id = t.plan_id
join public.tax_rates tr
  on tr.tenant_id = t.id
 and tr.deleted_at is null
 and tr.rate_percent = 27
 and tr.is_default = true
join public.units u
  on u.tenant_id = t.id
 and u.deleted_at is null
 and lower(u.shortform) = 'db'
cross join (
  values
    ('Szállítás', 8000::numeric),
    ('Csomagolás', 2500::numeric),
    ('Raklap', 3500::numeric)
) as v(name, price_net)
where p.key = 'ingyenes'
  and not exists (
    select 1
    from public.fee_types ft
    where ft.tenant_id = t.id
      and ft.deleted_at is null
      and lower(ft.name) = lower(v.name)
  );

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cégadatok, felhasználók, adónem, fizetési módok, egységek, díjtípusok.',
  updated_at = now()
where key = 'ingyenes';
