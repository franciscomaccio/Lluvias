-- Llama a la Edge Function ecowitt-sync cada 5 minutos.
-- Se aplica después de desplegar la función y cargar los secretos.
-- La clave es la anon key pública (la misma de config.js).
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'ecowitt-sync',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/ecowitt-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'
    ),
    body := '{}'::jsonb
  );
  $$
);
