# Garua finito en el Galaxy Watch

Dos APK (se instalan los dos en el reloj):

- **garua-reloj.apk**: la app "Garua". Baja los datos de la estación cada 15 minutos,
  se los pasa a la esfera y arma la tarjeta que aparece al deslizar.
- **garua-esfera.apk**: la esfera "Garua finito" (Watch Face Format, Wear OS 4 o más nuevo).
  Pasos, meta de pasos y batería los pone el reloj.

Descarga: https://github.com/franciscomaccio/Lluvias/releases/tag/reloj
(los de prueba de otras ramas quedan en `reloj-prueba`).

## Instalar desde el celular (sin computadora)

1. **Activar el modo desarrollador en el reloj**: Ajustes → Información del reloj →
   Software → tocar 5 veces "Versión de software".
2. En Ajustes → **Opciones de desarrollador**: prender **Depuración ADB** y
   **Depuración inalámbrica** (o "Depurar por Wi‑Fi"). El reloj y el celular tienen que
   estar en la misma red Wi‑Fi.
3. En la misma pantalla de depuración inalámbrica tocar **Vincular nuevo dispositivo**:
   el reloj muestra un código de 6 números, una IP y un puerto.
4. En el celular bajar los dos APK y la app **Bugjaeger** (Play Store, gratis).
   En Bugjaeger: botón de conectar → "Pair device" (vincular) → poner IP, puerto y código.
   Después conectar con la IP y el puerto que muestra "Depuración inalámbrica".
5. En Bugjaeger ir a la pestaña de paquetes / instalar APK y elegir primero
   **garua-reloj.apk** y después **garua-esfera.apk**.
6. Apagar la depuración en el reloj cuando termines (gasta batería).

## Ponerlo en el reloj

- Abrir una vez la app **Garua** en el reloj para que baje los datos.
- **Esfera**: mantener apretada la esfera actual, deslizar hasta **Garua finito** y tocarla.
  Si las pastillas quedan vacías: Personalizar → tocar cada pastilla y elegir
  "Garua: temperatura", "Garua: lluvia de hoy" y "Garua: humedad y viento".
- **Tarjeta**: deslizar desde la esfera hasta el final, tocar **+** y sumar **Garua finito**.
- Tocar una pastilla o la tarjeta abre Garua finito en el celular.

La meta de pasos es la que tenga configurada el reloj (la de Samsung Health, si el reloj
se la pasa a las esferas); si no hay, el sistema usa 10.000 o su propio valor.
