-- Estadísticas del sitio, solo para el dueño (Fran).
-- page_visits ya existía (id, visited_at) con lectura e inserción públicas.
-- Se suman datos por visita y la lectura pasa a ser solo por la función estadisticas_sitio().

alter table public.page_visits
  add column if not exists visitante uuid,                       -- id al azar guardado en el navegador
  add column if not exists propia    boolean not null default false, -- equipo de Fran
  add column if not exists pagina    text check (char_length(pagina) <= 20), -- tarjeta por la que entró
  add column if not exists app       boolean not null default false, -- abierta como app instalada
  add column if not exists widget    boolean not null default false; -- el equipo tiene el widget de Android

create index if not exists page_visits_visited_at on public.page_visits (visited_at);

-- Ya nadie lee la tabla directo: los números salen solo por la función de abajo.
drop policy if exists "Lectura publica de visitas" on public.page_visits;

create or replace function public.estadisticas_sitio()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  tz constant text := 'America/Argentina/Cordoba';
  hoy timestamptz := date_trunc('day', now() at time zone tz) at time zone tz;
  r jsonb;
begin
  if auth.uid() is distinct from '79e5ca14-79bd-4551-9b92-edddac9e434d'::uuid then
    raise exception 'solo para el dueño del sitio';
  end if;

  with v as (select * from page_visits where not propia)
  select jsonb_build_object(
    'visitas', jsonb_build_object(
      'hoy',   (select count(*) from v where visited_at >= hoy),
      'dias7', (select count(*) from v where visited_at >= hoy - interval '6 days'),
      'dias30',(select count(*) from v where visited_at >= hoy - interval '29 days'),
      'total', (select count(*) from v)),
    'visitantes', jsonb_build_object(
      'hoy',   (select count(distinct visitante) from v where visited_at >= hoy),
      'dias7', (select count(distinct visitante) from v where visited_at >= hoy - interval '6 days'),
      'dias30',(select count(distinct visitante) from v where visited_at >= hoy - interval '29 days'),
      'total', (select count(distinct visitante) from v)),
    'visitantes_desde', (select min(visited_at) from v where visitante is not null),
    'con_propias', jsonb_build_object(
      'hoy',   (select count(*) from page_visits where visited_at >= hoy),
      'total', (select count(*) from page_visits)),
    'app30',    (select count(distinct visitante) from v where app and visited_at >= hoy - interval '29 days'),
    'widget30', (select count(distinct visitante) from v where widget and visited_at >= hoy - interval '29 days'),
    'por_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'visitas', d.n, 'visitantes', d.u) order by d.dia), '[]')
                from (select g.dia::date as dia,
                             count(v.id) as n,
                             count(distinct v.visitante) as u
                      from generate_series((hoy - interval '13 days') at time zone tz, hoy at time zone tz, interval '1 day') g(dia)
                      left join v on (v.visited_at at time zone tz)::date = g.dia::date
                      group by g.dia) d),
    'por_tarjeta', (select coalesce(jsonb_object_agg(coalesce(pagina, '?'), n), '{}')
                    from (select pagina, count(*) n from v
                          where visited_at >= hoy - interval '29 days' and pagina is not null
                          group by pagina) t),
    'cuentas',    (select count(*) from auth.users),
    'estaciones', (select count(*) from stations),
    'avisos',     (select count(distinct user_id) from push_subscriptions)
  ) into r;
  return r;
end;
$$;

revoke all on function public.estadisticas_sitio() from public, anon;
grant execute on function public.estadisticas_sitio() to authenticated;
