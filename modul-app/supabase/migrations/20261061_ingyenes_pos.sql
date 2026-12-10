-- Ingyenes plan: POS + POS beállítások + ≥2 gyorstermék (VZ-LED-01, ZS-POLC-02).
-- PDA / tábla / szálas NEM része. Nem pénztárgép disclaimer: UI (plan=ingyenes).

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key in ('/pos', '/pos/beallitasok')
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, k.feature_key
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (values ('/pos'), ('/pos/beallitasok')) as k(feature_key)
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, k.page_key, true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
cross join (values ('/pos'), ('/pos/beallitasok')) as k(page_key)
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- Gyorstermék seed: ha még nincs egy sem, tedd be a 2 seed SKU-t
do $$
declare
  r record;
  v_cnt int;
  v_acc uuid;
  v_ord int;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    select count(*)::int into v_cnt
    from public.pos_quick_items
    where tenant_id = r.tenant_id;

    if v_cnt > 0 then
      continue;
    end if;

    v_ord := 0;
    for v_acc in
      select a.id
      from public.accessories a
      where a.tenant_id = r.tenant_id
        and a.deleted_at is null
        and a.sku in ('VZ-LED-01', 'ZS-POLC-02')
      order by case a.sku
        when 'VZ-LED-01' then 0
        when 'ZS-POLC-02' then 1
        else 9
      end
    loop
      insert into public.pos_quick_items (
        tenant_id, accessory_id, sort_order, updated_at
      ) values (
        r.tenant_id, v_acc, v_ord, now()
      )
      on conflict (tenant_id, accessory_id) do nothing;
      v_ord := v_ord + 1;
    end loop;
  end loop;
end $$;

-- Ingyenes: számla kapcsoló ki (nincs /beallitasok/szamlazas)
insert into public.tenant_pos_settings (tenant_id, show_invoice_button, stock_policy, allow_cash, allow_card, allow_split)
select t.id, false, 'warn', true, true, true
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and not exists (
    select 1 from public.tenant_pos_settings s where s.tenant_id = t.id
  );

update public.tenant_pos_settings s
set show_invoice_button = false
from public.tenants t
join public.product_plans p on p.id = t.plan_id
where s.tenant_id = t.id
  and p.key = 'ingyenes';

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: törzs, beszállítók, termékek, ügyfelek, POS (nem pénztárgép).',
  updated_at = now()
where key = 'ingyenes';
