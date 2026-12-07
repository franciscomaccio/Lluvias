-- Estación cada minuto: lo último se muestra al minuto, pero el historial
-- (station_readings) se sigue guardando cada 5 minutos para que la base no crezca.
--
-- station_latest tiene UNA sola fila que ecowitt-sync pisa en cada corrida.
-- Así, por más seguido que corra, esta tabla no crece nunca.

create table if not exists station_latest (
  id              smallint primary key default 1 check (id = 1),
  observed_at     timestamptz not null,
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
  updated_at      timestamptz not null default now()
);

alter table station_latest enable row level security;

drop policy if exists "Lectura publica estacion actual" on station_latest;
create policy "Lectura publica estacion actual" on station_latest
  for select to anon, authenticated using (true);

alter publication supabase_realtime add table station_latest;

-- La sincronización pasa de cada 5 minutos a cada minuto.
-- (La función decide sola cuándo toca guardar en el historial.)
select cron.alter_job(
  (select jobid from cron.job where jobname = 'ecowitt-sync'),
  schedule := '* * * * *'
);
