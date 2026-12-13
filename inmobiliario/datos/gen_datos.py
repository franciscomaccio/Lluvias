"""Genera las series del sitio 'Mercado inmobiliario Córdoba 1983–2026'
(copia del tablero de Claude) como migración de Supabase.

Uso:  python3 inmobiliario/datos/gen_datos.py
Escribe supabase/migrations/20261213_inmobiliario.sql (tablas + datos).

IMPORTANTE: no existe una serie pública y homogénea de precios por zona en
Córdoba desde 1983. Este script combina:
  - DATOS publicados (Zonaprop Index Córdoba 2017–2026; ICC-Cba de la Dirección
    General de Estadística y Censos convertido a USD en 2021, 2022, 2024, 2025),
  - ANCLAS derivadas de estudios (Revista QUID 16: deptos 1 dorm en Alberdi,
    Alta Córdoba y General Paz, 2003 y 2016, con crecimiento 2003-08 y 2009-16),
  - ESTIMACIONES propias para el resto (años 1983–2002, multiplicadores por zona
    y por tipo), calibradas con referencias nacionales y relatos de mercado.
Cada fila trae 'calidad' para distinguirlas.
"""
import json, pathlib

AÑOS = list(range(1983, 2027))

def interp(anchors, y):
    ks = sorted(anchors)
    if y <= ks[0]: return anchors[ks[0]]
    if y >= ks[-1]: return anchors[ks[-1]]
    for a, b in zip(ks, ks[1:]):
        if a <= y <= b:
            t = (y - a) / (b - a)
            return anchors[a] + t * (anchors[b] - anchors[a])

# --- Precio de venta, departamentos, promedio Córdoba Capital (USD billete / m2)
VENTA = {1983:480,1984:450,1985:420,1986:440,1987:420,1988:400,1989:330,1990:360,
 1991:420,1992:500,1993:560,1994:600,1995:600,1996:610,1997:640,1998:680,1999:670,
 2000:650,2001:620,2002:380,2003:410,2004:520,2005:640,2006:780,2007:940,2008:1100,
 2009:1080,2010:1080,2011:1120,2012:1150,2013:1180,2014:1150,2015:1170,2016:1230,
 2017:1400,2018:1510,2019:1530,2020:1380,2021:1270,2022:1180,2023:1130,2024:1260,
 2025:1395,2026:1500}
CAL_VENTA = {y: ("dato" if y >= 2017 else "ancla" if y in (2003, 2008, 2016) else "estimación") for y in AÑOS}

# --- Macro: brecha blue/oficial (promedio anual aprox.), cepo, CPI EE.UU.
BRECHA = {1983:1.35,1984:1.40,1985:1.20,1986:1.15,1987:1.25,1988:1.35,1989:1.50,1990:1.05,
 2011:1.06,2012:1.35,2013:1.65,2014:1.55,2015:1.50,2016:1.03,2017:1.02,2018:1.03,
 2019:1.10,2020:1.70,2021:1.85,2022:1.95,2023:1.95,2024:1.30,2025:1.05,2026:1.02}
CEPO = {1983,1984,1985,1986,1987,1988,1989,2012,2013,2014,2015,2019,2020,2021,2022,2023,2024}
CPI = {1983:99.6,1984:103.9,1985:107.6,1986:109.6,1987:113.6,1988:118.3,1989:124.0,1990:130.7,
 1991:136.2,1992:140.3,1993:144.5,1994:148.2,1995:152.4,1996:156.9,1997:160.5,1998:163.0,
 1999:166.6,2000:172.2,2001:177.1,2002:179.9,2003:184.0,2004:188.9,2005:195.3,2006:201.6,
 2007:207.3,2008:215.3,2009:214.5,2010:218.1,2011:224.9,2012:229.6,2013:233.0,2014:236.7,
 2015:237.0,2016:240.0,2017:245.1,2018:251.1,2019:255.7,2020:258.8,2021:271.0,2022:292.7,
 2023:304.7,2024:313.7,2025:322.0,2026:331.0}
