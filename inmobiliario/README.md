# Mercado inmobiliario de Córdoba, 1983–2026

Sitio aparte de ClimApp (mismo repo, mismo proyecto de Supabase). Es la
versión web del tablero de Claude "Mercado inmobiliario Córdoba 1983–2026":
precio de venta del m² y costo de construcción por año, zona, tipo de
inmueble y tipo de dólar.

- `index.html`, `inmo.css`, `inmo.js`: la página (d3 desde jsdelivr, sin build).
- `config.js`: URL y anon key de Supabase (copia de la de ClimApp, para que la
  carpeta se pueda publicar sola).
- `datos/gen_datos.py`: genera `supabase/migrations/20261213_inmobiliario.sql`
  con las tablas `inmo_precios` (zona × tipo × año) e `inmo_macro` (brecha,
  cepo, CPI EE.UU., costo ICC-Cba). Para cambiar números: editar el script,
  correr `python3 inmobiliario/datos/gen_datos.py` y aplicar la migración.
  Las dos tablas son de lectura pública; desde la web nadie puede escribir.

Los filtros quedan en la dirección (`?zona=Centro&ref=oficial…`), así se puede
compartir una vista puntual.

## Dirección propia (Cloudflare Pages)

Mientras tanto ya se ve en `https://climatejas.pages.dev/inmobiliario/`.
Para que tenga su propia URL, se crea un segundo proyecto de Pages que
publica solo esta carpeta:

1. Cloudflare → Workers & Pages → Create → Pages → Connect to Git →
   repositorio `franciscomaccio/Lluvias`.
2. Nombre del proyecto: el que quieras para la dirección, por ejemplo
   `inmocordoba` → `https://inmocordoba.pages.dev`.
3. Production branch: `master`. Framework preset: None. Build command: vacío.
   **Build output directory: `inmobiliario`**.
4. (Opcional) Settings → Builds → Build watch paths → Include paths:
   `inmobiliario/*`, para que no se republique con cada cambio de ClimApp.
5. (Opcional) Custom domains, si querés un dominio tuyo.
