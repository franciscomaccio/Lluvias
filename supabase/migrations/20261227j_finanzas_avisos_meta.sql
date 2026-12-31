-- Finanzas: avisos de vencimientos y de fin de mes, y meta de ahorro.
alter table public.fin_items add column vence_dia smallint check (vence_dia between 1 and 31);
alter table public.fin_tarjetas add column vence_dia smallint check (vence_dia between 1 and 31);
alter table public.fin_config
  add column meta_usd numeric(16,2) check (meta_usd > 0),
  add column meta_mes date check (extract(day from meta_mes) = 1);

-- Dispositivos que reciben avisos.
create table public.fin_suscripciones (
  endpoint text primary key check (endpoint like 'https://%'),
  p256dh text not null,
  auth text not null,
  creada timestamptz not null default now()
);
alter table public.fin_suscripciones enable row level security;
revoke all on public.fin_suscripciones from anon, authenticated;
grant select, insert, update, delete on public.fin_suscripciones to authenticated;
create policy "Solo el dueño" on public.fin_suscripciones for all to authenticated
  using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()));

-- Claves de envío ('vapid') y días ya avisados ('aviso-AAAA-MM-DD'). Solo la usa la función.
create table public.fin_avisos_estado (
  id text primary key,
  valor jsonb not null default '{}',
  creado timestamptz not null default now()
);
alter table public.fin_avisos_estado enable row level security;
revoke all on public.fin_avisos_estado from anon, authenticated;

-- Todos los días a las 9:00 de Argentina. A las 9:30 reintenta si no se pudo mandar.
select cron.schedule('fin-avisos', '0,30 12 * * *', $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/fin-avisos',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);
