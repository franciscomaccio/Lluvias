-- Estaciones Ecowitt de otros usuarios.
-- La estación de Fran sigue igual (station_latest / station_readings / ecowitt-sync).
-- Las de los demás van en tablas aparte y las sincroniza la función stations-sync.
--
-- Seguridad:
--  * Las claves (Application Key, API Key) y la MAC se guardan cifradas en Supabase Vault.
--    Ninguna política deja leerlas desde la web: solo las funciones del servidor
--    (service_role) con station_credentials().
--  * Cada estación es privada (solo la ve su dueño) salvo que el dueño la marque pública.

create table if not exists public.stations (
  id             uuid primary key default gen_random_uuid(),
  owner          uuid not null unique references auth.users (id) on delete cascade, -- una por usuario, por ahora
  name           text not null check (char_length(name) between 1 and 60),
  location_label text check (char_length(location_label) <= 80),
  lat            double precision check (lat between -90 and 90),
  lon            double precision check (lon between -180 and 180),
  is_public      boolean not null default false,
  created_at     timestamptz not null default now(),
  last_ok_at     timestamptz,
  last_error     text
);
alter table public.stations enable row level security;

drop policy if exists "stations: ver publicas o propia" on public.stations;
create policy "stations: ver publicas o propia" on public.stations
  for select to anon, authenticated using (is_public or (select auth.uid()) = owner);

-- El dueño puede cambiar nombre, ubicación y si es pública (las claves no están acá).
drop policy if exists "stations: cambiar propia" on public.stations;
create policy "stations: cambiar propia" on public.stations
  for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);

drop policy if exists "stations: borrar propia" on public.stations;
create policy "stations: borrar propia" on public.stations
  for delete to authenticated using ((select auth.uid()) = owner);

revoke all on public.stations from anon, authenticated;
grant select on public.stations to anon, authenticated;
grant update (name, location_label, lat, lon, is_public), delete on public.stations to authenticated;

-- Referencias a los secretos del Vault. Sin políticas: nadie la lee desde la web.
create table if not exists public.station_secrets (
  station_id      uuid primary key references public.stations (id) on delete cascade,
  mac_secret      uuid not null,
  app_key_secret  uuid not null,
  api_key_secret  uuid not null
);
alter table public.station_secrets enable row level security;
revoke all on public.station_secrets from anon, authenticated;

-- Lo último de cada estación (una fila por estación, se pisa).
create table if not exists public.station_live (
  station_id      uuid primary key references public.stations (id) on delete cascade,
  observed_at     timestamptz not null,
  temp_c          numeric, feels_like_c numeric, dew_point_c numeric, humidity numeric,
  wind_kmh        numeric, gust_kmh numeric, wind_dir numeric, pressure_hpa numeric,
  rain_rate_mmh   numeric, rain_daily_mm numeric, rain_event_mm numeric,
  rain_monthly_mm numeric, rain_yearly_mm numeric, uvi numeric, solar_wm2 numeric,
  updated_at      timestamptz not null default now()
);
-- Historial cada ~10 min, se borra a los 7 días (alcanza para el gráfico de 24 h y la tendencia).
create table if not exists public.station_history (like public.station_live including defaults);
alter table public.station_history drop constraint if exists station_history_pkey;
alter table public.station_history add primary key (station_id, observed_at);
alter table public.station_history drop column if exists updated_at;
alter table public.station_history
  drop constraint if exists station_history_station_fk,
  add constraint station_history_station_fk foreign key (station_id) references public.stations (id) on delete cascade;

-- Se ven si la estación se ve.
create or replace function public.can_see_station(p_station uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.stations s where s.id = p_station and (s.is_public or s.owner = auth.uid()));
$$;

alter table public.station_live enable row level security;
drop policy if exists "station_live: si se ve la estacion" on public.station_live;
create policy "station_live: si se ve la estacion" on public.station_live
  for select to anon, authenticated using (public.can_see_station(station_id));
alter table public.station_history enable row level security;
drop policy if exists "station_history: si se ve la estacion" on public.station_history;
create policy "station_history: si se ve la estacion" on public.station_history
  for select to anon, authenticated using (public.can_see_station(station_id));
revoke all on public.station_live, public.station_history from anon, authenticated;
grant select on public.station_live, public.station_history to anon, authenticated;

do $$ begin
  alter publication supabase_realtime add table public.station_live;
exception when duplicate_object then null; end $$;

-- ---------- Solo para las funciones del servidor (service_role) ----------

-- Guarda o reemplaza las claves de una estación en el Vault.
create or replace function public.save_station_secrets(p_station uuid, p_mac text, p_app_key text, p_api_key text)
returns void language plpgsql security definer set search_path = public, vault as $$
declare old public.station_secrets;
begin
  select * into old from public.station_secrets where station_id = p_station;
  if found then
    perform vault.update_secret(old.mac_secret, p_mac);
    perform vault.update_secret(old.app_key_secret, p_app_key);
    perform vault.update_secret(old.api_key_secret, p_api_key);
  else
    insert into public.station_secrets (station_id, mac_secret, app_key_secret, api_key_secret) values (
      p_station,
      vault.create_secret(p_mac, 'station_mac_' || p_station),
      vault.create_secret(p_app_key, 'station_app_' || p_station),
      vault.create_secret(p_api_key, 'station_api_' || p_station));
  end if;
end $$;

-- Claves descifradas de todas las estaciones, para sincronizar.
create or replace function public.station_credentials()
returns table (station_id uuid, mac text, app_key text, api_key text)
language sql stable security definer set search_path = public, vault as $$
  select s.station_id,
    (select decrypted_secret from vault.decrypted_secrets where id = s.mac_secret),
    (select decrypted_secret from vault.decrypted_secrets where id = s.app_key_secret),
    (select decrypted_secret from vault.decrypted_secrets where id = s.api_key_secret)
  from public.station_secrets s;
$$;

-- Al borrar una estación, se borran también sus secretos del Vault.
create or replace function public.delete_station_secrets()
returns trigger language plpgsql security definer set search_path = public, vault as $$
begin
  delete from vault.secrets where id in (old.mac_secret, old.app_key_secret, old.api_key_secret);
  return old;
end $$;
drop trigger if exists station_secrets_cleanup on public.station_secrets;
create trigger station_secrets_cleanup after delete on public.station_secrets
  for each row execute function public.delete_station_secrets();

revoke all on function public.save_station_secrets(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.station_credentials() from public, anon, authenticated;
revoke all on function public.delete_station_secrets() from public, anon, authenticated;
grant execute on function public.save_station_secrets(uuid, text, text, text) to service_role;
grant execute on function public.station_credentials() to service_role;

-- Estación que cada usuario ve por defecto (null = la de Tejas).
alter table public.user_settings add column if not exists station_id uuid references public.stations (id) on delete set null;

-- Sincronización cada 5 minutos (la de Tejas sigue cada minuto con ecowitt-sync).
-- Usa la misma forma de llamar a las funciones que el cron 'ecowitt-sync'.
select cron.schedule('stations-sync', '*/5 * * * *', (
  select replace(command, 'ecowitt-sync', 'stations-sync') from cron.job where jobname = 'ecowitt-sync'
));
