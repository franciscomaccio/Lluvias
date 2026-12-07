-- La estación de Tejas pasa a ser una estación más de la tabla stations, a nombre de su
-- dueño (el perfil predeterminado), marcada como principal (builtin).
-- Sus datos siguen viniendo de station_latest / station_readings (ecowitt-sync, cada minuto):
-- no tiene claves en el Vault y stations-sync no la toca, así que no se duplica nada.
-- La principal es siempre pública y no se puede borrar desde la web.

alter table public.stations add column if not exists builtin boolean not null default false;
create unique index if not exists stations_una_principal on public.stations (builtin) where builtin;

drop policy if exists "stations: cambiar propia" on public.stations;
create policy "stations: cambiar propia" on public.stations
  for update to authenticated
  using ((select auth.uid()) = owner)
  with check ((select auth.uid()) = owner and (not builtin or is_public));

drop policy if exists "stations: borrar propia" on public.stations;
create policy "stations: borrar propia" on public.stations
  for delete to authenticated using ((select auth.uid()) = owner and not builtin);

insert into public.stations (owner, name, location_label, lat, lon, is_public, builtin)
select p.id, 'TejasFran - Malagueño, Córdoba, AR', p.location_label, p.lat, p.lon, true, true
from public.profiles p
where p.is_default
  and not exists (select 1 from public.stations where builtin)
  and not exists (select 1 from public.stations s where s.owner = p.id)
limit 1;

select id, name, lat, lon, is_public, builtin from public.stations where builtin;
