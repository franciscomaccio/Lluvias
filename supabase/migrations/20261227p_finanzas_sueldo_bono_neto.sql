-- Finanzas: el bono se cuenta en sueldos netos o, si es falso, en brutos.
alter table public.fin_sueldo add column bono_neto boolean not null default true;
