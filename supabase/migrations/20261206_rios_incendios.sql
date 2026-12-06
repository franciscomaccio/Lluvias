-- Tarjetas 3 (ríos) y 4 (incendios). Se puede pegar entero en el SQL Editor de Supabase.

-- ---------- Ríos: estaciones del INA y alturas horarias ----------
create table if not exists public.river_stations (
  series_id integer primary key,          -- id de la serie de altura en alerta.ina.gob.ar/a5
  river text not null,
  place text not null,
  lat double precision,
  lon double precision,
  sort smallint not null default 0,
  active boolean not null default true
);
create table if not exists public.river_readings (
  series_id integer not null references public.river_stations(series_id) on delete cascade,
  observed_at timestamptz not null,
  level_m numeric(7,3) not null,
  primary key (series_id, observed_at)
);
create index if not exists river_readings_time on public.river_readings (observed_at desc);

insert into public.river_stations (series_id, river, place, lat, lon, sort) values
  (36828, 'Anizacate', 'Santa Ana', -31.69, -64.54, 1),
  (37574, 'Segundo', 'Despeñaderos', -31.80, -64.31, 2),
  (36950, 'Grande', 'Ume Pay', -32.22, -64.75, 3),
  (37559, 'Santa Catalina', 'Colonia Hogar', -30.85, -64.27, 4),
  (32675, 'Suquía', 'Camino secundario', -30.96, -63.00, 5),
  (37578, 'Tercero', 'Villa María', -32.42, -63.24, 6),
  (33099, 'Las Barrancas', 'Alpa Corral', -32.69, -64.72, 7),
  (33677, 'Cuarto', 'La Carlota', -33.41, -63.29, 8)
on conflict (series_id) do nothing;

-- ---------- Incendios: peligro (FWI) en grilla y focos de calor ----------
create table if not exists public.fire_danger (
  day date not null,
  lon real not null,
  lat real not null,
  fwi real, ffmc real, isi real, bui real,
  temp_c real, rh real, wind_kmh real, rain_mm real,
  computed_at timestamptz not null default now(),
  primary key (day, lon, lat)
);
create table if not exists public.fire_hotspots (
  id text primary key,
  lat real not null,
  lon real not null,
  acq_at timestamptz not null,
  satellite text,
  confidence text,
  frp real,
  daynight text
);
create index if not exists fire_hotspots_time on public.fire_hotspots (acq_at desc);

-- ---------- Lectura pública (la web usa la anon key) ----------
alter table public.river_stations enable row level security;
alter table public.river_readings enable row level security;
alter table public.fire_danger enable row level security;
alter table public.fire_hotspots enable row level security;
drop policy if exists "lectura publica" on public.river_stations;
create policy "lectura publica" on public.river_stations for select using (true);
drop policy if exists "lectura publica" on public.river_readings;
create policy "lectura publica" on public.river_readings for select using (true);
drop policy if exists "lectura publica" on public.fire_danger;
create policy "lectura publica" on public.fire_danger for select using (true);
drop policy if exists "lectura publica" on public.fire_hotspots;
create policy "lectura publica" on public.fire_hotspots for select using (true);

-- ---------- Tareas programadas (hora UTC; Córdoba = UTC-3) ----------
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Ríos: cada hora, a los 20 minutos.
select cron.schedule('rivers-sync', '20 * * * *', $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/rivers-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
$$);

-- Peligro de incendio: 9:40 y 15:40 de Córdoba.
select cron.schedule('fire-danger-sync', '40 12,18 * * *', $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/fire-sync?solo=riesgo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'),
    body := '{}'::jsonb, timeout_milliseconds := 120000);
$$);

-- Focos de calor: cada hora, a los 50 minutos.
select cron.schedule('fire-hotspots-sync', '50 * * * *', $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/fire-sync?solo=focos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
$$);
