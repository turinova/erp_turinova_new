-- Motor 2026-12-18.8: táblánkénti forgatás mező kikerül a cut_settings-ből.
-- A kód mindig 99-et használ (SAVOS_LIMITS); alloMm = CUT_PROFILE_FIXED 2000.
-- Futtasd manuálisan.

update public.production_machines pm
set cut_settings = pm.cut_settings - 'maxForgatas' - 'maxForgatasTablaert'
where pm.cut_settings is not null
  and jsonb_typeof(pm.cut_settings) = 'object'
  and (
    pm.cut_settings ? 'maxForgatas'
    or pm.cut_settings ? 'maxForgatasTablaert'
  );
