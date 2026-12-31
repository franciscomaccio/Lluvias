-- Finanzas: contratos de alquiler que se cobran. El neto de cada mes se escribe en el ingreso
-- elegido de la planilla de Gastos.
create table public.fin_alquileres (
  id bigint generated always as identity primary key,
  nombre text not null check (length(trim(nombre)) between 1 and 80),
  item_id bigint references public.fin_items(id) on delete set null, -- null: no se suma a Gastos
  inicio date not null check (extract(day from inicio) = 1),
  meses smallint not null check (meses between 1 and 120),
  monto numeric(16,2) not null check (monto > 0),                    -- el de los primeros meses
  ajuste_cada smallint not null default 3 check (ajuste_cada between 0 and 24), -- 0: sin ajuste
  comision numeric(5,2) not null default 0 check (comision >= 0 and comision < 100)
);
-- Lo que cobra de verdad la inmobiliaria desde un ajuste, si difiere del cálculo por IPC.
create table public.fin_alquiler_valores (
  alquiler_id bigint not null references public.fin_alquileres(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  monto numeric(16,2) not null check (monto > 0),
  primary key (alquiler_id, mes)
);
create index on public.fin_alquileres (item_id);

do $$
declare t text;
begin
  foreach t in array array['fin_alquileres', 'fin_alquiler_valores'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Solo el dueño" on public.%I for all to authenticated
      using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()))', t);
  end loop;
end $$;
