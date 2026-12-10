-- Ingyenes plan: Egységek oldal + alap mértékegység seed.

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/rendszer/egysegek'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/rendszer/egysegek'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/rendszer/egysegek', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- Hiányzó alap egységek (név alapján)
insert into public.units (tenant_id, name, shortform)
select t.id, v.name, v.shortform
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (
  values
    ('Csomag', 'csom'),
    ('Darab', 'db'),
    ('Doboz', 'dob'),
    ('Folyóméter', 'fm'),
    ('Garnitúra', 'garn'),
    ('Kilogramm', 'kg'),
    ('Méter', 'm'),
    ('Négyzetméter', 'm²'),
    ('Pár', 'pár'),
    ('Szál', 'szál'),
    ('Tábla', 'tbl'),
    ('Tekercs', 'tek')
) as v(name, shortform)
where p.key = 'ingyenes'
  and not exists (
    select 1
    from public.units u
    where u.tenant_id = t.id
      and u.deleted_at is null
      and (
        lower(u.name) = lower(v.name)
        or lower(u.shortform) = lower(v.shortform)
      )
  );

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cégadatok, felhasználók, adónem, fizetési módok, egységek.',
  updated_at = now()
where key = 'ingyenes';
