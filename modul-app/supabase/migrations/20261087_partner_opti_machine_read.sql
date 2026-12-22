-- Partner Opti / szabástérkép: a kapcsolt cég aktív gyártógépei és műhelyszabályai.
-- A partner nem tenant member, ezért a meglévő select_member policy üres listát ad.
-- Írás továbbra is csak céges írónak. Futtasd a Supabase SQL Editorben.

drop policy if exists production_machines_select_partner on public.production_machines;
create policy production_machines_select_partner
  on public.production_machines
  for select
  to authenticated
  using (
    deleted_at is null
    and active = true
    and public.partner_can_read_tenant_catalog(tenant_id)
  );

drop policy if exists tenant_workshop_settings_select_partner
  on public.tenant_workshop_settings;
create policy tenant_workshop_settings_select_partner
  on public.tenant_workshop_settings
  for select
  to authenticated
  using (public.partner_can_read_tenant_catalog(tenant_id));
