-- =====================================================================
-- My Goals / Mes Objectifs — migration v2 (à exécuter UNE fois, AVANT
-- de mettre en ligne la nouvelle version de l'app).
-- Supabase → SQL Editor → New query → coller → Run.
-- Sans perte de données : on ajoute seulement des colonnes et une table.
-- Peut être relancé sans risque.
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
