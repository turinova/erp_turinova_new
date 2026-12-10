-- Ingyenes seed vonalkódok: érvényes EAN-13 check digit.
-- CSAK a megadott teszt tenant — más tenantot NE bántson.
-- Új tartomány (5999888120xx / 2000000010xx) — nem ütközik a régi 59901234560xx kódokkal.

do $$
declare
  v_tenant uuid := 'e1a4f330-cf2d-4215-bbe2-9c9a347e50b5';
begin
  if not exists (
    select 1
    from public.tenants t
    join public.product_plans p on p.id = t.plan_id
    where t.id = v_tenant
      and p.key = 'ingyenes'
  ) then
    raise notice '20261065 skip: tenant % nem ingyenes plan', v_tenant;
    return;
  end if;

  update public.accessories a
  set
    barcode = v.barcode,
    barcode_internal = v.barcode_internal,
    updated_at = now()
  from (
    values
      ('VZ-LED-01',  '5999888120014', '2000000010014'),
      ('ZS-POLC-02',  '5999888120021', '2000000010021'),
      ('HT-30-03',    '5999888120038', '2000000010038'),
      ('CS-HEX-04',   '5999888120045', '2000000010045'),
      ('MO-MER-05',   '5999888120052', '2000000010052'),
      ('TK-EL-06',    '5999888120069', '2000000010069'),
      ('SZ-GOMB-07',  '5999888120076', '2000000010076'),
      ('PM-LK-08',    '5999888120083', '2000000010083'),
      ('VZ-PANT-09',  '5999888120090', '2000000010090'),
      ('DD-SIN-10',   '5999888120106', '2000000010106'),
      ('CS-M4-11',    '5999888120113', '2000000010113'),
      ('MO-DER-12',   '5999888120120', '2000000010120')
  ) as v(sku, barcode, barcode_internal)
  where a.tenant_id = v_tenant
    and a.sku = v.sku
    and a.deleted_at is null
    and (
      a.barcode is distinct from v.barcode
      or a.barcode_internal is distinct from v.barcode_internal
    );

  update public.a4_barcode_sheet_cells c
  set
    barcode_value = a.barcode_internal,
    barcode_source = 'internal',
    updated_at = now()
  from public.accessories a
  where c.tenant_id = v_tenant
    and a.tenant_id = v_tenant
    and c.accessory_id = a.id
    and a.deleted_at is null
    and a.barcode_internal is not null
    and a.sku in (
      'VZ-LED-01', 'ZS-POLC-02', 'HT-30-03', 'CS-HEX-04',
      'MO-MER-05', 'TK-EL-06', 'SZ-GOMB-07', 'PM-LK-08',
      'VZ-PANT-09', 'DD-SIN-10', 'CS-M4-11', 'MO-DER-12'
    )
    and (
      c.barcode_value is distinct from a.barcode_internal
      or c.barcode_source is distinct from 'internal'
    );
end $$;
