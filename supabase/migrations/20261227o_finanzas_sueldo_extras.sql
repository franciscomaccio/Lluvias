-- Finanzas: lo que se suma al sueldo en algunos meses, y lo que diga el recibo de cada mes.
alter table public.fin_sueldo
  add column ingreso date,                                             -- para los días de vacaciones
  add column vacaciones_mes smallint check (vacaciones_mes between 1 and 12), -- null: sin plus
  add column vacaciones_pc numeric(5,2) check (vacaciones_pc between 0 and 100), -- del bruto; null: por antigüedad
  add column bono_mes smallint check (bono_mes between 1 and 12),      -- null: sin bono
  add column bono_sueldos numeric(4,2) not null default 0 check (bono_sueldos >= 0);
create table public.fin_sueldo_meses (
  mes date primary key check (extract(day from mes) = 1),
  ganancias numeric(16,2),                                             -- retención real; negativa: devolución
  compensacion numeric(16,2) check (compensacion >= 0),                -- ley 27.555; sigue hasta el próximo valor
  bono numeric(16,2) check (bono >= 0)                                 -- bono real, sin descuentos
);
alter table public.fin_sueldo_meses enable row level security;
revoke all on public.fin_sueldo_meses from anon, authenticated;
grant select, insert, update, delete on public.fin_sueldo_meses to authenticated;
create policy "Solo el dueño" on public.fin_sueldo_meses for all to authenticated
  using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()));
