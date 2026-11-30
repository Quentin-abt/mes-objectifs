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
notify pgrst, 'reload schema';
