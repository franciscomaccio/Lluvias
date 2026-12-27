-- Finanzas: hasta qué mes llegan las proyecciones por IPC. La página las extiende al
-- empezar cada mes, sin volver a llenar las que se cortaron a propósito antes de ese mes.
alter table public.fin_config
  add column proyectado_hasta date not null default '2028-02-01'
  check (extract(day from proyectado_hasta) = 1);
