-- Ár figyelő: AI / rules párosítási javaslat mezők (sheet + linear).

alter table public.material_price_proposals
  add column if not exists ai_match_status text
    check (
      ai_match_status is null
      or ai_match_status in ('suggested', 'accepted', 'rejected', 'failed')
    );

alter table public.material_price_proposals
  add column if not exists ai_source text
    check (ai_source is null or ai_source in ('rules', 'llm'));

alter table public.material_price_proposals
  add column if not exists ai_suggested_kind text
    check (
      ai_suggested_kind is null
      or ai_suggested_kind in ('sheet', 'linear')
    );

alter table public.material_price_proposals
  add column if not exists ai_suggested_material_id uuid;

alter table public.material_price_proposals
  add column if not exists ai_confidence numeric(4, 3);

alter table public.material_price_proposals
  add column if not exists ai_reason text;

alter table public.material_price_proposals
  add column if not exists ai_candidates jsonb;

alter table public.material_price_proposals
  add column if not exists ai_parsed_dims jsonb;

alter table public.material_price_proposals
  add column if not exists ai_suggested_at timestamptz;

comment on column public.material_price_proposals.ai_match_status is
  'AI/rules párosítás: suggested|accepted|rejected|failed';

create index if not exists material_price_proposals_tenant_ai_suggested_idx
  on public.material_price_proposals (tenant_id, ai_match_status, ai_suggested_at desc)
  where ai_match_status = 'suggested';
