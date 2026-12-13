-- Sitio aparte: Mercado inmobiliario de Córdoba 1983–2026 (carpeta inmobiliario/).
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
(1983,1.35,true,99.6,300,'estimación',''),
(1984,1.4,true,103.9,330,'estimación',''),
(1985,1.2,true,107.6,260,'estimación','Plan Austral'),
(1986,1.15,true,109.6,290,'estimación',''),
(1987,1.25,true,113.6,280,'estimación',''),
(1988,1.35,true,118.3,300,'estimación',''),
(1989,1.5,true,124.0,220,'estimación','Hiperinflación'),
(1990,1.05,false,130.7,330,'estimación',''),
(1991,1.0,false,136.2,420,'estimación','Convertibilidad'),
(1992,1.0,false,140.3,480,'estimación',''),
(1993,1.0,false,144.5,500,'estimación',''),
(1994,1.0,false,148.2,510,'estimación',''),
(1995,1.0,false,152.4,500,'estimación',''),
(1996,1.0,false,156.9,490,'estimación',''),
(1997,1.0,false,160.5,490,'estimación',''),
(1998,1.0,false,163.0,490,'estimación',''),
(1999,1.0,false,166.6,470,'estimación',''),
(2000,1.0,false,172.2,460,'estimación',''),
(2001,1.0,false,177.1,450,'estimación',''),
(2002,1.0,false,179.9,210,'estimación','Salida de la convertibilidad'),
(2003,1.0,false,184.0,240,'estimación',''),
(2004,1.0,false,188.9,270,'estimación',''),
(2005,1.0,false,195.3,300,'estimación',''),
(2006,1.0,false,201.6,340,'estimación',''),
(2007,1.0,false,207.3,390,'estimación',''),
(2008,1.0,false,215.3,450,'estimación',''),
(2009,1.0,false,214.5,460,'estimación',''),
(2010,1.0,false,218.1,500,'estimación',''),
(2011,1.06,false,224.9,580,'estimación','Cepo cambiario'),
(2012,1.35,true,229.6,650,'estimación',''),
(2013,1.65,true,233.0,690,'estimación',''),
(2014,1.55,true,236.7,610,'estimación',''),
(2015,1.5,true,237.0,720,'estimación',''),
(2016,1.03,false,240.0,600,'estimación','Fin del cepo'),
(2017,1.02,false,245.1,700,'estimación',''),
(2018,1.03,false,251.1,560,'estimación','Crisis cambiaria'),
(2019,1.1,true,255.7,470,'estimación','Vuelve el cepo'),
(2020,1.7,true,258.8,470,'estimación','Pandemia'),
(2021,1.85,true,271.0,500,'dato',''),
(2022,1.95,true,292.7,620,'dato',''),
(2023,1.95,true,304.7,570,'estimación','Mínimo del ciclo (may-23)'),
(2024,1.3,true,313.7,550,'dato',''),
(2025,1.05,false,322.0,600,'dato','Salida del cepo (abr-25)'),
(2026,1.02,false,331.0,640,'estimación','');

