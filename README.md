# Lluvias

Registro personal de mm de lluvia, con el historial público y la carga de
registros protegida con login (Supabase Auth).

## 1. Proyecto en Supabase (ya creado)

El proyecto **Lluvias** ya está creado en tu organización de Supabase
(región São Paulo, plan free) y la tabla `rain_entries` ya tiene aplicado
el esquema de [`supabase/schema.sql`](supabase/schema.sql): lectura
pública, escritura solo para usuarios autenticados. `config.js` en este
repo ya tiene la URL y la anon key de ese proyecto. La anon key es segura
para publicar: solo sirve para leer/escribir a través de las políticas de
RLS del paso anterior, no da acceso administrativo.

Te falta un solo paso manual, porque requiere tu contraseña y no puede
hacerse desde acá:

1. Entrá al [dashboard de Supabase](https://supabase.com/dashboard),
   proyecto **Lluvias**.
2. Andá a **Authentication > Users** > **Add user** y creá tu propio
   usuario (tu email + una contraseña). Ese va a ser tu login para cargar
   registros.
3. Opcional pero recomendado: en **Authentication > Settings**, desactivá
   **"Allow new users to sign up"**. Esta app no tiene pantalla de
   registro a propósito: la idea es que exista un único usuario, vos.

## 2. Configurar el proyecto local

`config.js` ya está creado con la URL y la anon key del proyecto. Si
alguna vez necesitás recrearlo (por ejemplo en otra máquina), copiá
`config.example.js` a `config.js` y completá los valores desde
**Project Settings > API** en el dashboard de Supabase.

## 3. Correrlo localmente

Los módulos y `fetch` de Supabase necesitan que la página se sirva por
`http://`, no abierta directo como archivo. Cualquiera de estas opciones
sirve:

```bash
npx serve .
# o
python -m http.server 8000
```

Después abrí `http://localhost:3000` (o el puerto que te indique) en el
navegador.

## Cómo funciona

- **Historial, gráfico mensual y estadísticas**: visibles para cualquiera
  que abra la página, sin login.
- **Cargar, editar o eliminar un registro**: requiere iniciar sesión con el
  usuario que creaste en el paso 1. Sin sesión iniciada, la app solo
  muestra el formulario de login.
- Los datos se guardan en la tabla `rain_entries` de tu proyecto de
  Supabase y se actualizan en tiempo real si tenés la página abierta en más
  de un dispositivo.

## Publicada online

El sitio está publicado con GitHub Pages en
**https://franciscomaccio.github.io/Lluvias/**, servido directo desde la
rama `master`. Cualquier push a `master` (o el merge de un PR) actualiza
el sitio en un par de minutos.

## Sitio aparte: mercado inmobiliario de Córdoba

La carpeta [`inmobiliario/`](inmobiliario/README.md) es otra web, independiente
del clima, que usa el mismo repo y el mismo Supabase (tablas `inmo_precios` e
`inmo_macro`). Se publica como un segundo proyecto de Cloudflare Pages con
directorio de salida `inmobiliario`; los pasos están en su README.

## Sitio aparte: finanzas (privado)

La carpeta [`finanzas/`](finanzas/README.md) es otra web, de un solo usuario, con
dirección, ingreso y tablas (`fin_*`) propios. Los pasos están en su README.

## Estación meteorológica (Ecowitt)

`index.html` (página de inicio) muestra la estación en vivo en una tarjeta vertical 9:16
pensada para historias de Instagram (botón **Compartir**, o `?historia`
para verla a pantalla completa).

El pluviómetro (historial manual, gráficos, diques) está en `pluviometro.html`.
El historial de la estación (máximas, mínimas y gráficos por día, mes y año) está en `historial.html`; lee `station_readings` y el resumen diario `station_daily`.

- `supabase/functions/ecowitt-sync`: Edge Function que consulta la API de
  Ecowitt cada minuto. Pisa la única fila de `station_latest` (lo que se ve
  en vivo) y guarda en el historial `station_readings` solo cada 10 minutos,
  para que la base no crezca. Si llovió, carga la
  lluvia del día en `rain_entries` con `source = 'estacion'`, sin pisar
  nunca un registro cargado a mano.
- `supabase/migrations/20261206_estacion.sql`: tabla nueva, columna
  `source` (todo lo existente queda como `manual`) y la función
  `sync_station_rain`.
- `supabase/migrations/20261206_estacion_cron.sql`: corre la función cada
  5 minutos con `pg_cron`.
- `supabase/migrations/20261207_estacion_cada_minuto.sql`: tabla
  `station_latest` (una sola fila) y el cron pasa a cada minuto.

Secretos de la Edge Function (Dashboard > Edge Functions > Secrets):
`ECOWITT_APPLICATION_KEY`, `ECOWITT_API_KEY` y `ECOWITT_MAC`. Opcional:
`STATION_USER_ID`; si no está, la lluvia se carga al perfil predeterminado.
