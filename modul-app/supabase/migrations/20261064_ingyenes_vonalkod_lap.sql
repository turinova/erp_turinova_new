-- Ingyenes: vonalkód lap (A4) + product_labels kapu.
-- Zebra 33×25 ZPL a termék listán is megnyílik (ugyanaz a kapu) — OK free-hez.

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key in ('product_labels', '/torzsadatok/vonalkod-lap')
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_entitlements (tenant_id, feature_key)
select t.id, k.feature_key
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (
  values ('product_labels'), ('/torzsadatok/vonalkod-lap')
) as k(feature_key)
where p.key = 'ingyenes'
on conflict do nothing;

insert into public.tenant_membership_page_access (
  tenant_id, membership_id, page_key, can_access
)
select m.tenant_id, m.id, '/torzsadatok/vonalkod-lap', true
from public.tenant_memberships m
join public.tenants t on t.id = m.tenant_id
join public.product_plans p on p.id = t.plan_id
where p.key = 'ingyenes'
  and m.role in ('owner', 'admin')
  and coalesce(m.status, 'active') = 'active'
on conflict (membership_id, page_key) do update
set can_access = true,
    updated_at = now();

-- Demo A4 lap: 3×8, első 6 free seed termék (ha még nincs lap)
do $$
declare
  r record;
  v_cnt int;
  v_sheet uuid;
  v_row int;
  v_col int;
  v_sheet_cols int := 3;
  v_acc record;
begin
  for r in
    select t.id as tenant_id
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where p.key = 'ingyenes'
  loop
    select count(*)::int into v_cnt
    from public.a4_barcode_sheets
    where tenant_id = r.tenant_id
      and deleted_at is null;

    if v_cnt > 0 then
      continue;
    end if;

    insert into public.a4_barcode_sheets (
      tenant_id, name, cols, rows, margin_mm,
      show_name, show_sku, show_price
    ) values (
      r.tenant_id, 'Demó vonalkód lap', 3, 8, 5,
      true, false, true
    )
    returning id into v_sheet;

    v_row := 0;
    v_col := 0;
    for v_acc in
      select
        a.id,
        a.name,
        a.sku,
        coalesce(nullif(trim(a.barcode_internal), ''), a.barcode) as barcode_value,
        case
          when nullif(trim(a.barcode_internal), '') is not null then 'internal'
          else 'supplier'
        end as barcode_source,
        a.price_gross,
        coalesce(u.shortform, 'db') as unit_sf
      from public.accessories a
      left join public.units u on u.id = a.unit_id
      where a.tenant_id = r.tenant_id
        and a.deleted_at is null
        and a.sku in (
          'VZ-LED-01', 'ZS-POLC-02', 'HT-30-03',
          'CS-HEX-04', 'MO-MER-05', 'TK-EL-06'
        )
      order by case a.sku
        when 'VZ-LED-01' then 0
        when 'ZS-POLC-02' then 1
        when 'HT-30-03' then 2
        when 'CS-HEX-04' then 3
        when 'MO-MER-05' then 4
        when 'TK-EL-06' then 5
        else 9
      end
    loop
      if v_acc.barcode_value is null or length(trim(v_acc.barcode_value)) < 1 then
        continue;
      end if;

      insert into public.a4_barcode_sheet_cells (
        tenant_id, sheet_id, row_i, col_i, accessory_id,
        barcode_value, barcode_source,
        name_snap, sku_snap, price_snap, unit_snap,
        show_name, show_sku, show_price, show_barcode
      ) values (
        r.tenant_id, v_sheet, v_row, v_col, v_acc.id,
        v_acc.barcode_value, v_acc.barcode_source,
        v_acc.name, v_acc.sku, v_acc.price_gross, v_acc.unit_sf,
        true, false, true, true
      );
      v_col := v_col + 1;
      if v_col >= v_sheet_cols then
        v_col := 0;
        v_row := v_row + 1;
      end if;
    end loop;
  end loop;
end $$;

update public.product_plans
set
  description = '1 bolt, 1 admin, határidő nélkül. MVP: törzs, termékek, ügyfelek, POS, értékesítések, vonalkód lap.',
  updated_at = now()
where key = 'ingyenes';
