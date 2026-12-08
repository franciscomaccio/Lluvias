-- Tarjeta "Alertas SMN": avisos oficiales vigentes del Servicio Meteorológico Nacional
-- que tocan la provincia de Córdoba. Los carga la Edge Function smn-alerts-sync
-- (feed CAP público del SMN) cada 10 minutos. Se puede pegar entero en el SQL Editor.

create table if not exists public.smn_alerts (
  id text primary key,                 -- identificador CAP + número de bloque
  event text not null,                 -- Tormentas, Lluvias, Viento, Calor extremo...
  level text,                          -- amarillo | naranja | rojo
  severity text,                       -- severidad CAP (Minor/Moderate/Severe/Extreme)
  urgency text,
  headline text,
  description text,
  instruction text,
  onset timestamptz,
  expires timestamptz,
  sent timestamptz,
  areas text not null default '',      -- zonas de Córdoba alcanzadas
  local boolean not null default false, -- true si alcanza a Tejas del Sur / Malagueño
  link text,
  polygons jsonb not null default '[]', -- polígonos CAP [[lat, lon], ...] que tocan Córdoba
  updated_at timestamptz not null default now()
);

-- Última consulta al SMN (para mostrar "consultado hace X min" aunque no haya alertas).
create table if not exists public.smn_sync (
  id smallint primary key default 1 check (id = 1),
  checked_at timestamptz not null default now(),
  ok boolean not null default true,
  error text,
  count integer not null default 0
);

alter table public.smn_alerts enable row level security;
alter table public.smn_sync enable row level security;
drop policy if exists "lectura publica" on public.smn_alerts;
create policy "lectura publica" on public.smn_alerts for select using (true);
drop policy if exists "lectura publica" on public.smn_sync;
create policy "lectura publica" on public.smn_sync for select using (true);

-- Cada 10 minutos (a los 4, 14, 24...).
select cron.unschedule('smn-alerts-sync') where exists (select 1 from cron.job where jobname = 'smn-alerts-sync');
select cron.schedule('smn-alerts-sync', '4-59/10 * * * *', $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/smn-alerts-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'),
    body := '{}'::jsonb, timeout_milliseconds := 60000);
$$);
