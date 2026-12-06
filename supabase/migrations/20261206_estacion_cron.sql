-- Llama a la Edge Function ecowitt-sync cada 5 minutos.
-- Se aplica después de desplegar la función y cargar los secretos.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'ecowitt-sync',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/ecowitt-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'anon_key')
    ),
    body := '{}'::jsonb
  );
  $$
);
