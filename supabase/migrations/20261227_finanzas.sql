-- Finanzas personales (carpeta finanzas/): sitio privado de un solo usuario que
-- comparte el proyecto de Supabase con Chaparrón y el mercado inmobiliario.
-- Tener cuenta en Chaparrón no alcanza: solo entra el usuario anotado en fin_dueno.
-- El repo es público: acá no van montos ni emails.

create table public.fin_dueno (
  unico boolean primary key default true check (unico),
  user_id uuid not null references auth.users(id) on delete cascade
);
comment on table public.fin_dueno is 'Único usuario con acceso a las tablas fin_*. Se carga con fin_vincular() desde el SQL editor.';

create or replace function public.fin_es_dueno() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fin_dueno d where d.user_id = (select auth.uid()));
$$;

-- Se corre a mano como administrador: select public.fin_vincular('<email>');
-- También borra el perfil público que Chaparrón le crea a todo usuario nuevo.
create or replace function public.fin_vincular(p_email text) returns text
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then raise exception 'No hay un usuario con ese email'; end if;
  if exists (select 1 from public.rain_entries where user_id = v_id)
     or exists (select 1 from public.stations where owner = v_id) then
    raise exception 'Ese usuario es de Chaparrón. Creá uno aparte para finanzas.';
  end if;
  insert into public.fin_dueno (user_id) values (v_id)
    on conflict (unico) do update set user_id = excluded.user_id;
  delete from public.profiles where id = v_id and not is_default;
  return 'Listo';
end $$;

create table public.fin_config (
  id boolean primary key default true check (id),
  ipc_mensual numeric(6,3) not null default 3 check (ipc_mensual > -100),
  cotiz_usd numeric(14,2) not null default 0 check (cotiz_usd >= 0),
  cotiz_eur numeric(14,2) not null default 0 check (cotiz_eur >= 0),
  -- 'restante': suma a Rendimiento esperado lo que falta del mes; 'mes': el mes entero
  fima_modo text not null default 'restante' check (fima_modo in ('restante', 'mes'))
);
insert into public.fin_config default values;

create table public.fin_cuentas (
  id bigint generated always as identity primary key,
  seccion text not null check (seccion in ('pesos', 'usd_liquido', 'usd_invertido')),
  nombre text not null,
  monto numeric(16,2) not null default 0,      -- pesos o dólares, según la sección
  monto_eur numeric(16,2) not null default 0,  -- solo usd_liquido
  resta boolean not null default false,        -- deuda en contra
  en_teorico boolean not null default true,    -- pesos que cuentan como poder de compra en dólares
  suma_fima boolean not null default false,    -- se le suma el rendimiento planificado de FIMA
  orden integer not null default 0
);

create table public.fin_items (
  id bigint generated always as identity primary key,
  nombre text not null,
  tipo text not null default 'gasto' check (tipo in ('gasto', 'ingreso')),
  color text not null default 'gris',
  orden integer not null default 0
);

create table public.fin_montos (
  item_id bigint not null references public.fin_items(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  monto numeric(16,2) not null,
  base_mes date check (base_mes < mes),        -- si es proyectado por IPC, mes del que sale
  hecho boolean not null default false,        -- ya pagado o cobrado
  primary key (item_id, mes)
);

create table public.fin_tarjetas (
  id bigint generated always as identity primary key,
  nombre text not null,
  color text not null default 'gris',
  recargo numeric(6,3) not null default 1.5 check (recargo >= 0),
  orden integer not null default 0
);

create table public.fin_consumos (
  id bigint generated always as identity primary key,
  tarjeta_id bigint not null references public.fin_tarjetas(id) on delete cascade,
  nombre text not null,
  orden integer not null default 0
);
create index fin_consumos_tarjeta on public.fin_consumos (tarjeta_id);

create table public.fin_consumo_montos (
  consumo_id bigint not null references public.fin_consumos(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  monto numeric(16,2) not null,
  primary key (consumo_id, mes)
);

-- Una fila = el resumen de esa tarjeta ya se pagó ese mes
create table public.fin_tarjeta_pagos (
  tarjeta_id bigint not null references public.fin_tarjetas(id) on delete cascade,
  mes date not null check (extract(day from mes) = 1),
  primary key (tarjeta_id, mes)
);

create table public.fin_fima (
  mes date primary key check (extract(day from mes) = 1),
  desde date not null,
  hasta date not null,
  monto_inicial numeric(16,2) not null default 0,
  tna numeric(7,3) not null default 0,
  check (hasta >= desde)
);

create table public.fin_fima_movs (
  id bigint generated always as identity primary key,
  mes date not null references public.fin_fima(mes) on delete cascade,
  fecha date not null,
  retiro numeric(16,2) not null                -- negativo = aporte
);
create index fin_fima_movs_mes on public.fin_fima_movs (mes);

-- Permisos: nada para anon; authenticated pasa siempre por la política del dueño.
do $$
declare t text;
begin
  foreach t in array array['fin_config','fin_cuentas','fin_items','fin_montos','fin_tarjetas',
    'fin_consumos','fin_consumo_montos','fin_tarjeta_pagos','fin_fima','fin_fima_movs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Solo el dueño" on public.%I for all to authenticated
      using ((select public.fin_es_dueno())) with check ((select public.fin_es_dueno()))', t);
  end loop;
end $$;

alter table public.fin_dueno enable row level security;
revoke all on public.fin_dueno from anon, authenticated;
revoke all on function public.fin_es_dueno() from public, anon;
grant execute on function public.fin_es_dueno() to authenticated;
revoke all on function public.fin_vincular(text) from public, anon, authenticated, service_role;
