-- Datos de adentro de la estación (sensor interior de la consola Ecowitt).
-- Son privados: solo los pueden leer los usuarios que estén en private_viewers.
-- No se guardan en station_readings, que es de lectura pública.

create table if not exists indoor_readings (
  observed_at  timestamptz primary key,
  temp_c       numeric,
  humidity     numeric,
  feels_like_c numeric,
  dew_point_c  numeric,
  inserted_at  timestamptz not null default now()
);

-- Quiénes pueden ver los datos privados (por id de usuario, no por email,
-- para que nadie pueda registrarse con el email de otro y ganar acceso).
create table if not exists private_viewers (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  label    text,
  added_at timestamptz not null default now()
);

alter table indoor_readings enable row level security;
alter table private_viewers enable row level security;
-- private_viewers no tiene políticas: nadie la lee ni la escribe desde la web.

create or replace function can_see_private()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from private_viewers where user_id = auth.uid());
$$;

revoke all on function can_see_private() from public, anon;
grant execute on function can_see_private() to authenticated;

drop policy if exists "Adentro solo para habilitados" on indoor_readings;
create policy "Adentro solo para habilitados" on indoor_readings
  for select to authenticated using (can_see_private());

revoke all on indoor_readings from anon;
revoke all on private_viewers from anon, authenticated;

-- Los habilitados se cargan a mano desde el SQL editor (no van en el repo, que es público):
--   insert into private_viewers (user_id, label)
--   select id, 'Nombre' from auth.users where email = '<email>';
