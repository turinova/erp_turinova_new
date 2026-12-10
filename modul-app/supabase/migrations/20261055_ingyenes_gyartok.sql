-- Ingyenes plan: Gyártók oldal + 5 játékos placeholder márka.

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/rendszer/gyartok'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/rendszer/gyartok'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/rendszer/gyartok', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

insert into public.manufacturers (tenant_id, name)
select t.id, v.name
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (
  values
    ('Varázsgyár'),
    ('Csavarkirály'),
    ('Polcmester'),
    ('Méterország'),
    ('Dobozdémon')
) as v(name)
where p.key = 'ingyenes'
  and not exists (
    select 1
    from public.manufacturers m
    where m.tenant_id = t.id
      and m.deleted_at is null
      and lower(m.name) = lower(v.name)
  );

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cégadatok, felhasználók, törzs (adó/fizetés/egység/díj/gyártó).',
  updated_at = now()
where key = 'ingyenes';
