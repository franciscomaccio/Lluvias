# Widget de iPhone (Scriptable)

Widget de Garua finito para la pantalla de inicio del iPhone, hecho con la app gratis **Scriptable**. Muestra la estación en vivo (temperatura, sensación, máx/mín de hoy, humedad, viento y lluvia de hoy). Al tocarlo abre https://garuafinito.pages.dev.

![Vista previa](vista-previa.png)

Tamaños: **chico** (temperatura, humedad y lluvia) y **mediano** (todo, igual que el widget de Android).

## Cómo instalarlo

1. Instalá **Scriptable** desde la App Store (es gratis, de Simon B. Støvring).
2. En el iPhone, abrí en Safari https://garuafinito.pages.dev/ios-widget/garua-widget.js
   Mantené apretado el texto, tocá **Seleccionar todo** y después **Copiar**.
3. Abrí Scriptable, tocá el **+** de arriba a la derecha y pegá el texto.
   Arriba, tocá el título "Untitled Script" y ponele **Garua**. Tocá **Done**.
4. Tocá el script una vez: tiene que aparecer la vista previa del widget (la primera vez puede pedir permiso para conectarse a internet).
5. Andá a la pantalla de inicio, mantené apretado un lugar vacío hasta que los íconos tiemblen y tocá **Editar** → **Agregar widget** (o el **+** de arriba).
6. Buscá **Scriptable**, elegí el tamaño chico o mediano y tocá **Agregar widget**.
7. Con los íconos temblando, tocá el widget nuevo, en **Script** elegí **Garua** y en **When Interacting** elegí **Open URL** (así abre Garua finito). Listo.

## Notas

- iOS decide cuándo refrescar el widget: suele ser cada 10 a 15 minutos, a veces más. Si no hay internet muestra lo último que bajó.
- Lee la tabla `station_latest` de Supabase con la clave pública (la misma que la web y el widget de Android); el máx/mín sale de `station_readings` desde la medianoche de Córdoba.
