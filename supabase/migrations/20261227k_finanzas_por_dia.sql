-- Finanzas: gastos que se calculan por día trabajado (hoy, Gastos casa). El monto de cada mes
-- sale de los días hábiles, las horas y el valor de la hora, que se actualiza por IPC.
create table public.fin_por_dia (
  item_id bigint primary key references public.fin_items(id) on delete cascade,
  dias smallint[] not null check (cardinality(dias) > 0 and dias <@ array[0,1,2,3,4,5,6]::smallint[]), -- 0 es domingo
  horas numeric(5,2) not null check (horas > 0 and horas <= 24),
  aguinaldo boolean not null default true      -- en junio y diciembre, 50 % de lo del mes
);

-- Valor de la hora puesto a mano desde un mes. Los meses siguientes le suman el IPC.
create table public.fin_por_dia_valores (
  item_id bigint not null references public.fin_por_dia(item_id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  valor numeric(14,2) not null check (valor > 0),
  primary key (item_id, mes)
);

-- Lo que cada mes tiene de distinto o de pagado:
--   'dia': horas si no son las de siempre (0: no vino) y lo pagado por ese día
--   'aguinaldo' y 'otro' (pagos sueltos a cuenta del mes): lo pagado, con el día 1 del mes
create table public.fin_por_dia_pagos (
  item_id bigint not null references public.fin_por_dia(item_id) on delete cascade,
  fecha date not null,
  clase text not null default 'dia' check (clase in ('dia', 'aguinaldo', 'otro')),
  horas numeric(5,2) check (horas >= 0 and horas <= 24),
  pagado numeric(16,2) check (pagado >= 0),    -- null: sin pagar
  primary key (item_id, fecha, clase)
);

-- Copia de lo publicado, para que los montos no cambien si la fuente no responde.
create table public.fin_ipc (
  mes date primary key check (extract(day from mes) = 1),
  valor numeric(6,2) not null check (valor > -50 and valor < 100)
);
create table public.fin_feriados (             -- solo los que no salen de la ley: puentes y excepcionales
  fecha date primary key,
  nombre text not null default ''
);

do $$
declare t text;
begin
  foreach t in array array['fin_por_dia', 'fin_por_dia_valores', 'fin_por_dia_pagos', 'fin_ipc', 'fin_feriados'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Solo el dueño" on public.%I for all to authenticated
      using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()))', t);
  end loop;
end $$;
