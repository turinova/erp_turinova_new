-- Ingyenes plan: Adónem oldal + entitlement / page_access backfill.
-- Default ÁFA kulcsok meglévő ingyenes tenantokra (0/5/18/27, default=27).

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/rendszer/adonem'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/rendszer/adonem'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

-- Owner/admin: oldaljog (ne ragadjon entitlement nélkül)
insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/rendszer/adonem', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- Hiányzó ÁFA kulcsok (név alapján; default marad 27%)
insert into public.tax_rates (tenant_id, name, rate_percent, is_default)
select t.id, v.name, v.rate_percent, v.is_default
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (
  values
    ('ÁFA 0%', 0::numeric, false),
    ('ÁFA 5%', 5::numeric, false),
    ('ÁFA 18%', 18::numeric, false),
    ('ÁFA 27%', 27::numeric, true)
) as v(name, rate_percent, is_default)
where p.key = 'ingyenes'
  and not exists (
    select 1
    from public.tax_rates tr
    where tr.tenant_id = t.id
      and tr.deleted_at is null
      and lower(tr.name) = lower(v.name)
  );

-- Default = 27% (előbb minden default le, aztán 27 fel — unique partial index)
update public.tax_rates tr
set is_default = false,
    updated_at = now()
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where tr.tenant_id = t.id
  and p.key = 'ingyenes'
  and tr.deleted_at is null
  and tr.is_default = true
  and exists (
    select 1
    from public.tax_rates x
    where x.tenant_id = t.id
      and x.deleted_at is null
      and lower(x.name) = lower('ÁFA 27%')
  );

update public.tax_rates tr
set is_default = true,
    updated_at = now()
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where tr.tenant_id = t.id
  and p.key = 'ingyenes'
  and tr.deleted_at is null
  and lower(tr.name) = lower('ÁFA 27%');

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cégadatok, felhasználók, adónem.',
  updated_at = now()
where key = 'ingyenes';
