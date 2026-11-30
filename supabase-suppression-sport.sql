-- =====================================================================
-- Mes Objectifs — FACULTATIF : suppression des tables du module Sport
-- Le module Sport a été retiré de l'app. Ses tables ne sont plus utilisées ;
-- les garder ne pose aucun problème. Ce script les supprime définitivement
-- (séances, séries, exercices, types de séance) : action IRRÉVERSIBLE.
-- À lancer seulement APRÈS supabase-migration-v4-doublons.sql.
-- Supabase → SQL Editor → New query → coller → Run.
-- =====================================================================
drop table if exists public.workout_sets;
drop table if exists public.workouts;
drop table if exists public.exercises;
drop table if exists public.workout_types;

-- La colonne « module » des objectifs ne servait qu'au journal d'entraînement.
alter table public.goals drop column if exists module;

notify pgrst, 'reload schema';
