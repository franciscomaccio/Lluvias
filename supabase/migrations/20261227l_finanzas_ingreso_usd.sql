-- Finanzas: un ingreso cargado en dólares guarda acá su monto. "monto" sigue siendo en pesos, y se
-- actualiza con la cotización hasta que se cobra o termina el mes.
alter table public.fin_montos add column monto_usd numeric(16,2);
