-- Finanzas: cuándo acredita cada cuenta lo que rinde un fin de semana o feriado.
-- true: todo junto el primer día no hábil (FIMA); false: recién el siguiente día hábil.
alter table public.fin_cuentas add column adelanta boolean not null default false;
update public.fin_cuentas set adelanta = true where fondo like 'Fima %';