-- Precios: cada serie trae los años 1983–2026 en orden; calidad null = todo estimación.
insert into public.inmo_precios (anio, zona, tipo, venta_usd_m2, calidad)
select 1983 + p.i - 1, s.zona, s.tipo, p.v, coalesce(s.cal[p.i], 'estimación')
from (values
('Promedio Córdoba Capital','Departamento',array[480,450,420,440,420,400,330,360,420,500,560,600,600,610,640,680,670,650,620,380,410,520,640,780,940,1100,1080,1080,1120,1150,1180,1150,1170,1230,1400,1510,1530,1380,1270,1180,1130,1260,1395,1500],array['estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','estimación','ancla','estimación','estimación','estimación','estimación','ancla','estimación','estimación','estimación','estimación','estimación','estimación','estimación','ancla','dato','dato','dato','dato','dato','dato','dato','dato','dato','dato']),
('Promedio Córdoba Capital','Casa',array[360,336,313,326,310,294,242,263,306,362,404,432,430,435,455,481,472,457,434,265,285,359,441,535,642,748,731,727,750,767,783,759,768,804,910,976,984,883,809,747,712,790,870,930],null),
('Promedio Córdoba Capital','Oficina',array[480,449,419,438,418,398,328,357,416,495,553,592,592,601,630,668,658,637,607,372,400,507,624,759,914,1068,1047,1046,1084,1111,1139,1109,1126,1183,1345,1449,1466,1321,1214,1126,1077,1200,1327,1425],null),
('Nueva Córdoba','Departamento',array[528,496,464,488,467,446,368,403,471,562,632,678,680,693,729,776,767,746,713,442,483,620,773,953,1162,1375,1350,1350,1400,1438,1475,1438,1462,1538,1746,1878,1899,1708,1568,1454,1389,1545,1706,1830],null),
('Nueva Córdoba','Casa',array[396,371,346,362,345,328,270,294,343,408,456,488,487,495,518,550,541,524,499,308,335,429,532,653,793,935,914,909,938,958,978,949,960,1004,1135,1215,1222,1093,999,921,875,968,1063,1135],null),
('Nueva Córdoba','Oficina',array[528,496,463,486,464,443,366,400,467,557,624,670,671,683,717,763,753,731,698,433,472,605,753,927,1129,1335,1309,1308,1354,1389,1424,1386,1408,1479,1677,1802,1819,1635,1499,1388,1324,1471,1623,1738],null),
('Centro','Departamento',array[504,471,439,458,436,414,341,371,432,512,572,612,610,618,647,686,674,652,620,377,404,509,622,752,900,1045,1022,1018,1051,1075,1099,1067,1081,1132,1288,1389,1408,1270,1168,1086,1040,1159,1283,1380],null),
('Centro','Casa',array[378,352,327,340,322,305,250,271,314,371,413,440,437,441,460,485,475,458,434,263,280,352,428,516,614,711,692,685,704,717,729,704,710,739,837,898,906,813,744,688,655,726,800,856],null),
('Centro','Oficina',array[504,471,438,457,434,412,339,368,428,507,566,604,601,609,637,674,661,639,607,369,395,496,606,732,875,1015,991,986,1017,1039,1061,1028,1041,1088,1237,1333,1349,1215,1117,1036,991,1104,1221,1311],null),
('Norte residencial (Cerro, Urca, V. Belgrano, Argüello)','Departamento',array[576,541,506,532,509,486,401,439,513,612,688,738,740,754,793,844,834,811,775,478,518,661,818,1003,1215,1430,1411,1418,1477,1524,1571,1538,1572,1660,1887,2032,2056,1852,1702,1579,1510,1681,1858,1995],null),
('Norte residencial (Cerro, Urca, V. Belgrano, Argüello)','Casa',array[432,404,377,394,376,357,294,321,374,444,496,531,530,538,564,598,588,569,542,333,360,457,563,688,830,972,955,954,990,1016,1042,1015,1032,1085,1227,1314,1323,1185,1083,1000,951,1053,1158,1237],null),
('Norte residencial (Cerro, Urca, V. Belgrano, Argüello)','Oficina',array[576,541,505,530,506,483,399,435,509,606,680,729,730,743,780,830,818,795,759,467,506,645,797,976,1181,1388,1368,1373,1429,1472,1516,1483,1514,1597,1813,1950,1970,1772,1627,1507,1439,1601,1767,1895],null),
('Este (General Paz, Juniors)','Departamento',array[456,428,399,418,399,380,314,342,399,475,532,570,570,580,608,646,636,618,589,364,395,505,626,769,933,1100,1094,1107,1162,1208,1254,1236,1272,1353,1540,1661,1683,1518,1397,1298,1243,1386,1535,1650],null),
('Este (General Paz, Juniors)','Casa',array[342,319,297,310,295,280,230,250,290,344,384,410,408,414,432,457,449,434,412,253,274,349,431,527,637,748,740,745,779,805,832,816,836,884,1001,1074,1083,972,889,822,783,869,957,1023],null),
('Este (General Paz, Juniors)','Oficina',array[456,427,398,417,397,378,311,339,395,470,526,563,562,571,598,635,625,605,577,356,386,493,610,748,907,1068,1060,1072,1124,1167,1210,1192,1225,1301,1479,1593,1613,1453,1335,1239,1185,1320,1460,1568],null),
('Oeste (Alberdi, Alto Alberdi)','Departamento',array[432,405,377,395,376,358,295,321,374,445,498,533,532,540,566,601,591,573,546,333,357,451,552,670,803,935,914,910,939,960,981,952,964,1009,1152,1247,1268,1148,1060,989,950,1063,1182,1275],null),
('Oeste (Alberdi, Alto Alberdi)','Casa',array[324,302,281,293,278,263,216,235,272,323,359,383,381,385,402,425,417,402,382,232,248,312,380,459,548,636,618,613,629,640,651,628,633,659,749,807,816,735,675,626,599,666,737,790],null),
('Oeste (Alberdi, Alto Alberdi)','Oficina',array[432,404,376,393,374,356,293,319,371,440,492,526,525,532,557,590,580,561,534,325,349,440,538,652,781,908,886,881,909,928,947,917,928,970,1107,1196,1215,1099,1014,944,906,1013,1124,1211],null),
('Norte tradicional (Alta Córdoba, Cofico)','Departamento',array[408,382,356,372,354,337,277,302,351,418,467,499,498,505,529,561,552,534,508,313,340,433,536,656,795,935,922,926,965,995,1025,1003,1025,1082,1235,1335,1356,1225,1130,1053,1010,1129,1253,1350],null),
('Norte tradicional (Alta Córdoba, Cofico)','Casa',array[306,285,265,276,262,248,203,220,256,303,337,359,357,361,376,397,389,375,356,218,236,299,369,450,543,636,624,624,646,663,680,662,673,707,803,863,872,784,720,667,636,707,781,837],null),
('Norte tradicional (Alta Córdoba, Cofico)','Oficina',array[408,381,355,371,353,335,275,299,348,413,461,493,491,498,520,551,541,524,498,306,332,423,522,639,773,908,894,897,933,961,989,967,987,1041,1186,1281,1299,1173,1080,1005,963,1075,1192,1282],null),
('Sur (Jardín, V. Revol, Manantiales)','Departamento',array[456,428,399,418,399,380,314,342,399,475,532,570,570,580,608,646,636,618,589,364,395,505,626,769,933,1100,1087,1094,1141,1179,1217,1193,1221,1292,1477,1601,1629,1477,1365,1274,1226,1373,1528,1650],null),
('Sur (Jardín, V. Revol, Manantiales)','Casa',array[342,319,297,310,295,280,230,250,290,344,384,410,408,414,432,457,449,434,412,253,274,349,431,527,637,748,735,736,764,786,807,787,802,844,960,1035,1048,945,869,807,772,861,952,1023],null),
('Sur (Jardín, V. Revol, Manantiales)','Oficina',array[456,427,398,417,397,378,311,339,395,470,526,563,562,571,598,635,625,605,577,356,386,493,610,748,907,1068,1054,1059,1104,1139,1174,1150,1176,1242,1419,1535,1561,1413,1305,1217,1169,1308,1453,1568],null),
('Periferia (Empalme, V. Libertador, Ruta 20)','Departamento',array[288,269,250,260,247,234,192,209,243,288,320,342,340,344,359,380,372,359,341,209,226,286,352,429,517,605,601,608,637,661,686,676,695,738,843,912,927,839,775,722,694,776,862,930],null),
('Periferia (Empalme, V. Libertador, Ruta 20)','Casa',array[216,201,186,193,183,173,141,153,177,208,231,246,244,245,255,269,262,252,239,146,156,198,242,294,353,411,407,409,427,441,455,446,456,482,548,590,596,537,493,457,437,486,537,577],null),
('Periferia (Empalme, V. Libertador, Ruta 20)','Oficina',array[288,268,249,259,246,233,191,207,240,284,317,337,335,339,353,373,365,352,334,204,220,279,343,418,503,587,583,588,616,639,662,651,669,710,809,875,888,803,740,689,662,739,820,884],null),
('Gran Córdoba: Sierras Chicas (V. Allende, Mendiolaza)','Departamento',array[264,250,236,249,240,231,192,212,250,300,339,367,370,380,402,431,428,419,403,252,278,360,453,563,692,825,824,837,882,920,959,949,980,1046,1197,1299,1323,1201,1111,1038,1000,1121,1249,1350],null),
('Gran Córdoba: Sierras Chicas (V. Allende, Mendiolaza)','Casa',array[198,187,175,185,178,170,141,155,182,217,245,264,265,271,286,305,302,294,282,176,193,249,312,386,472,561,557,564,591,613,636,626,643,683,778,840,851,768,707,658,630,703,778,837],null),
('Gran Córdoba: Sierras Chicas (V. Allende, Mendiolaza)','Oficina',array[264,250,235,248,239,230,191,210,247,297,335,362,365,374,395,423,420,411,395,247,272,351,441,548,672,801,799,811,853,889,925,915,943,1005,1150,1246,1268,1149,1062,991,954,1068,1188,1282],null),
('Gran Córdoba: La Calera / Malagueño','Departamento',array[240,228,215,227,219,211,176,194,229,275,311,337,340,349,370,397,395,386,372,236,264,345,439,552,685,825,828,845,895,937,981,975,1011,1082,1242,1350,1379,1253,1162,1088,1050,1179,1315,1425],null),
('Gran Córdoba: La Calera / Malagueño','Casa',array[180,170,160,169,162,155,129,142,166,199,225,242,244,249,263,281,278,271,260,165,183,239,302,378,468,561,560,569,599,625,651,643,664,707,807,873,887,802,740,689,661,739,820,884],null),
('Gran Córdoba: La Calera / Malagueño','Oficina',array[240,227,214,227,218,210,175,192,227,272,307,332,335,344,364,390,387,379,364,231,257,337,428,537,666,801,803,819,865,906,947,939,973,1041,1193,1295,1321,1199,1111,1039,1001,1123,1251,1354],null)
) as s(zona, tipo, precios, cal)
cross join lateral unnest(s.precios) with ordinality as p(v, i);
