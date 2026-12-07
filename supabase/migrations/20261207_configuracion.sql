-- Configuración por usuario: orden y tarjetas ocultas (las usa configuracion.js).
-- Cada usuario lee y escribe solo su propia fila.
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  cards jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint user_settings_cards_size check (pg_column_size(cards) < 4000)
);

alter table public.user_settings enable row level security;

drop policy if exists "user_settings propia: leer" on public.user_settings;
create policy "user_settings propia: leer" on public.user_settings
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "user_settings propia: crear" on public.user_settings;
create policy "user_settings propia: crear" on public.user_settings
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings propia: cambiar" on public.user_settings;
create policy "user_settings propia: cambiar" on public.user_settings
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "user_settings propia: borrar" on public.user_settings;
create policy "user_settings propia: borrar" on public.user_settings
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.user_settings from anon;
grant select, insert, update, delete on public.user_settings to authenticated;
