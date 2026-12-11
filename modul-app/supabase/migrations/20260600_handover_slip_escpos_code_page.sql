-- Átvételi blokk: ESC/POS kódlap index (PC852 vs PC850).
-- Epson + Xprinter: page 18 = PC852 Latin 2; page 2 = PC850 Multilingual.
-- A HU ékezetes bájtok CP852 map-pel mennek → default pc852 (n=18).

alter table public.tenant_handover_slip_settings
  add column if not exists escpos_code_page text not null default 'pc852';

alter table public.tenant_handover_slip_settings
  drop constraint if exists tenant_handover_slip_escpos_code_page_chk;

alter table public.tenant_handover_slip_settings
  add constraint tenant_handover_slip_escpos_code_page_chk
  check (escpos_code_page in ('pc852', 'pc850'));

comment on column public.tenant_handover_slip_settings.escpos_code_page is
  'ESC/POS ESC t n: pc852→18 (Epson/Xprinter PC852), pc850→2 (PC850 fallback)';
