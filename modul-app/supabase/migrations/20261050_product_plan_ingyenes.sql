-- Freemium „Ingyenes” csomag — MVP: home + cégadatok + felhasználók (+ profil).
-- Nem default. Self-serve register / platform planKey='ingyenes'.
-- Későbbi körben bővül: POS, termékek, címke, stb. (docs/70).

insert into public.product_plans (
  key, name, description, is_default, price_monthly_huf, currency
)
values (
  'ingyenes',
  'Ingyenes',
  '1 bolt, 1 admin, határidő nélkül. MVP: törzs, termékek, ügyfelek, POS, értékesítések, vonalkód lap.',
  false,
  0,
  'HUF'
)
on conflict (key) do update
set
  name = excluded.name,
  description = excluded.description,
  price_monthly_huf = 0,
  currency = 'HUF',
  is_default = false,
  updated_at = now();

insert into public.product_plan_features (plan_id, feature_key)
select p.id, f.key
from public.product_plans p
join public.product_features f
  on f.key in (
    '/home',
    '/beallitasok/profil',
    '/beallitasok/cegadatok',
    '/beallitasok/felhasznalok',
    '/torzsadatok/rendszer/adonem',
    '/torzsadatok/rendszer/fizetesi-modok',
    '/torzsadatok/rendszer/egysegek',
    '/torzsadatok/rendszer/dij-tipusok',
    '/torzsadatok/rendszer/gyartok',
    '/beszallitok',
    '/torzsadatok/alapanyagok/termekek',
    '/torzsadatok/rendszer/media',
    '/ugyfelek',
    '/pos',
    '/pos/beallitasok',
    '/ertekesitesek',
    'product_labels',
    '/torzsadatok/vonalkod-lap'
  )
where p.key = 'ingyenes'
on conflict do nothing;
