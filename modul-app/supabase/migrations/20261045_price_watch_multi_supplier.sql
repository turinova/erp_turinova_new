-- Ár figyelő: egy anyagon több beszállító pendingje egyszerre élhet.
-- Supersede csak ugyanazon beszállítón belül (sync / map insert).

drop index if exists public.price_watch_changes_one_pending_material_uidx;

create unique index if not exists price_watch_changes_one_pending_material_supplier_uidx
  on public.price_watch_changes (tenant_id, material_kind, material_id, supplier_id)
  where status = 'pending';
