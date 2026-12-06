-- Estación meteorológica Ecowitt: lecturas cada 5 minutos.
-- No modifica los registros existentes de rain_entries.

create table if not exists station_readings (
  observed_at     timestamptz primary key,
  temp_c          numeric,
  feels_like_c    numeric,
  dew_point_c     numeric,
  humidity        numeric,
  wind_kmh        numeric,
  gust_kmh        numeric,
  wind_dir        numeric,
  pressure_hpa    numeric,
  rain_rate_mmh   numeric,
  rain_daily_mm   numeric,
  rain_event_mm   numeric,
  rain_monthly_mm numeric,
  rain_yearly_mm  numeric,
  uvi             numeric,
  solar_wm2       numeric,
  inserted_at     timestamptz not null default now()
);

alter table station_readings enable row level security;

-- Lectura pública; la escritura la hace solo la Edge Function con la service role.
create policy "Lectura publica estacion" on station_readings
  for select to anon, authenticated using (true);

alter publication supabase_realtime add table station_readings;

-- Origen de cada registro de lluvia. Todo lo existente queda como 'manual'.
alter table rain_entries add column if not exists source text not null default 'manual';

-- Necesario para el "on conflict" de abajo. No cambia datos: si ya existe una
-- clave equivalente, solo agrega un índice.
create unique index if not exists rain_entries_user_date_key on rain_entries (user_id, date);

-- Carga la lluvia diaria de la estación sin pisar nunca un registro manual.
-- Si p_user es null, usa el perfil marcado como predeterminado.
create or replace function sync_station_rain(p_user uuid, p_date date, p_mm numeric)
returns void
language sql
security definer
set search_path = public
as $$
  insert into rain_entries (user_id, date, mm, note, source, updated_at)
  select coalesce(p_user, (select id from profiles order by is_default desc nulls last limit 1)),
         p_date, p_mm, 'Estación meteorológica', 'estacion', now()
  on conflict (user_id, date) do update
    set mm = excluded.mm, updated_at = now()
    where rain_entries.source = 'estacion' and rain_entries.mm is distinct from excluded.mm;
$$;

revoke all on function sync_station_rain(uuid, date, numeric) from public, anon, authenticated;
