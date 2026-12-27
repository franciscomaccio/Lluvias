-- Finanzas: lo gastado en cada mes, por ítem y por tarjeta. El mes en curso se actualiza
-- solo; al empezar otro, queda como estaba aunque después cambien los ítems o las tarjetas.
create table public.fin_gastos (
  mes date not null check (extract(day from mes) = 1),
  clave text not null,                         -- 'i' + ítem o 't' + tarjeta
  nombre text not null,
  color text not null default 'gris',
  previsto numeric(16,2) not null default 0,
  gastado numeric(16,2) not null default 0,
  de_a_poco boolean not null default false,    -- lo que no se gastó no es un pago sin marcar
  orden integer not null default 0,
  primary key (mes, clave)
);
alter table public.fin_gastos enable row level security;
revoke all on public.fin_gastos from anon, authenticated;
grant select, insert, update, delete on public.fin_gastos to authenticated;
create policy "Solo el dueño" on public.fin_gastos for all to authenticated
  using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()));
