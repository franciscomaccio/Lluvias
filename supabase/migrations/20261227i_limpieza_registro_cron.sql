-- Limpieza diaria del registro de pg_cron (cron.job_run_details).
-- pg_cron anota cada ejecución y nunca borra: eran unos 2 MB por día.
-- Todos los días a las 04:17 (hora argentina) quedan solo los últimos 7 días.
-- No toca ninguna tabla de datos. Volver a correrlo solo reprograma la tarea.
select cron.schedule(
  'limpiar-registro-cron',
  '17 7 * * *',
  $$delete from cron.job_run_details where start_time < now() - interval '7 days'$$
);
