-- L1 gyártási javasló: gép típus / prioritás / max job fm + tenant kész-offset
-- Futtasd manuálisan a Supabase SQL editorban.

-- 1) Géptörzs mezők
alter table public.production_machines
  add column if not exists machine_type text not null default 'auto'
    check (machine_type in ('manual', 'auto'));

alter table public.production_machines
  add column if not exists priority integer not null default 100
    check (priority >= 1 and priority <= 10000);

alter table public.production_machines
  add column if not exists max_job_fm numeric(10, 2)
    check (max_job_fm is null or max_job_fm > 0);

comment on column public.production_machines.machine_type is
  'manual = kézi (rövid job); auto = nestelő szabászgép';
comment on column public.production_machines.priority is
  'Kisebb szám = előbb kap munkát azonos típuson belül (pl. Gabbiani 1, Sigma 2)';
comment on column public.production_machines.max_job_fm is
  'Csak manual: max. egy megrendelés szabás fm (pl. Gyuri 20). NULL = nincs külön küszöb.';

-- 2) Tenant: várható kész = szabásnap + N munkanap (pult; ügyfélnek később)
alter table public.tenants
  add column if not exists production_ready_offset_workdays integer not null default 2
    check (production_ready_offset_workdays >= 0 and production_ready_offset_workdays <= 14);

alter table public.tenants
  add column if not exists production_ready_offset_no_edge_workdays integer not null default 1
    check (
      production_ready_offset_no_edge_workdays >= 0
      and production_ready_offset_no_edge_workdays <= 14
    );

comment on column public.tenants.production_ready_offset_workdays is
  'Gyártási javasló: várható kész ha van él = production_date + N munkanap (L1 default 2)';
comment on column public.tenants.production_ready_offset_no_edge_workdays is
  'Gyártási javasló: ha Σ edge_length_m = 0, várható kész = production_date + N munkanap (default 1)';

-- 3) Backfill típus / prioritás név alapján (minden tenant)
update public.production_machines
set
  machine_type = 'manual',
  max_job_fm = coalesce(max_job_fm, 20),
  priority = least(priority, 10)
where deleted_at is null
  and lower(name) like '%gyuri%';

update public.production_machines
set
  machine_type = 'auto',
  priority = least(priority, 1),
  max_job_fm = null
where deleted_at is null
  and lower(name) like '%gabbiani%';

update public.production_machines
set
  machine_type = 'auto',
  priority = 2,
  max_job_fm = null
where deleted_at is null
  and lower(name) like '%sigma%';

-- 4) Tervezési limitek — csak a „nagy műhely” gépek (eddigi papír ≥500 / Gyuri ≥150)
--    Induló p60-ish: Gyuri 160, Gabbiani 380, Sigma 550 (Σ ≈ 1090 ≈ 1.15× napi bejövő)
update public.production_machines
set usage_limit_per_day = 160
where deleted_at is null
  and lower(name) like '%gyuri%'
  and usage_limit_per_day >= 150;

update public.production_machines
set usage_limit_per_day = 380
where deleted_at is null
  and lower(name) like '%gabbiani%'
  and usage_limit_per_day >= 500;

update public.production_machines
set usage_limit_per_day = 550
where deleted_at is null
  and lower(name) like '%sigma%'
  and usage_limit_per_day >= 500;
