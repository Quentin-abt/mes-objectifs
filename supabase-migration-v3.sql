-- =====================================================================
-- My Goals / Mes Objectifs — migration v3 (inclut la v2).
-- À exécuter UNE fois, AVANT de mettre en ligne la nouvelle version.
-- Supabase → SQL Editor → New query → coller tout le script → Run.
-- Sans perte de données : ajoute seulement des colonnes et des tables.
-- Peut être relancé sans risque (même si la v2 a déjà été exécutée).
-- =====================================================================

-- ---------- Objectifs : type, cible, unité, fréquence hebdomadaire ----------
-- type         : 'check' (à cocher) ou 'number' (chiffré)
-- cible, unite : pour les objectifs chiffrés (ex : 60 « min », 10 « pages »)
-- fois_semaine : nombre de fois par semaine (null = quotidien / jours précis)
alter table public.goals add column if not exists type text not null default 'check';
alter table public.goals add column if not exists cible numeric;
alter table public.goals add column if not exists unite text;
alter table public.goals add column if not exists fois_semaine smallint;

do $$ begin
  alter table public.goals add constraint goals_type_check check (type in ('check', 'number'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.goals add constraint goals_fois_semaine_check check (fois_semaine is null or fois_semaine between 1 and 7);
exception when duplicate_object then null; end $$;

-- ---------- Coches : valeur réalisée pour les objectifs chiffrés ----------
alter table public.checks add column if not exists valeur numeric;

-- ---------- Jours : jour excusé + note du jour ----------
create table if not exists public.days (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date     date not null,
  excuse   boolean not null default false,
  raison   text,
  note     text,
  primary key (user_id, date)
);

alter table public.days enable row level security;

drop policy if exists "days : mes données" on public.days;
create policy "days : mes données" on public.days
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.days to authenticated;
revoke all on public.days from anon;

-- Recharge le cache de schéma de l'API pour que les nouvelles colonnes soient visibles tout de suite.

-- =====================================================================
-- v3 : module salle de sport + planification
-- =====================================================================

-- Objectif relié à un module (« gym » = journal d'entraînement)
alter table public.goals add column if not exists module text;

-- Types de séance (Push, Pull, Jambes…), personnalisables
create table if not exists public.workout_types (
  id       uuid primary key,
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nom      text not null,
  ordre    integer not null default 0
);

-- Bibliothèque d'exercices (archivés plutôt que supprimés : l'historique reste)
create table if not exists public.exercises (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nom          text not null,
  groupe       text not null default 'other',
  archived_at  timestamptz
);

-- Séances (réalisées ou planifiées)
create table if not exists public.workouts (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  type_id     uuid references public.workout_types (id) on delete set null,
  duree_min   integer,
  note        text,
  statut      text not null default 'done',
  created_at  timestamptz not null default now()
);
do $$ begin
  alter table public.workouts add constraint workouts_statut_check check (statut in ('done', 'planned'));
exception when duplicate_object then null; end $$;

-- Séries : répétitions × charge, pour un exercice d'une séance
create table if not exists public.workout_sets (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id   uuid not null references public.workouts (id) on delete cascade,
  exercise_id  uuid not null references public.exercises (id) on delete cascade,
  ex_ordre     integer not null default 0,
  set_ordre    integer not null default 0,
  reps         integer,
  kg           numeric
);

-- Tâches ponctuelles (agenda)
create table if not exists public.tasks (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date        date not null,
  titre       text not null,
  heure       text,
  done        boolean not null default false,
  ordre       integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists workouts_user_date_idx on public.workouts (user_id, date);
create index if not exists sets_workout_idx       on public.workout_sets (workout_id);
create index if not exists sets_exercise_idx      on public.workout_sets (exercise_id);
create index if not exists tasks_user_date_idx    on public.tasks (user_id, date);

-- ---------- Row Level Security : chacun ne voit que ses données ----------
do $$
declare tbl text;
begin
  foreach tbl in array array['workout_types', 'exercises', 'workouts', 'workout_sets', 'tasks'] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists "%s : mes données" on public.%I', tbl, tbl);
    execute format('create policy "%s : mes données" on public.%I for all to authenticated
                    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl, tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tbl);
    execute format('revoke all on public.%I from anon', tbl);
  end loop;
end $$;

-- Recharge le cache de schéma de l'API.
notify pgrst, 'reload schema';
