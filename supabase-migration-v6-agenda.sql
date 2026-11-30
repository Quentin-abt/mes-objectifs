-- =====================================================================
-- Mes Objectifs — migration v6 : heure de fin des événements (agenda)
-- Supabase → SQL Editor → New query → coller → Run.
-- Ajoute seulement une colonne (aucune donnée existante n'est modifiée).
-- Peut être relancé sans risque.
-- =====================================================================
alter table public.tasks add column if not exists heure_fin text;

notify pgrst, 'reload schema';