# Costo de construcción vivienda tipo (ICC-Cba) en USD oficial / m2
COSTO = {1983:300,1984:330,1985:260,1986:290,1987:280,1988:300,1989:220,1990:330,1991:420,
 1992:480,1993:500,1994:510,1995:500,1996:490,1997:490,1998:490,1999:470,2000:460,2001:450,
 2002:210,2003:240,2004:270,2005:300,2006:340,2007:390,2008:450,2009:460,2010:500,2011:580,
 2012:650,2013:690,2014:610,2015:720,2016:600,2017:700,2018:560,2019:470,2020:470,2021:500,
 2022:620,2023:570,2024:550,2025:600,2026:640}
CAL_COSTO = {y: ("dato" if y in (2021, 2022, 2024, 2025) else "estimación") for y in AÑOS}
# Costo de construcción de OBRA PRIVADA en US$ oficiales / m2 (costo directo: sin IVA,
# terreno ni honorarios). No hay una serie publicada para Córdoba desde 1983, así que se
# arma como ICC-Cba (vivienda social) × un multiplicador anclado en mediciones de Apymeco
# (Buenos Aires, costo directo en dólares):
#   2020: ~US$ 850 (promedio del 1.er semestre)
#   2025: ~US$ 1.340 (nov-dic 2025)
#   2026: ~US$ 1.500 (jun-2026, edificio de PB + 9 pisos)
# Esos tres años se marcan "dato"; el resto usa el multiplicador (constante antes de 2020,
# interpolado entre anclas) y se marca "estimación".
COSTO_PRIV_DATO = {2020: 850, 2025: 1340, 2026: 1500}
MULT_PRIV = {y: COSTO_PRIV_DATO[y] / COSTO[y] for y in COSTO_PRIV_DATO}
COSTO_PRIV = {y: COSTO_PRIV_DATO.get(y, round(COSTO[y] * interp(MULT_PRIV, y) / 10) * 10) for y in AÑOS}
CAL_COSTO_PRIV = {y: ("dato" if y in COSTO_PRIV_DATO else "estimación") for y in AÑOS}
HITOS = {1985:"Plan Austral",1989:"Hiperinflación",1991:"Convertibilidad",2002:"Salida de la convertibilidad",
 2011:"Cepo cambiario",2016:"Fin del cepo",2018:"Crisis cambiaria",2019:"Vuelve el cepo",
 2020:"Pandemia",2023:"Mínimo del ciclo (may-23)",2025:"Salida del cepo (abr-25)"}

# --- Multiplicadores por zona (vs. promedio ciudad), anclas en 1983/2001/2008/2016/2026
ZONAS = {
 "Promedio Córdoba Capital": {1983:1,2026:1},
 "Nueva Córdoba": {1983:1.10,2001:1.15,2008:1.25,2016:1.25,2026:1.22},
 "Centro": {1983:1.05,2001:1.00,2008:0.95,2016:0.92,2026:0.92},
 "Norte residencial (Cerro, Urca, V. Belgrano, Argüello)": {1983:1.20,2001:1.25,2008:1.30,2016:1.35,2026:1.33},
 "Este (General Paz, Juniors)": {1983:0.95,2001:0.95,2008:1.00,2016:1.10,2026:1.10},
 "Oeste (Alberdi, Alto Alberdi)": {1983:0.90,2001:0.88,2008:0.85,2016:0.82,2026:0.85},
 "Norte tradicional (Alta Córdoba, Cofico)": {1983:0.85,2001:0.82,2008:0.85,2016:0.88,2026:0.90},
 "Sur (Jardín, V. Revol, Manantiales)": {1983:0.95,2001:0.95,2008:1.00,2016:1.05,2026:1.10},
 "Periferia (Empalme, V. Libertador, Ruta 20)": {1983:0.60,2001:0.55,2008:0.55,2016:0.60,2026:0.62},
 "Gran Córdoba: Sierras Chicas (V. Allende, Mendiolaza)": {1983:0.55,2001:0.65,2008:0.75,2016:0.85,2026:0.90},
 "Gran Córdoba: La Calera / Malagueño": {1983:0.50,2001:0.60,2008:0.75,2016:0.88,2026:0.95},
}
TIPOS = {"Departamento": {1983:1,2026:1}, "Casa": {1983:0.75,2008:0.68,2026:0.62}, "Oficina": {1983:1.0,2026:0.95}}


def q(s):
    return "'" + str(s).replace("'", "''") + "'"

