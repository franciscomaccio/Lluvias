-- Historial: resumen diario de la estación (afuera).
-- Una fila por día (hora de Córdoba) con máximas, mínimas, promedios y la hora
-- en que pasó cada extremo. Las vistas Mes, Año y Todo del Historial leen esta
-- tabla (365 filas por año) en vez de las ~52.000 lecturas de 10 minutos.
-- Se recalcula sola cada 10 minutos (hoy y ayer) con pg_cron.

create table if not exists station_daily (
  day              date primary key,
  n                int not null,
  first_at         timestamptz,
  last_at          timestamptz,
  temp_max         numeric, temp_max_at  timestamptz,
  temp_min         numeric, temp_min_at  timestamptz,
  temp_avg         numeric,
  feels_max        numeric, feels_min    numeric,
  dew_avg          numeric,
  hum_max          numeric, hum_max_at   timestamptz,
  hum_min          numeric, hum_min_at   timestamptz,
  hum_avg          numeric,
  wind_avg         numeric,
  wind_max         numeric, wind_max_at  timestamptz,
  gust_max         numeric, gust_max_at  timestamptz,
  gust_dir         numeric,
  press_max        numeric, press_max_at timestamptz,
  press_min        numeric, press_min_at timestamptz,
  press_avg        numeric,
  rain_mm          numeric,
  rain_rate_max    numeric, rain_rate_max_at timestamptz,
  uvi_max          numeric, uvi_max_at   timestamptz,
  solar_max        numeric, solar_max_at timestamptz,
  updated_at       timestamptz not null default now()
);

alter table station_daily enable row level security;

drop policy if exists "Lectura publica resumen diario" on station_daily;
create policy "Lectura publica resumen diario" on station_daily
  for select to anon, authenticated using (true);

-- Índice para leer las lecturas de un día sin recorrer toda la tabla.
create index if not exists station_readings_observed_at_idx on station_readings (observed_at);

-- Recalcula el resumen de un día (fecha local de Córdoba).
create or replace function refresh_station_daily(p_day date)
returns void
language sql
security definer
set search_path = public
as $$
  with r as (
    select * from station_readings
    where observed_at >= (p_day::timestamp at time zone 'America/Argentina/Cordoba')
      and observed_at <  ((p_day + 1)::timestamp at time zone 'America/Argentina/Cordoba')
  )
  insert into station_daily as d (
    day, n, first_at, last_at,
    temp_max, temp_max_at, temp_min, temp_min_at, temp_avg,
    feels_max, feels_min, dew_avg,
    hum_max, hum_max_at, hum_min, hum_min_at, hum_avg,
    wind_avg, wind_max, wind_max_at, gust_max, gust_max_at, gust_dir,
    press_max, press_max_at, press_min, press_min_at, press_avg,
    rain_mm, rain_rate_max, rain_rate_max_at,
    uvi_max, uvi_max_at, solar_max, solar_max_at, updated_at
  )
  select
    p_day, count(*), min(observed_at), max(observed_at),
    max(temp_c),  (select observed_at from r where temp_c is not null order by temp_c desc, observed_at limit 1),
    min(temp_c),  (select observed_at from r where temp_c is not null order by temp_c asc,  observed_at limit 1),
    round(avg(temp_c), 1),
    max(feels_like_c), min(feels_like_c), round(avg(dew_point_c), 1),
    max(humidity), (select observed_at from r where humidity is not null order by humidity desc, observed_at limit 1),
    min(humidity), (select observed_at from r where humidity is not null order by humidity asc,  observed_at limit 1),
    round(avg(humidity)),
    round(avg(wind_kmh), 1),
    max(wind_kmh), (select observed_at from r where wind_kmh is not null order by wind_kmh desc, observed_at limit 1),
    max(gust_kmh), (select observed_at from r where gust_kmh is not null order by gust_kmh desc, observed_at limit 1),
    (select wind_dir from r where gust_kmh is not null order by gust_kmh desc, observed_at limit 1),
    max(pressure_hpa), (select observed_at from r where pressure_hpa is not null order by pressure_hpa desc, observed_at limit 1),
    min(pressure_hpa), (select observed_at from r where pressure_hpa is not null order by pressure_hpa asc,  observed_at limit 1),
    round(avg(pressure_hpa), 1),
    max(rain_daily_mm),
    max(rain_rate_mmh), (select observed_at from r where rain_rate_mmh > 0 order by rain_rate_mmh desc, observed_at limit 1),
    max(uvi),       (select observed_at from r where uvi is not null order by uvi desc, observed_at limit 1),
    max(solar_wm2), (select observed_at from r where solar_wm2 is not null order by solar_wm2 desc, observed_at limit 1),
    now()
  from r
  having count(*) > 0
  on conflict (day) do update set
    n = excluded.n, first_at = excluded.first_at, last_at = excluded.last_at,
    temp_max = excluded.temp_max, temp_max_at = excluded.temp_max_at,
    temp_min = excluded.temp_min, temp_min_at = excluded.temp_min_at, temp_avg = excluded.temp_avg,
    feels_max = excluded.feels_max, feels_min = excluded.feels_min, dew_avg = excluded.dew_avg,
    hum_max = excluded.hum_max, hum_max_at = excluded.hum_max_at,
    hum_min = excluded.hum_min, hum_min_at = excluded.hum_min_at, hum_avg = excluded.hum_avg,
    wind_avg = excluded.wind_avg, wind_max = excluded.wind_max, wind_max_at = excluded.wind_max_at,
    gust_max = excluded.gust_max, gust_max_at = excluded.gust_max_at, gust_dir = excluded.gust_dir,
    press_max = excluded.press_max, press_max_at = excluded.press_max_at,
    press_min = excluded.press_min, press_min_at = excluded.press_min_at, press_avg = excluded.press_avg,
    rain_mm = excluded.rain_mm, rain_rate_max = excluded.rain_rate_max, rain_rate_max_at = excluded.rain_rate_max_at,
    uvi_max = excluded.uvi_max, uvi_max_at = excluded.uvi_max_at,
    solar_max = excluded.solar_max, solar_max_at = excluded.solar_max_at,
    updated_at = now();
$$;

revoke all on function refresh_station_daily(date) from public, anon, authenticated;

-- Carga inicial: todos los días que ya tienen lecturas.
select refresh_station_daily(d)
from (select distinct (observed_at at time zone 'America/Argentina/Cordoba')::date d from station_readings) s;

-- Cada 10 minutos (2 después de cada guardado del historial): hoy y ayer.
select cron.unschedule(jobid) from cron.job where jobname = 'station-daily';
select cron.schedule(
  'station-daily',
  '2-59/10 * * * *',
  $$
  select refresh_station_daily((now() at time zone 'America/Argentina/Cordoba')::date);
  select refresh_station_daily((now() at time zone 'America/Argentina/Cordoba')::date - 1);
  $$
);
