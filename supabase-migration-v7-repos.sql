-- =====================================================================
-- Mes Objectifs — migration v7 : « jour de repos possible » par objectif
-- Supabase → SQL Editor → New query → coller → Run.
-- Ajoute seulement une colonne (aucune donnée existante n'est modifiée).
-- Peut être relancé sans risque.
-- =====================================================================
alter table public.goals add column if not exists repos boolean not null default false;

notify pgrst, 'reload schema';
