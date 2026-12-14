-- Javaslat elfogadás napló (gyártásba adás / átütemezés)
-- Futtasd manuálisan a Supabase SQL editorban.

create table if not exists public.production_suggestion_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  quote_id uuid not null references public.quotes (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  had_suggestion boolean not null default false,
  accepted boolean,
  suggested_machine_id uuid references public.production_machines (id) on delete set null,
  suggested_date date,
  suggested_ready_from date,
  suggested_ready_to date,
  saved_machine_id uuid references public.production_machines (id) on delete set null,
  saved_date date not null,
  workshop_stuck_count integer,
  workshop_queue_workdays integer,
  created_at timestamptz not null default now()
);

create index if not exists production_suggestion_events_tenant_created_idx
  on public.production_suggestion_events (tenant_id, created_at desc);

create index if not exists production_suggestion_events_tenant_quote_idx
  on public.production_suggestion_events (tenant_id, quote_id);

alter table public.production_suggestion_events enable row level security;

drop policy if exists production_suggestion_events_select_member
  on public.production_suggestion_events;
create policy production_suggestion_events_select_member
  on public.production_suggestion_events
  for select
  to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists production_suggestion_events_insert_writer
  on public.production_suggestion_events;
create policy production_suggestion_events_insert_writer
  on public.production_suggestion_events
  for insert
  to authenticated
  with check (public.can_write_tenant(tenant_id));

comment on table public.production_suggestion_events is
  'Gyártási javaslat elfogadás/módosítás napló — pult mentéskor.';
