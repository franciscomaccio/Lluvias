-- Avisos: revisa la estación cada 5 minutos, 2 minutos después de ecowitt-sync.
-- Se aplica después de desplegar weather-alerts y cargar el secreto VAPID_KEYS.
select cron.schedule('weather-alerts', '2-59/5 * * * *', $$
  select net.http_post(
    url := 'https://boquitxppvmiiwricnvz.supabase.co/functions/v1/weather-alerts',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJvcXVpdHhwcHZtaWl3cmljbnZ6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk1MTYwMzksImV4cCI6MjEwNTA5MjAzOX0.cb5JHJNOSmvnLotPEPs1QEk0R6ykbpa9KEBlUTGIXbU'),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);
