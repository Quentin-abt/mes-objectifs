-- =====================================================================
-- Mes Objectifs — migration v4 : suppression des doublons + contraintes uniques
-- Supabase → SQL Editor → New query → coller tout le script → Run.
--
-- Ce que fait le script (dans une seule transaction : tout ou rien) :
--   1. Moments en double (même nom, sans tenir compte des majuscules) : on garde
--      le plus ancien ; les objectifs des copies y sont rattachés.
--   2. Objectifs en double (même nom dans le même moment) : on garde le plus
--      ancien ; les coches des copies sont rattachées à l'objectif conservé
--      (une coche de chaque côté le même jour = une seule coche, la plus grande
--      valeur est gardée). Les copies déjà « supprimées » dans l'app (archivées,
--      parfois sans moment) sont fusionnées de la même manière.
--   3. Types de séance et exercices en double : fusionnés de la même façon
--      (les séances et séries suivent).
--   4. Contraintes uniques pour que cela ne puisse plus se reproduire.
-- Peut être relancé sans risque.
-- =====================================================================
begin;

-- ---------- 1. Moments ----------
-- « Plus ancien » = celui dont les objectifs ont été créés en premier
-- (les moments n'ont pas de date de création) ; à égalité, le premier dans l'ordre.
create temp table _moment_map on commit drop as
with ranked as (
  select m.id,
         first_value(m.id) over w as keep_id,
         row_number()      over w as rn
  from public.moments m
  left join lateral (select min(g.created_at) as first_goal from public.goals g where g.moment_id = m.id) f on true
  window w as (partition by m.user_id, lower(btrim(m.nom)) order by f.first_goal nulls last, m.ordre, m.id)
)
select id as dup_id, keep_id from ranked where rn > 1;

update public.goals g set moment_id = mm.keep_id
from _moment_map mm where g.moment_id = mm.dup_id;

delete from public.moments where id in (select dup_id from _moment_map);

-- ---------- 2. Objectifs ----------
create temp table _goal_map (dup_id uuid primary key, keep_id uuid not null) on commit drop;

-- Fusionne les objectifs listés dans _goal_map vers l'objectif conservé.
create function pg_temp.merge_goal_map() returns void language sql as $$
  -- L'objectif conservé reprend la date de création la plus ancienne et le module éventuel.
  update public.goals k
     set created_at = least(k.created_at, a.first_created),
         module     = coalesce(k.module, a.module)
  from (select gm.keep_id, min(d.created_at) as first_created, max(d.module) as module
          from _goal_map gm join public.goals d on d.id = gm.dup_id
         group by gm.keep_id) a
  where k.id = a.keep_id;

  -- Coches rattachées à l'objectif conservé.
  insert into public.checks (user_id, date, goal_id, checked, valeur)
  select c.user_id, c.date, gm.keep_id, bool_or(c.checked), max(c.valeur)
    from public.checks c join _goal_map gm on gm.dup_id = c.goal_id
   group by c.user_id, c.date, gm.keep_id
  on conflict (user_id, date, goal_id) do update
     set checked = public.checks.checked or excluded.checked,
         valeur  = greatest(public.checks.valeur, excluded.valeur);

  -- Suppression des copies (leurs anciennes coches partent avec, déjà recopiées).
  delete from public.goals where id in (select dup_id from _goal_map);
  delete from _goal_map;
$$;

-- 2a. Même nom dans le même moment : on garde l'objectif actif le plus ancien.
insert into _goal_map (dup_id, keep_id)
select id, keep_id from (
  select g.id,
         first_value(g.id) over w as keep_id,
         row_number()      over w as rn
  from public.goals g
  where g.moment_id is not null
  window w as (partition by g.user_id, g.moment_id, lower(btrim(g.nom))
               order by (g.archived_at is not null), g.created_at, g.id)
) r where rn > 1;
select pg_temp.merge_goal_map();

-- 2b. Copies archivées sans moment (moment supprimé dans l'app) dont le nom
--     correspond à un seul objectif restant : fusionnées dans celui-ci.
insert into _goal_map (dup_id, keep_id)
select o.id, min(k.id::text)::uuid
from public.goals o
join public.goals k
  on k.user_id = o.user_id and k.id <> o.id and k.moment_id is not null
 and lower(btrim(k.nom)) = lower(btrim(o.nom))
where o.moment_id is null and o.archived_at is not null
group by o.id
having count(*) = 1;
select pg_temp.merge_goal_map();

-- ---------- 3. Types de séance et exercices ----------
create temp table _type_map on commit drop as
select id as dup_id, keep_id from (
  select x.id, first_value(x.id) over w as keep_id, row_number() over w as rn
  from public.workout_types x
  window w as (partition by x.user_id, lower(btrim(x.nom)) order by x.ordre, x.id)
) r where rn > 1;
update public.workouts w set type_id = tm.keep_id from _type_map tm where w.type_id = tm.dup_id;
delete from public.workout_types where id in (select dup_id from _type_map);

create temp table _ex_map on commit drop as
select id as dup_id, keep_id from (
  select e.id, first_value(e.id) over w as keep_id, row_number() over w as rn
  from public.exercises e
  left join lateral (select count(*) as n from public.workout_sets s where s.exercise_id = e.id) u on true
  where e.archived_at is null
  window w as (partition by e.user_id, lower(btrim(e.nom)) order by u.n desc, e.id)
) r where rn > 1;
update public.workout_sets s set exercise_id = em.keep_id from _ex_map em where s.exercise_id = em.dup_id;
delete from public.exercises where id in (select dup_id from _ex_map);

-- ---------- 4. Contraintes uniques (empêchent tout nouveau doublon) ----------
create unique index if not exists moments_user_nom_uniq
  on public.moments (user_id, lower(btrim(nom)));
create unique index if not exists goals_user_moment_nom_uniq
  on public.goals (user_id, moment_id, lower(btrim(nom))) where archived_at is null;
create unique index if not exists workout_types_user_nom_uniq
  on public.workout_types (user_id, lower(btrim(nom)));
create unique index if not exists exercises_user_nom_uniq
  on public.exercises (user_id, lower(btrim(nom))) where archived_at is null;

commit;

-- Recharge le cache de schéma de l'API.
notify pgrst, 'reload schema';
