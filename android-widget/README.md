# Widget de Android de Clima Tejas

App mínima que solo trae un widget con los datos de la estación (temperatura,
sensación, máx/mín de hoy, humedad, viento y lluvia). Lee `station_readings` de
Supabase con la clave pública (la misma de `config.js`), cada 15 minutos o al
tocar el botón de actualizar. Al tocar el widget se abre la web (o la PWA si
está instalada).

El APK lo compila GitHub Actions (`.github/workflows/widget-android.yml`) y lo
publica en Releases:

- `master` → https://github.com/franciscomaccio/Lluvias/releases/download/widget/clima-tejas-widget.apk
- otras ramas → release de prueba `widget-prueba`

La clave de firma (`app/clima-tejas.jks`) está en el repo a propósito para que
cada APK nuevo se instale encima del anterior. No es para Play Store.
