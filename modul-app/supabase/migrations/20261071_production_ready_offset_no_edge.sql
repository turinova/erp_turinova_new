-- Él nélküli várható kész offset (L1 predikció)
-- Futtasd a 20261070 után, ha az már lefutott.

alter table public.tenants
  add column if not exists production_ready_offset_no_edge_workdays integer not null default 1
    check (
      production_ready_offset_no_edge_workdays >= 0
      and production_ready_offset_no_edge_workdays <= 14
    );

comment on column public.tenants.production_ready_offset_no_edge_workdays is
  'Gyártási javasló: ha Σ edge_length_m = 0, várható kész = production_date + N munkanap (default 1)';
