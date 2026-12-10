-- Lluvia a medianoche: el 10/12 la lectura de las 00:00 traía todavía los 15 mm del
-- día anterior (el contador de la estación se reinicia unos minutos después), y
-- quedaron como lluvia del 10 en el resumen diario y en rain_entries.
-- 1) refresh_station_daily ignora las lecturas de antes del reinicio.
-- 2) Se corrige el 10/12 (el registro de la estación; los manuales no se tocan).

create or replace function refresh_station_daily(p_day date)
returns void
language sql
security definer
set search_path = public
as $$
  with r as (
    select * from station_readings
    where observed_at >= (p_day::timestamp at time zone 'America/Argentina/Cordoba')
      and observed_at <  ((p_day + 1)::timestamp at time zone 'America/Argentina/Cordoba')
  )
  insert into station_daily as d (
    day, n, first_at, last_at,
    temp_max, temp_max_at, temp_min, temp_min_at, temp_avg,
    feels_max, feels_min, dew_avg,
    hum_max, hum_max_at, hum_min, hum_min_at, hum_avg,
    wind_avg, wind_max, wind_max_at, gust_max, gust_max_at, gust_dir,
    press_max, press_max_at, press_min, press_min_at, press_avg,
    rain_mm, rain_rate_max, rain_rate_max_at,
    uvi_max, uvi_max_at, solar_max, solar_max_at, updated_at
  )
  select
    p_day, count(*), min(observed_at), max(observed_at),
    max(temp_c),  (select observed_at from r where temp_c is not null order by temp_c desc, observed_at limit 1),
    min(temp_c),  (select observed_at from r where temp_c is not null order by temp_c asc,  observed_at limit 1),
    round(avg(temp_c), 1),
    max(feels_like_c), min(feels_like_c), round(avg(dew_point_c), 1),
    max(humidity), (select observed_at from r where humidity is not null order by humidity desc, observed_at limit 1),
    min(humidity), (select observed_at from r where humidity is not null order by humidity asc,  observed_at limit 1),
    round(avg(humidity)),
    round(avg(wind_kmh), 1),
    max(wind_kmh), (select observed_at from r where wind_kmh is not null order by wind_kmh desc, observed_at limit 1),
    max(gust_kmh), (select observed_at from r where gust_kmh is not null order by gust_kmh desc, observed_at limit 1),
    (select wind_dir from r where gust_kmh is not null order by gust_kmh desc, observed_at limit 1),
    max(pressure_hpa), (select observed_at from r where pressure_hpa is not null order by pressure_hpa desc, observed_at limit 1),
    min(pressure_hpa), (select observed_at from r where pressure_hpa is not null order by pressure_hpa asc,  observed_at limit 1),
    round(avg(pressure_hpa), 1),
    -- Lluvia del día: el contador diario de la estación. Justo a medianoche puede
    -- llegar todavía el valor de ayer (antes de que se reinicie): una lectura seguida
    -- de otra más baja el mismo día es de antes del reinicio y no cuenta.
    (select max(a.rain_daily_mm) from r a
      where not exists (select 1 from r b where b.observed_at > a.observed_at and b.rain_daily_mm < a.rain_daily_mm)),
    max(rain_rate_mmh), (select observed_at from r where rain_rate_mmh > 0 order by rain_rate_mmh desc, observed_at limit 1),
    max(uvi),       (select observed_at from r where uvi is not null order by uvi desc, observed_at limit 1),
    max(solar_wm2), (select observed_at from r where solar_wm2 is not null order by solar_wm2 desc, observed_at limit 1),
    now()
  from r
  having count(*) > 0
  on conflict (day) do update set
    n = excluded.n, first_at = excluded.first_at, last_at = excluded.last_at,
    temp_max = excluded.temp_max, temp_max_at = excluded.temp_max_at,
    temp_min = excluded.temp_min, temp_min_at = excluded.temp_min_at, temp_avg = excluded.temp_avg,
    feels_max = excluded.feels_max, feels_min = excluded.feels_min, dew_avg = excluded.dew_avg,
    hum_max = excluded.hum_max, hum_max_at = excluded.hum_max_at,
    hum_min = excluded.hum_min, hum_min_at = excluded.hum_min_at, hum_avg = excluded.hum_avg,
    wind_avg = excluded.wind_avg, wind_max = excluded.wind_max, wind_max_at = excluded.wind_max_at,
    gust_max = excluded.gust_max, gust_max_at = excluded.gust_max_at, gust_dir = excluded.gust_dir,
    press_max = excluded.press_max, press_max_at = excluded.press_max_at,
    press_min = excluded.press_min, press_min_at = excluded.press_min_at, press_avg = excluded.press_avg,
    rain_mm = excluded.rain_mm, rain_rate_max = excluded.rain_rate_max, rain_rate_max_at = excluded.rain_rate_max_at,
    uvi_max = excluded.uvi_max, uvi_max_at = excluded.uvi_max_at,
    solar_max = excluded.solar_max, solar_max_at = excluded.solar_max_at,
    updated_at = now();
$$;

delete from rain_entries
where date = '2026-12-10' and source = 'estacion' and mm = 15;

select refresh_station_daily('2026-12-09');
select refresh_station_daily('2026-12-10');
