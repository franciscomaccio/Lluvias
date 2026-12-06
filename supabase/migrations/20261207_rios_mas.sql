-- 4 ríos más para la tarjeta de ríos (series del INA con datos al día el 2026-12-06).
insert into public.river_stations (series_id, river, place, lat, lon, sort, active) values
  (34345, 'Tercero', 'Piedras Moras', -32.17, -64.23, 9, true),
  (36918, 'Durazno', 'La Florida', -32.22, -64.77, 10, true),
  (33948, 'Guanasacate', 'Jesús María', -30.97, -64.09, 11, true),
  (37597, 'Quinto', 'Ruta 35', -34.22, -64.39, 12, true)
on conflict (series_id) do update set active = true;
