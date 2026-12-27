-- Finanzas: evolución del sueldo. Los aumentos reales se cargan por mes de cobro; los que faltan
-- se estiman por IPC. El neto puede escribirse en un ingreso de la planilla de Gastos.
create table public.fin_sueldo (
  id boolean primary key default true check (id),
  bruto numeric(16,2) check (bruto > 0),                              -- null: todavía no se cargó
  bruto_mes date check (extract(day from bruto_mes) = 1),             -- mes de cobro de ese bruto
  aumento_mes date not null check (extract(day from aumento_mes) = 1), -- un mes con aumento
  aumento_cada smallint not null default 3 check (aumento_cada between 1 and 24),
  jubilacion numeric(5,2) not null default 11 check (jubilacion between 0 and 50),
  obra_social numeric(5,2) not null default 3 check (obra_social between 0 and 50),
  ley numeric(5,2) not null default 3 check (ley between 0 and 50),    -- ley 19.032
  conyuge boolean not null default false,
  hijos numeric(3,1) not null default 0 check (hijos between 0 and 20), -- 0,5: lo deducen entre dos
  otras numeric(16,2) not null default 0 check (otras >= 0),           -- otras deducciones, por mes
  aguinaldo boolean not null default true,
  item_id bigint references public.fin_items(id) on delete set null,   -- null: no se suma a Gastos
  check ((bruto is null) = (bruto_mes is null))
);
create table public.fin_sueldo_aumentos (
  mes date primary key check (extract(day from mes) = 1),
  porcentaje numeric(7,3) not null check (porcentaje > -100 and porcentaje < 1000)
);
create index on public.fin_sueldo (item_id);

do $$
declare t text;
begin
  foreach t in array array['fin_sueldo', 'fin_sueldo_aumentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Solo el dueño" on public.%I for all to authenticated
      using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()))', t);
  end loop;
end $$;
