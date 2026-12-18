-- 20261078_quote_cutting_plans.sql
-- Szabásterv mentése gépenként + a kiadott tervek előzménye. Csak staff.

create table if not exists public.quote_cutting_plans (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  quote_id uuid not null references public.quotes (id) on delete cascade,
  machine_id uuid not null references public.production_machines (id),
  verzio integer not null default 1 check (verzio >= 1),
  kiadas integer not null default 0 check (kiadas >= 0),
  motor_verzio text not null check (motor_verzio <> ''),
  panels_fingerprint text not null check (panels_fingerprint <> ''),
  tartalom_hash text not null check (tartalom_hash <> ''),
  plan jsonb not null check (jsonb_typeof(plan) = 'object'),
  csoportok jsonb not null default '{}'::jsonb check (jsonb_typeof(csoportok) = 'object'),
  alap_plan jsonb not null check (jsonb_typeof(alap_plan) = 'object'),
  source text not null check (source in ('optimize', 'manual')),
  saved_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint quote_cutting_plans_quote_machine_uidx unique (quote_id, machine_id)
);

comment on column public.quote_cutting_plans.verzio is
  'Minden mentésnél +1. Párhuzamos mentés ellen: UPDATE ... WHERE verzio = expected.';
comment on column public.quote_cutting_plans.kiadas is
  '0 = még nem kiadott. Csak a kiad_szabasterv() növeli. A munkalapon és a gépfájl r2, r3 jelében is ez áll.';
comment on column public.quote_cutting_plans.tartalom_hash is
  'A vágást és a címkét meghatározó tartalom hash-e (terv, beallitas, darabadatok). A gepfajl meta NEM része.';
comment on column public.quote_cutting_plans.alap_plan is
  'Az optimalizáló eredeti terve. Kézi mentés nem írja.';

create index if not exists quote_cutting_plans_tenant_quote_idx
  on public.quote_cutting_plans (tenant_id, quote_id);

-- A kiadott terv a fő sorral együtt sem törölhető: plan_id-n nincs cascade.
create table if not exists public.quote_cutting_plan_kiadasok (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  plan_id uuid not null references public.quote_cutting_plans (id) on delete no action,
  kiadas integer not null check (kiadas >= 1),
  tartalom_hash text not null,
  plan jsonb not null,
  csoportok jsonb not null,
  motor_verzio text not null,
  panels_fingerprint text not null,
  kiadta uuid references auth.users (id) on delete set null,
  kiadva timestamptz not null default now(),
  constraint quote_cutting_plan_kiadasok_plan_kiadas_uidx unique (plan_id, kiadas)
);

create index if not exists quote_cutting_plan_kiadasok_tenant_plan_idx
  on public.quote_cutting_plan_kiadasok (tenant_id, plan_id);

alter table public.quote_cutting_plans enable row level security;
alter table public.quote_cutting_plan_kiadasok enable row level security;

drop policy if exists quote_cutting_plans_select_member on public.quote_cutting_plans;
create policy quote_cutting_plans_select_member on public.quote_cutting_plans
  for select to authenticated using (public.is_tenant_member(tenant_id));

-- A rendelésnek és a gépnek is ugyanahhoz a céghez kell tartoznia.
drop policy if exists quote_cutting_plans_insert_writer on public.quote_cutting_plans;
create policy quote_cutting_plans_insert_writer on public.quote_cutting_plans
  for insert to authenticated
  with check (
    public.can_write_tenant(tenant_id)
    and exists (select 1 from public.quotes q
                where q.id = quote_id and q.tenant_id = quote_cutting_plans.tenant_id)
    and exists (select 1 from public.production_machines m
                where m.id = machine_id and m.tenant_id = quote_cutting_plans.tenant_id)
  );

drop policy if exists quote_cutting_plans_update_writer on public.quote_cutting_plans;
create policy quote_cutting_plans_update_writer on public.quote_cutting_plans
  for update to authenticated
  using (public.can_write_tenant(tenant_id))
  with check (
    public.can_write_tenant(tenant_id)
    and exists (select 1 from public.quotes q
                where q.id = quote_id and q.tenant_id = quote_cutting_plans.tenant_id)
    and exists (select 1 from public.production_machines m
                where m.id = machine_id and m.tenant_id = quote_cutting_plans.tenant_id)
  );

drop policy if exists quote_cutting_plans_delete_writer on public.quote_cutting_plans;
-- Szándékosan nincs DELETE policy.

drop policy if exists quote_cutting_plan_kiadasok_select_member on public.quote_cutting_plan_kiadasok;
create policy quote_cutting_plan_kiadasok_select_member on public.quote_cutting_plan_kiadasok
  for select to authenticated using (public.is_tenant_member(tenant_id));

drop policy if exists quote_cutting_plan_kiadasok_insert_writer on public.quote_cutting_plan_kiadasok;
create policy quote_cutting_plan_kiadasok_insert_writer on public.quote_cutting_plan_kiadasok
  for insert to authenticated
  with check (
    public.can_write_tenant(tenant_id)
    and exists (select 1 from public.quote_cutting_plans p
                where p.id = plan_id and p.tenant_id = quote_cutting_plan_kiadasok.tenant_id)
  );
-- Szándékosan nincs UPDATE és DELETE policy.

-- Kiadás egy lépésben: zárolja a sort, és csak változott tartalomnál ad új kiadásszámot.
create or replace function public.kiad_szabasterv(p_plan_id uuid, p_verzio integer)
returns table (kiadas integer, uj boolean)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t public.quote_cutting_plans%rowtype;
  v_utolso text;
  v_status text;
begin
  select * into t from public.quote_cutting_plans p where p.id = p_plan_id for update;
  if not found then
    raise exception 'Nincs ilyen szabásterv, vagy nincs jogod kiadni.';
  end if;
  if t.verzio <> p_verzio then
    raise exception 'A tervet közben módosították. Töltsd be újra.';
  end if;

  if t.kiadas > 0 then
    select k.tartalom_hash into v_utolso
      from public.quote_cutting_plan_kiadasok k
      where k.plan_id = t.id and k.kiadas = t.kiadas;
    if v_utolso = t.tartalom_hash then
      return query select t.kiadas, false;
      return;
    end if;
  end if;

  select q.status::text into v_status from public.quotes q where q.id = t.quote_id;
  if v_status is null or v_status not in ('ordered', 'in_production') then
    raise exception 'Ebben az állapotban nem adható ki új szabásterv: %', coalesce(v_status, 'ismeretlen');
  end if;

  insert into public.quote_cutting_plan_kiadasok
    (tenant_id, plan_id, kiadas, tartalom_hash, plan, csoportok, motor_verzio, panels_fingerprint, kiadta)
  values
    (t.tenant_id, t.id, t.kiadas + 1, t.tartalom_hash, t.plan, t.csoportok, t.motor_verzio, t.panels_fingerprint, auth.uid());

  update public.quote_cutting_plans p set kiadas = t.kiadas + 1 where p.id = t.id;
  return query select t.kiadas + 1, true;
end;
$$;

revoke all on function public.kiad_szabasterv(uuid, integer) from public, anon;
grant execute on function public.kiad_szabasterv(uuid, integer) to authenticated;
