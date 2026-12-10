-- Ingyenes gyártók: teljes GPSR kitöltés + belföldi / EU / EU-n kívüli mix.

-- Meglévő placeholder sorok frissítése (ha csak név volt)
update public.manufacturers m
set
  legal_name = v.legal_name,
  postal_address = v.postal_address,
  email = v.email,
  website = v.website,
  eu_rep_name = v.eu_rep_name,
  eu_rep_address = v.eu_rep_address,
  eu_rep_email = v.eu_rep_email,
  updated_at = now()
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (
  values
    (
      'Varázsgyár',
      'Varázsgyár Kereskedelmi Kft.',
      '6000 Kecskemét, Forrás utca 12.',
      'hello@varazsgyar.example',
      'https://varazsgyar.example',
      null::text, null::text, null::text
    ),
    (
      'Csavarkirály',
      'Csavarkirály Zrt.',
      '1103 Budapest, Gyömrői út 48.',
      'ugyfel@csavarkiraly.example',
      'https://csavarkiraly.example',
      null::text, null::text, null::text
    ),
    (
      'Polcmester',
      'Polcmester Bt.',
      '6722 Szeged, Tisza Lajos krt. 21.',
      'info@polcmester.example',
      'https://polcmester.example',
      null::text, null::text, null::text
    ),
    (
      'Méterország',
      'Meterland GmbH',
      '1030 Wien, Erdbergstraße 90, Österreich',
      'office@meterland.example',
      'https://meterland.example',
      null::text, null::text, null::text
    ),
    (
      'Dobozdémon',
      'Boxdemon Ltd.',
      'EC2A 4BX London, 14 Scrutton Street, United Kingdom',
      'sales@boxdemon.example',
      'https://boxdemon.example',
      'EU Felelős Hungary Kft.',
      '1051 Budapest, József nádor tér 5.',
      'eu-rep@boxdemon.example'
    )
) as v(
  name, legal_name, postal_address, email, website,
  eu_rep_name, eu_rep_address, eu_rep_email
)
where p.key = 'ingyenes'
  and m.tenant_id = t.id
  and m.deleted_at is null
  and lower(m.name) = lower(v.name);

-- Új / hiányzó sorok (Táblakirály, Szögdragon + ha valaki törölte a régieket)
insert into public.manufacturers (
  tenant_id, name, legal_name, postal_address, email, website,
  eu_rep_name, eu_rep_address, eu_rep_email
)
select
  t.id,
  v.name,
  v.legal_name,
  v.postal_address,
  v.email,
  v.website,
  v.eu_rep_name,
  v.eu_rep_address,
  v.eu_rep_email
from public.tenants t
join public.product_plans p on p.id = t.plan_id
cross join (
  values
    (
      'Varázsgyár',
      'Varázsgyár Kereskedelmi Kft.',
      '6000 Kecskemét, Forrás utca 12.',
      'hello@varazsgyar.example',
      'https://varazsgyar.example',
      null::text, null::text, null::text
    ),
    (
      'Csavarkirály',
      'Csavarkirály Zrt.',
      '1103 Budapest, Gyömrői út 48.',
      'ugyfel@csavarkiraly.example',
      'https://csavarkiraly.example',
      null::text, null::text, null::text
    ),
    (
      'Polcmester',
      'Polcmester Bt.',
      '6722 Szeged, Tisza Lajos krt. 21.',
      'info@polcmester.example',
      'https://polcmester.example',
      null::text, null::text, null::text
    ),
    (
      'Méterország',
      'Meterland GmbH',
      '1030 Wien, Erdbergstraße 90, Österreich',
      'office@meterland.example',
      'https://meterland.example',
      null::text, null::text, null::text
    ),
    (
      'Táblakirály',
      'Tablakrol Sp. z o.o.',
      '30-001 Kraków, ul. Długa 15, Polska',
      'kontakt@tablakrol.example',
      'https://tablakrol.example',
      null::text, null::text, null::text
    ),
    (
      'Dobozdémon',
      'Boxdemon Ltd.',
      'EC2A 4BX London, 14 Scrutton Street, United Kingdom',
      'sales@boxdemon.example',
      'https://boxdemon.example',
      'EU Felelős Hungary Kft.',
      '1051 Budapest, József nádor tér 5.',
      'eu-rep@boxdemon.example'
    ),
    (
      'Szögdragon',
      'Nail Dragon Co., Ltd.',
      'Ningbo, Yinzhou District, No. 88 Workshop Rd, China',
      'export@naildragon.example',
      'https://naildragon.example',
      'EU Felelős Hungary Kft.',
      '1051 Budapest, József nádor tér 5.',
      'eu-rep@naildragon.example'
    )
) as v(
  name, legal_name, postal_address, email, website,
  eu_rep_name, eu_rep_address, eu_rep_email
)
where p.key = 'ingyenes'
  and not exists (
    select 1
    from public.manufacturers m
    where m.tenant_id = t.id
      and m.deleted_at is null
      and lower(m.name) = lower(v.name)
  );
