-- Precios nuevos del mercado inmobiliario de Córdoba, tal como los publica cada fuente
-- (Index Córdoba de Zonaprop, notas de prensa, informes de colegios/cámaras...).
-- No toca inmo_precios: la serie anual 1983–2026 sigue igual. Acá se guarda cada
-- observación con su fecha y su fuente, para poder comparar y, si hace falta,
-- actualizar la serie más adelante.

create table if not exists public.inmo_observaciones (
  id            bigint generated always as identity primary key,
  periodo       date     not null,               -- mes al que se refiere el dato (día 1)
  fuente        text     not null,               -- p. ej. 'Zonaprop Index Córdoba'
  url           text     not null,               -- dónde se publicó
  zona_fuente   text     not null,               -- zona o barrio tal como lo nombra la fuente
  zona          text,                            -- equivalente en inmo_precios.zona, si hay
  tipo          text     not null check (tipo in ('Departamento','Casa','Oficina')),
  usd_m2        numeric  not null check (usd_m2 > 0), -- venta, US$/m² pedido
  nota          text     not null default '',
  cargado_en    timestamptz not null default now(),
  unique (periodo, fuente, zona_fuente, tipo)
);

create index if not exists inmo_observaciones_zona_tipo
  on public.inmo_observaciones (zona, tipo, periodo);

alter table public.inmo_observaciones enable row level security;
drop policy if exists "Lectura publica" on public.inmo_observaciones;
create policy "Lectura publica" on public.inmo_observaciones for select using (true);
