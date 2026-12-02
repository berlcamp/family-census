-- Ozamiz City: give each family its SP from the husband's voter record
-- (or the wife's when the husband has none), for the "AR (Ozamiz SP Guide)"
-- printable.
--
-- The value is asenso.voters.sp_id, which is the id of the SP in
-- public.adm_service_providers (the other Supabase project). It goes in a NEW
-- column, families.adm_sp_id, not in families.sp_id: families.sp_id has a
-- foreign key to asenso.service_providers.id, a different numbering, so an
-- adm id stored there would point at the wrong SP.
--
-- Expected (checked 2026-12-02):
--   45,563 Ozamiz families
--   39,174 get an SP: 27,948 from the husband, 11,226 from the wife
--    6,389 stay empty (no voter link, or the voter has no SP)
--    3,023 distinct SPs
-- Other towns are not touched. Nothing keeps this column up to date: re-run
-- the UPDATE after voters.sp_id or a family's husband/wife link changes.
--
-- Run the whole file at once. ROLLBACK is at the bottom.

begin;

alter table asenso.families add column if not exists adm_sp_id integer;

update asenso.families f
set adm_sp_id = x.adm_sp_id
from (
  select f2.id, coalesce(hv.sp_id, wv.sp_id) as adm_sp_id
  from asenso.families f2
  join asenso.households h on h.id = f2.household_id
  left join asenso.voters hv on hv.id = f2.husband_id
  left join asenso.voters wv on wv.id = f2.wife_id
  where upper(btrim(h.address)) = 'OZAMIZ CITY'
) x
where x.id = f.id
  and f.adm_sp_id is distinct from x.adm_sp_id;

create index if not exists families_adm_sp_id_idx
  on asenso.families (adm_sp_id) where adm_sp_id is not null;

commit;

-- CHECK (expect 45563 / 39174 / 27948 / 11226 / 6389 / 3023 / 0)
select count(*) as families,
       count(f.adm_sp_id) as with_sp,
       count(*) filter (where f.adm_sp_id = hv.sp_id) as from_husband,
       count(*) filter (where hv.sp_id is null and f.adm_sp_id = wv.sp_id) as from_wife,
       count(*) filter (where f.adm_sp_id is null) as empty,
       count(distinct f.adm_sp_id) as distinct_sps,
       (select count(*) from asenso.families f3
          join asenso.households h3 on h3.id = f3.household_id
         where f3.adm_sp_id is not null
           and upper(btrim(h3.address)) <> 'OZAMIZ CITY') as outside_ozamiz
from asenso.families f
join asenso.households h on h.id = f.household_id
left join asenso.voters hv on hv.id = f.husband_id
left join asenso.voters wv on wv.id = f.wife_id
where upper(btrim(h.address)) = 'OZAMIZ CITY';

-- ROLLBACK (the column is new, so dropping it restores the table as it was)
-- drop index if exists asenso.families_adm_sp_id_idx;
-- alter table asenso.families drop column if exists adm_sp_id;