series = []   # una fila por zona y tipo, con los 44 precios en orden de año
for z, zm in ZONAS.items():
    for t, tm in TIPOS.items():
        base = z == "Promedio Córdoba Capital" and t == "Departamento"
        precios = [round(VENTA[y] * interp(zm, y) * interp(tm, y)) for y in AÑOS]
        calidades = [CAL_VENTA[y] if base else "estimación" for y in AÑOS]
        cal = "array[" + ",".join(q(c) for c in calidades) + "]" if base else "null"
        series.append(f"({q(z)},{q(t)},array[{','.join(map(str, precios))}],{cal})")
filas_k = [f"({y},{BRECHA.get(y, 1.0)},{'true' if y in CEPO else 'false'},{CPI[y]},{COSTO[y]},{q(CAL_COSTO[y])},{q(HITOS.get(y, ''))})"
           for y in AÑOS]

sql = f"""-- Sitio aparte: Mercado inmobiliario de Córdoba 1983–2026 (carpeta inmobiliario/).
-- Generado por inmobiliario/datos/gen_datos.py: no editar a mano, regenerar.
-- Lectura pública; nadie escribe desde la web (solo migraciones / service role).

create table if not exists public.inmo_precios (
  anio         smallint not null,
  zona         text     not null,
  tipo         text     not null check (tipo in ('Departamento','Casa','Oficina')),
  venta_usd_m2 integer  not null,             -- precio pedido, US$ billete / m2
  calidad      text     not null check (calidad in ('dato','ancla','estimación')),
  primary key (anio, zona, tipo)
);

create table if not exists public.inmo_macro (
  anio                 smallint primary key,
  brecha               numeric  not null,     -- blue / oficial, promedio anual aprox.
  cepo                 boolean  not null,
  cpi_us               numeric  not null,     -- CPI EE.UU.
  costo_usd_oficial_m2 integer  not null,     -- ICC-Cba vivienda tipo, US$ oficial / m2
  calidad_costo        text     not null check (calidad_costo in ('dato','estimación')),
  hito                 text     not null default ''
);

alter table public.inmo_precios enable row level security;
alter table public.inmo_macro   enable row level security;

drop policy if exists "Lectura publica" on public.inmo_precios;
create policy "Lectura publica" on public.inmo_precios for select using (true);
drop policy if exists "Lectura publica" on public.inmo_macro;
create policy "Lectura publica" on public.inmo_macro for select using (true);

truncate public.inmo_precios, public.inmo_macro;

insert into public.inmo_macro (anio, brecha, cepo, cpi_us, costo_usd_oficial_m2, calidad_costo, hito) values
{(","+chr(10)).join(filas_k)};

-- Precios: cada serie trae los años {AÑOS[0]}–{AÑOS[-1]} en orden; calidad null = todo estimación.
insert into public.inmo_precios (anio, zona, tipo, venta_usd_m2, calidad)
select {AÑOS[0]} + p.i - 1, s.zona, s.tipo, p.v, coalesce(s.cal[p.i], 'estimación')
from (values
{(","+chr(10)).join(series)}
) as s(zona, tipo, precios, cal)
cross join lateral unnest(s.precios) with ordinality as p(v, i);
"""
import pathlib
raiz = pathlib.Path(__file__).resolve().parents[2]
(raiz / "supabase" / "migrations" / "20261213_inmobiliario.sql").write_text(sql)
print(len(series), len(filas_k))

# Segunda migración: columnas del costo de obra privada (se agregan sin tocar lo anterior).
updates = "\n".join(f"update public.inmo_macro set costo_privado_usd_oficial_m2 = {COSTO_PRIV[y]}, calidad_costo_privado = {q(CAL_COSTO_PRIV[y])} where anio = {y};" for y in AÑOS)
sql2 = f"""-- Costo de construcción de obra privada (US$ oficiales / m2, costo directo).
-- Generado por inmobiliario/datos/gen_datos.py: no editar a mano, regenerar.
alter table public.inmo_macro add column if not exists costo_privado_usd_oficial_m2 integer;
alter table public.inmo_macro add column if not exists calidad_costo_privado text
  check (calidad_costo_privado in ('dato','estimación'));
{updates}
alter table public.inmo_macro alter column costo_privado_usd_oficial_m2 set not null;
alter table public.inmo_macro alter column calidad_costo_privado set not null;
"""
(raiz / "supabase" / "migrations" / "20261213b_inmo_costo_privado.sql").write_text(sql2)
