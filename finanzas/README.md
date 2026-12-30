# 4h0rr05: finanzas

Sitio privado de un solo usuario: pesos, dólares, gastos previstos, tarjetas y
rendimiento de las cuentas. Comparte el repositorio y el proyecto de Supabase con
Chaparrón, pero tiene su propia dirección, su propio ingreso y sus propias tablas
(`fin_*`). **El repo es público: acá no van montos, emails ni contraseñas.**

- `calc.js`: las cuentas, sin pantalla ni red. `fin.js`: pantalla, ingreso y guardado.
- `vendor/supabase.js`: `@supabase/supabase-js` 2.121.0 (`dist/umd/supabase.js`),
  copiado para no cargar código de otros sitios. Para actualizarlo, reemplazar el archivo.
- `madre.js`: las cuentas y las imágenes de "Finanzas de mi vieja", ver abajo.
- `excel.js`: arma el archivo de "Bajar Excel". `sw.js`: recibe los avisos; no guarda copias.
- `_headers`: cabeceras de seguridad que aplica Cloudflare Pages.
- `../supabase/migrations/20261227*_finanzas*.sql`: tablas y permisos.
- `vendor/inter/`: letra Inter 4 (`@fontsource-variable/inter` 5.2.8), con su licencia.
- `anterior/`: el diseño de diciembre de 2026, ver abajo.

## Dos diseños

En Ajustes, cada dispositivo elige el diseño Nuevo o el Anterior (`tema.js`). Los dos usan la
misma base, sesión y huellas, así que lo que se carga en uno se ve en el otro.

- `anterior/` es una copia congelada de `fin.js`, `fin.css`, `calc.js` y `excel.js`, a propósito:
  un error en el diseño nuevo no lo afecta. Comparte `config.js`, `tema.js`, `sesion.js`, `sw.js` y `vendor/`.
- Lo nuevo se agrega solo al diseño nuevo. Si cambia una tabla `fin_*` o una cuenta de `calc.js`
  que se guarda en la base, hay que llevar ese cambio también a `anterior/`.
- `https://4h0rr05.pages.dev/anterior/` abre siempre el anterior, aunque el nuevo falle.
- Para retirarlo: borrar `anterior/`, la parte de `Diseno` en `tema.js` y el campo en Ajustes.

## Quién puede entrar

Las tablas `fin_*` solo responden al usuario anotado en `fin_dueno`. Es la
misma cuenta que el dueño usa en Chaparrón; las demás cuentas no ven nada. La sesión sigue abierta al cerrar
la app y se pide de nuevo después de una hora sin uso (`sesion.js`). En un dispositivo donde ya se usó, la huella
se pide sola al abrir (`huella.js`). La página no funciona dentro de `/finanzas/` en la dirección
de Chaparrón, solo en la suya.

## Puesta en marcha (una sola vez)

1. **Dirección.** Cloudflare → Workers & Pages → Create → Pages → Connect to Git →
   `franciscomaccio/Lluvias`. Project name `4h0rr05` → `https://4h0rr05.pages.dev`. Production branch `master`, sin framework ni build
   command, **Build output directory: `finanzas`**.
2. **Usuario.** Es el mismo de Chaparrón, con la misma contraseña.
3. **Habilitarlo.** En el SQL editor: `select public.fin_vincular('<email>');`.
4. **Huella.** Supabase → Authentication → Passkeys → Enable. Relying Party ID:
   `4h0rr05.pages.dev`. Origins: `https://4h0rr05.pages.dev`. Si después cambia la dirección, hay que activar las huellas de nuevo.
5. Entrar una vez con contraseña en cada dispositivo y aceptar "Activar la huella".
6. Para tenerla como app en el celular: "Instalar la app" en la pantalla de ingreso, o
   menú de Chrome → Agregar a la pantalla principal → Instalar.

## Cómo se calcula

- **Saldo**: el mes actual parte del total en pesos de la primera pantalla y resta lo
  que falta pagar; cada mes siguiente suma ingresos y resta gastos. Lo marcado como
  pagado o cobrado no cuenta en el mes actual.
- **Total de ingresos**: todo lo del mes, también lo ya cobrado. En dólares, al valor de venta
  del BNA.
- **IPC**: proyecta 24 meses con el porcentaje mensual configurado y se alarga sola al
  empezar cada mes (`fin_config.proyectado_hasta`), salvo lo que se cortó antes. Un mes corregido a
  mano no se pisa, salvo que se pida. Al cambiar el IPC se recalcula lo proyectado.
