-- Finanzas: rendimiento esperado según el saldo y la tasa de cada cuenta. Reemplaza al plan
-- de FIMA; fin_fima y fin_fima_movs quedan guardadas, sin uso.
alter table public.fin_cuentas
  add column tna numeric(7,3) check (tna between 0 and 1000), -- null: no rinde
  add column fondo text;                                      -- de qué fondo se lee la tasa; null: a mano
-- Si cuenta también lo que rinden sábados, domingos y feriados
alter table public.fin_config add column dias_corridos boolean not null default false;
