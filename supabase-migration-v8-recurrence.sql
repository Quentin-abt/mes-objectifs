-- =====================================================================
-- Mes Objectifs — migration v8 : tâches récurrentes
-- Supabase → SQL Editor → New query → coller → Run.
-- Ajoute seulement des colonnes (aucune donnée existante n'est modifiée).
-- Peut être relancé sans risque.
-- =====================================================================
-- repetition    : null (une fois), 'daily', 'weekdays' (lun–ven) ou 'weekly'
-- dates_faites  : jours où l'occurrence a été cochée
-- dates_sautees : jours où l'occurrence a été supprimée
alter table public.tasks add column if not exists repetition text;
alter table public.tasks add column if not exists dates_faites text[] not null default '{}';
alter table public.tasks add column if not exists dates_sautees text[] not null default '{}';

-- (rappel v6/v7, sans effet si déjà fait)
alter table public.tasks add column if not exists heure_fin text;
alter table public.goals add column if not exists repos boolean not null default false;

notify pgrst, 'reload schema';