- **Planilla de gastos**: lo que se escribe o se pega queda fijo. Si de esa celda salía una
  proyección por IPC, se recalcula; si se vacía, la proyección también. En pantallas
  táctiles, tocar una celda abre la ventana del monto. Con clic derecho se proyecta por IPC
  desde la celda, o desde varias filas a la vez, sin pisar los meses cargados a mano.
- **Gastos de a poco** (tilde en cada ítem): en el mes en curso se ve y se suma lo que queda.
  Bajar el número es haber gastado, y no cambia el monto del mes ni su proyección; escribir
  más que ese monto sí lo cambia.
- **Gastos del mes** (en Resumen, desde enero de 2027): lo marcado como pagado, lo ya gastado
  de los gastos de a poco y los resúmenes de tarjeta pagados. El detalle se guarda en
  `fin_gastos`; el de un mes cerrado no cambia con la planilla y se corrige desde Resumen.
  En la planilla, vaciar un gasto del mes en curso lo marca como pagado.
- **Gastos por día trabajado** (`fin_por_dia`, hoy Gastos casa): días hábiles que tocan × horas ×
  valor de la hora, más aguinaldo en junio y diciembre (50 % de lo del mes). La hora de cada mes
  suma el IPC de dos meses antes: enero usa el de noviembre; si no salió, se estima con el IPC de
  las proyecciones. IPC y feriados puente se leen de argentinadatos.com al entrar. El resultado se
  escribe en `fin_montos` desde el mes en curso, así que un cambio hecho ahí a mano (también desde
  el diseño anterior) se pisa. Lo pagado de cada día queda fijo en `fin_por_dia_pagos`.
- **Monto real de un ingreso**: al marcar el sueldo o el alquiler como cobrado se puede escribir cuánto
  entró. Queda fijo solo en ese mes; al desmarcarlo vuelve a lo previsto. En el extra se cambia el monto,
  y lo ya proyectado sigue igual.
- **Ingresos cobrados antes**: los del mes que viene se pueden marcar como cobrados. Siguen contando en
  la diferencia de su mes y, como ya están en los pesos de hoy, se apartan del saldo del mes en curso
  ("Ya cobrado de enero") para no contarlos dos veces. En el mes en curso, la diferencia cuenta todo lo
  del mes, también lo ya cobrado o pagado.
- **Inversiones y dólares del mes** (Resumen): cada carga es un movimiento que se suma. En "Mes a mes" se
  toca lo invertido, comprado o usado para ver los movimientos, sumar otro o corregirlos.
- **Color de cada mes en la planilla de Gastos**: rojo si los gastos superan los ingresos y amarillo
  si sobra menos del 10 % de los ingresos. Cuenta todo el mes, también lo pagado; sin ingresos
  cargados no se marca.
- **Sueldo** (Ajustes): los aumentos reales se cargan por mes de cobro y los que faltan se estiman
  con el IPC acumulado desde el anterior. Los aportes respetan el tope de ANSES. Ganancias se calcula
  sobre lo acumulado del año, con las tablas de ARCA de julio a diciembre de 2026 (`GANANCIAS` y
  `TOPES_APORTES` en `calc.js`) actualizadas por IPC en enero y julio. Suma el plus
  por vacaciones según la antigüedad, el aguinaldo, y el bono y la compensación de gastos sin
  descuentos. Es una estimación: lo que diga el recibo se carga en cada mes y manda. Si cambia la ley o la escala, hay que cargar los valores nuevos ahí.
  En Gastos, cada sueldo entra en el mes siguiente, porque se cobra el último día hábil. El aguinaldo de
  diciembre entra en diciembre, salvo que se indique que llega con el sueldo.
- **Alquileres** (Ajustes): cada contrato va en tramos; un ajuste acumula el IPC de tantos meses
  como dura el tramo, hasta dos meses antes (septiembre usa mayo, junio y julio). El monto real de
  la inmobiliaria, si se carga, reemplaza al calculado. El neto se escribe en el ingreso elegido
  de Gastos, menos en lo ya cobrado.
- **Ingresos en dólares**: `fin_montos.monto_usd` guarda los dólares y `monto` los pesos, con la
  cotización más cara del BNA (venta), a diferencia de los saldos, que usan la de compra. Se
  actualiza al entrar hasta que se marca como cobrado o termina el mes.
- **Tarjetas**: suma de consumos más el costo de firma de cada tarjeta (1,5 % por defecto).
- **Consumos sin monto**: no se muestran en los meses que no tienen monto, salvo
  "...en 1 pago", que está siempre y al final. Siguen guardados
  y se vuelven a traer desde "Agregar consumo".
