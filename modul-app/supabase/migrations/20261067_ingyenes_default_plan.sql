-- Új tenant default plan: Ingyenes (nem Bolt).
-- Self-serve már 'ingyenes' kulccsal materializál; platform create is.

update public.product_plans
set is_default = false,
    updated_at = now()
where is_default = true
  and key is distinct from 'ingyenes';

update public.product_plans
set is_default = true,
    updated_at = now()
where key = 'ingyenes';
