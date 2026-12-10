-- Ingyenes plan: Média könyvtár oldal (termék képek tenant-media + media_files a TS seedből).

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/rendszer/media'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/rendszer/media'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/rendszer/media', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cég, user, törzs, beszállítók, termékek, média.',
  updated_at = now()
where key = 'ingyenes';
