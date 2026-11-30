-- =====================================================================
-- Mes Objectifs — migration v5 : phrases motivantes personnelles
-- Supabase → SQL Editor → New query → coller tout le script → Run.
-- Ajoute seulement une table (aucune donnée existante n'est modifiée).
-- Peut être relancé sans risque.
-- =====================================================================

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