- **Rendimiento esperado**: por cada cuenta que rinde, saldo × TNA / 365 × lo que falta del
  mes. Desde el último día hábil del mes cuenta hasta fin del siguiente, porque ese día se cobra el
  sueldo; ese agregado no entra en los pesos del cierre (`pesosCierre`). Descuenta
  lo que dejan de rendir los gastos y tarjetas sin pagar desde su vencimiento (`pagosPendientes`); los
  que no tienen día se reparten en el mes, y salen de la cuenta con más saldo. No suma ingresos por cobrar. Cuenta días corridos desde lo último acreditado. En un día no
  hábil, una cuenta con `adelanta` (FIMA) ya tiene sumado hasta el próximo hábil; las demás siguen
  en el último hábil. El 31 de diciembre se toma como no hábil, porque los bancos y fondos suelen no operar. La TNA sale del valor de cuotaparte de
  Fima Premium A, Mercado Fondo A y Delta Pesos X (Cámara de Fondos, por argentinadatos.com),
  o se escribe a mano; si no responde queda la última. `fin_fima` y `fin_fima_movs` ya no se usan.
- **Cotizaciones**: billetes del Banco Nación. De dólares o euros a pesos se usa compra; de
  pesos a dólares, venta. Se consultan al entrar y al volver a la
  app después de 5 minutos, igual que las tasas, el IPC y los feriados, con la
  función `../supabase/functions/fin-cotizacion`; si falla, quedan las últimas guardadas.
- **Pesos al cierre** (Resumen): los pesos de hoy, sin lo ya cobrado para un mes que viene, que se cuenta
  en ese mes. Es lo que se guarda en `fin_cierres`, también desde el diseño anterior.
- **Resumen**: el mes en curso toma los saldos del día y los guarda en `fin_cierres` cada vez
  que se entra o se cambia algo; al empezar otro mes, lo último guardado queda como cierre.
  Resultado de las inversiones = cambio de lo invertido − pesos invertidos / cotización.
  Pesos en dólares = pesos del cierre / dólar de venta de ese mes. El ahorro total, la proyección
  y la meta no los cuentan, porque parte se va en los gastos. El dólar del mes en curso es el del día.
  La proyección repite el cambio promedio del total en los últimos 12 meses cerrados.
  Aparte, `proyeccionGastos` suma al ahorro con los pesos lo que queda cada mes en Gastos, a un
  dólar que sube como el IPC de las proyecciones. Después de lo cargado repite el último año, en dólares. No se suma a la otra: contaría dos veces los pesos.
- **Modo claro u oscuro**: sigue al dispositivo, salvo que se elija otro en Ajustes. Se guarda en
  cada dispositivo (`tema.js`).
- **Calendario de pagos** (`calendarioPagos` en `calc.js`): los vencimientos ya corridos al día hábil y
  los días de los gastos por día. Lo que tiene monto pero no día va en una lista aparte.
- **Avisos**: `../supabase/functions/fin-avisos`, todos los días a las 9 por pg_cron. Avisa el
  día hábil anterior y el mismo día lo que vence (`vence_dia` de cada tarjeta o gasto; si no es hábil,
  el siguiente) si tiene monto ese mes y no está
  pagado, y el último día del mes recuerda actualizar los saldos. Nunca lleva montos, porque se ve con el celular bloqueado.
- **Bajar Excel**: una hoja por tabla con todas las columnas, para poder volver a cargarlas. Las
  columnas "ver:" son solo para leer. El plan gratuito de Supabase no hace copias automáticas.
- **Meta de ahorro**: lo que falta dividido por el ritmo de la proyección, contando desde el mes que viene.
- **Total teórico**: dólares más los pesos de las cuentas marcadas para eso.

## Finanzas de mi vieja

Se abre desde el final de Ajustes y usa solo la tabla `fin_madre`: no suma en los totales, los avisos,
el resumen ni el Excel. Se lee recién al abrirla. No guarda histórico.

- Cada ingreso o gasto tiene el monto de este mes y el de un mes normal. "Empezar mes nuevo" copia
  el normal y desmarca todo; no pasa solo al cambiar el mes. `mes` dice qué mes se está llevando.
- Marcar algo como cobrado o pagado no cambia el saldo de ninguna cuenta: los saldos se escriben a mano.
- Le queda a fin de mes = cuentas + lo que falta ingresar − lo que falta pagar.
- Un ingreso sin la tilde "Se cobra" queda en la lista y no suma en ningún lado.
- Las imágenes para compartir se dibujan en el dispositivo con un canvas; no se suben a ningún lado.
