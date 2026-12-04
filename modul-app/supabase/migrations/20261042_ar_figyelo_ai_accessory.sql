-- Ár figyelő AI tipp: accessory kind (Forest / SKU).

alter table public.material_price_proposals
  drop constraint if exists material_price_proposals_ai_suggested_kind_check;

alter table public.material_price_proposals
  add constraint material_price_proposals_ai_suggested_kind_check
  check (
    ai_suggested_kind is null
    or ai_suggested_kind in ('sheet', 'linear', 'accessory')
  );

comment on column public.material_price_proposals.ai_suggested_kind is
  'AI/rules tipp anyagtípus: sheet | linear | accessory';
