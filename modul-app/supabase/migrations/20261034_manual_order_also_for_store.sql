-- Kézi rendelés tétel: „Boltba is” jelzés a beszerzőnek (nincs külön qty).

alter table public.manual_order_items
  add column if not exists also_for_store boolean not null default false;

comment on column public.manual_order_items.also_for_store is
  'Boltba is — jelzés a beszerzőnek (nincs külön qty).';
