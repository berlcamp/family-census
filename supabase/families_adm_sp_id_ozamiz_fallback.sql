-- Ozamiz City: fill families.adm_sp_id for families that have no usable SP
-- after supabase/families_adm_sp_id_ozamiz.sql.
--
-- "No usable SP" = adm_sp_id is empty, or it is one of the 38 SP ids that no
-- longer exist in public.adm_service_providers (other project; list checked
-- 2026-12-02). For those families the SP comes from, in order:
--   1. the husband's voters.sp_id, if it still exists in adm
--   2. the wife's voters.sp_id, if it still exists in adm
--   3. the family members' voters.sp_id (members linked to a voter record),
--      the most common one among them; on a tie, the first member by id
-- Families with none of these keep what they have (empty, or the missing id).
--
-- Expected (checked 2026-12-02): 2,001 families updated
--   was empty:            1,954 from a member   (4,435 stay empty)
--   had a missing SP id:     27 from the wife, 20 from a member (65 keep it)
-- Other towns are not touched.
--
-- Run the whole file at once. ROLLBACK is at the bottom.

begin;

create temp table missing_adm_sp_ids (id integer primary key) on commit drop;
insert into missing_adm_sp_ids values
  (116),(164),(199),(223),(236),(350),(425),(463),(558),(602),(607),(617),
  (639),(769),(855),(922),(1018),(1150),(1256),(1294),(1383),(1705),(1727),
  (1752),(1861),(2058),(2505),(2787),(3149),(3311),(3616),(3660),(3690),
  (3820),(3908),(3910),(4488),(4560);

-- Backup of the families this file may change (their current adm_sp_id).
create table asenso.families_adm_sp_id_backup_2026_12_02 as
select f.id, f.adm_sp_id
from asenso.families f
join asenso.households h on h.id = f.household_id
where upper(btrim(h.address)) = 'OZAMIZ CITY'
  and (f.adm_sp_id is null
       or f.adm_sp_id in (select id from missing_adm_sp_ids));
alter table asenso.families_adm_sp_id_backup_2026_12_02 enable row level security;
revoke all on asenso.families_adm_sp_id_backup_2026_12_02 from anon, authenticated;

with member_sp as (
  select distinct on (m.family_id) m.family_id, v.sp_id
  from asenso.family_members m
  join asenso.voters v on v.id = m.voter_id
  where m.family_id in (select id from asenso.families_adm_sp_id_backup_2026_12_02)
    and v.sp_id is not null
    and v.sp_id not in (select id from missing_adm_sp_ids)
  order by m.family_id,
           count(*) over (partition by m.family_id, v.sp_id) desc,
           m.id
),
new_sp as (
  select b.id,
         coalesce(
           case when hv.sp_id not in (select id from missing_adm_sp_ids) then hv.sp_id end,
           case when wv.sp_id not in (select id from missing_adm_sp_ids) then wv.sp_id end,
           ms.sp_id
         ) as adm_sp_id
  from asenso.families_adm_sp_id_backup_2026_12_02 b
  join asenso.families f on f.id = b.id
  left join asenso.voters hv on hv.id = f.husband_id
  left join asenso.voters wv on wv.id = f.wife_id
  left join member_sp ms on ms.family_id = b.id
)
update asenso.families f
set adm_sp_id = n.adm_sp_id
from new_sp n
where n.id = f.id
  and n.adm_sp_id is not null
  and f.adm_sp_id is distinct from n.adm_sp_id;

-- CHECK (expect changed 2001 / now_empty 4435 / still_missing 65 / outside_ozamiz 0)
select
  (select count(*) from asenso.families_adm_sp_id_backup_2026_12_02 b
     join asenso.families f on f.id = b.id
    where f.adm_sp_id is distinct from b.adm_sp_id) as changed,
  (select count(*) from asenso.families_adm_sp_id_backup_2026_12_02 b
     join asenso.families f on f.id = b.id
    where f.adm_sp_id is null) as now_empty,
  (select count(*) from asenso.families_adm_sp_id_backup_2026_12_02 b
     join asenso.families f on f.id = b.id
    where f.adm_sp_id in (select id from missing_adm_sp_ids)) as still_missing,
  (select count(*) from asenso.families f
     join asenso.households h on h.id = f.household_id
    where f.adm_sp_id is not null
      and upper(btrim(h.address)) <> 'OZAMIZ CITY') as outside_ozamiz;

commit;

-- ROLLBACK
-- update asenso.families f
-- set adm_sp_id = b.adm_sp_id
-- from asenso.families_adm_sp_id_backup_2026_12_02 b
-- where b.id = f.id and f.adm_sp_id is distinct from b.adm_sp_id;
-- drop table asenso.families_adm_sp_id_backup_2026_12_02;  -- once happy
