-- Finanzas: el sueldo se cobra el último día hábil y en Gastos cuenta para el mes siguiente. El
-- aguinaldo de diciembre se paga antes, así que cuenta para diciembre; si es falso, va con el sueldo.
alter table public.fin_sueldo add column aguinaldo_dic_antes boolean not null default true;
