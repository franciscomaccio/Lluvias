-- Avisos al celular (Web Push) para los usuarios habilitados (private_viewers).
-- La Edge Function weather-alerts revisa la estación cada 5 minutos y manda los avisos.

-- Un registro por celular/navegador suscripto.
create table if not exists push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  -- Qué avisos quiere este celular: lluvia, rafaga, granizo, presion, helada.
  prefs      jsonb not null default '{"lluvia":true,"rafaga":true,"granizo":true,"presion":true,"helada":true}',
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Estado de los avisos (para mandar cada uno una sola vez por evento).
-- La fila 'vapid' guarda las claves de Web Push; la crea la función y solo la lee la service role.
create table if not exists alert_state (
  id         text primary key,
  data       jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- Historial de avisos mandados.
create table if not exists alert_log (
  id         bigint generated always as identity primary key,
  kind       text not null,
  title      text not null,
  body       text,
  sent       int not null default 0,
  created_at timestamptz not null default now()
);

alter table push_subscriptions enable row level security;
alter table alert_state enable row level security;
alter table alert_log enable row level security;

-- Cada habilitado ve solo sus suscripciones; se escriben por las funciones de abajo.
drop policy if exists "Avisos propios" on push_subscriptions;
create policy "Avisos propios" on push_subscriptions
  for select to authenticated using (user_id = auth.uid() and can_see_private());

drop policy if exists "Historial de avisos para habilitados" on alert_log;
create policy "Historial de avisos para habilitados" on alert_log
  for select to authenticated using (can_see_private());

revoke all on push_subscriptions, alert_state, alert_log from anon;
revoke insert, update, delete on push_subscriptions, alert_log from authenticated;
revoke all on alert_state from authenticated;

-- Guarda (o actualiza) la suscripción de este celular con sus preferencias.
create or replace function save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_prefs jsonb, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not can_see_private() then
    raise exception 'No habilitado';
  end if;
  insert into push_subscriptions (endpoint, user_id, p256dh, auth, prefs, user_agent)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, coalesce(p_prefs, '{}'::jsonb), p_user_agent)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        prefs = excluded.prefs, user_agent = excluded.user_agent, updated_at = now();
end;
$$;

-- Borra la suscripción de este celular.
create or replace function delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke all on function save_push_subscription(text, text, text, jsonb, text) from public, anon;
revoke all on function delete_push_subscription(text) from public, anon;
grant execute on function save_push_subscription(text, text, text, jsonb, text) to authenticated;
grant execute on function delete_push_subscription(text) to authenticated;
