-- Finanzas: resumen mes a mes. Movimientos de ahorro y cómo cerró cada mes.
create table public.fin_movimientos (
  id bigint generated always as identity primary key,
  mes date not null check (extract(day from mes) = 1),
  tipo text not null check (tipo in ('compra', 'uso', 'inversion', 'rescate')), -- compra y uso en dólares; inversion y rescate en pesos
  lugar text not null default '',
  monto numeric(16,2) not null check (monto > 0)
);
create index fin_movimientos_mes on public.fin_movimientos (mes);

create table public.fin_cierres (
  mes date primary key check (extract(day from mes) = 1),
  cotizacion numeric(14,2) check (cotizacion > 0),
  pesos numeric(16,2),
  liquido_usd numeric(16,2),
  invertido_usd numeric(16,2),
  comentario text not null default ''
);

do $$
declare t text;
begin
  foreach t in array array['fin_movimientos','fin_cierres'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Solo el dueño" on public.%I for all to authenticated
      using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()))', t);
  end loop;
end $$;
