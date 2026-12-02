-- =====================================================================
-- Mes Objectifs — script Supabase
-- À coller dans Supabase → SQL Editor → New query → Run.
-- Crée les 3 tables et active la sécurité par ligne (RLS) :
-- chaque utilisateur ne voit et ne modifie que ses propres données.
-- =====================================================================

-- Moments de la journée (Matin, Midi, Soir…)
create table if not exists public.moments (
  id         uuid primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nom        text not null,
  ordre      integer not null default 0
);

-- Objectifs. jours_actifs : null = tous les jours, sinon liste 1..7 (1 = lundi, 7 = dimanche).
-- archived_at non nul = objectif supprimé (archivé, l'historique reste).
create table if not exists public.goals (
  id           uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  moment_id    uuid references public.moments (id) on delete set null,
  nom          text not null,
  ordre        integer not null default 0,
  jours_actifs smallint[],
  created_at   timestamptz not null default now(),
  archived_at  timestamptz
);

-- Coches : une ligne par (jour, objectif).
create table if not exists public.checks (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date     date not null,
  goal_id  uuid not null references public.goals (id) on delete cascade,
  checked  boolean not null default false,
  primary key (user_id, date, goal_id)
);

create index if not exists moments_user_idx on public.moments (user_id);
create index if not exists goals_user_idx   on public.goals (user_id);
create index if not exists goals_moment_idx on public.goals (moment_id);
create index if not exists checks_goal_idx  on public.checks (goal_id);

-- ---------- Row Level Security ----------
alter table public.moments enable row level security;
alter table public.goals   enable row level security;
alter table public.checks  enable row level security;

drop policy if exists "moments : mes données" on public.moments;
create policy "moments : mes données" on public.moments
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "goals : mes données" on public.goals;
create policy "goals : mes données" on public.goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "checks : mes données" on public.checks;
create policy "checks : mes données" on public.checks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------- Droits d'accès via l'API ----------
-- (Déjà fait si « Grant API access to new tables automatically » est activé ; sans effet sinon.)
grant select, insert, update, delete on public.moments, public.goals, public.checks to authenticated;
revoke all on public.moments, public.goals, public.checks from anon;

-- =====================================================================
-- Ajouts de la version 2 (identiques à supabase-migration-v2.sql)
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
  heure_fin   text,
  repetition  text,
  dates_faites  text[] not null default '{}',
  dates_sautees text[] not null default '{}',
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
-- ---------- v4 : contraintes uniques (pas de doublons) ----------
create unique index if not exists moments_user_nom_uniq
  on public.moments (user_id, lower(btrim(nom)));
create unique index if not exists goals_user_moment_nom_uniq
  on public.goals (user_id, moment_id, lower(btrim(nom))) where archived_at is null;



-- ---------- v5 : phrases motivantes ----------
create table if not exists public.phrases (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  texte       text not null,
  ordre       integer not null default 0,
  created_at  timestamptz not null default now()
);

-- Pas deux fois la même phrase pour un même utilisateur
create unique index if not exists phrases_user_texte_uniq
  on public.phrases (user_id, lower(btrim(texte)));

-- Row Level Security : chacun ne voit que ses propres phrases
alter table public.phrases enable row level security;

drop policy if exists "phrases : mes données" on public.phrases;
create policy "phrases : mes données" on public.phrases
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.phrases to authenticated;
revoke all on public.phrases from anon;

-- Recharge le cache de schéma de l'API.
notify pgrst, 'reload schema';

alter table public.goals add column if not exists repos boolean not null default false;
