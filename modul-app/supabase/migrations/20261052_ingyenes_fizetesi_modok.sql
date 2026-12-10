-- Ingyenes plan: Fizetési módok oldal + 5 rendszer mód seed (készpénz default).

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key = '/torzsadatok/rendszer/fizetesi-modok'
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, '/torzsadatok/rendszer/fizetesi-modok'
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/rendszer/fizetesi-modok', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- Rendszer módok: mind az 5, aktívan; készpénz default
do $$
declare
  r record;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    perform public.seed_system_payment_methods(r.tenant_id, true);

    update public.payment_methods
    set active = true,
        updated_at = now()
    where tenant_id = r.tenant_id
      and deleted_at is null
      and kind in ('cash', 'card', 'transfer', 'szep_card', 'cod');

    update public.payment_methods
    set is_default = false,
        updated_at = now()
    where tenant_id = r.tenant_id
      and deleted_at is null
      and is_default = true;

    update public.payment_methods
    set is_default = true,
        active = true,
        updated_at = now()
    where tenant_id = r.tenant_id
      and deleted_at is null
      and kind = 'cash';
  end loop;
end $$;

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: kezdőlap, cégadatok, felhasználók, adónem, fizetési módok.',
  updated_at = now()
where key = 'ingyenes';
