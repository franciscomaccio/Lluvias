// Lee la tabla "Billetes" de la página del Banco Nación y devuelve los valores de venta.
export type Cotizacion = { usd: number; eur: number; fecha: string; hora: string | null };

export function leerBna(html: string): Cotizacion {
  const desde = html.indexOf('id="billetes"');
  const hasta = html.indexOf('id="divisas"', desde);
  if (desde < 0 || hasta < 0) throw new Error("no está la tabla de billetes");
  const tabla = html.slice(desde, hasta);
  const venta = (nombre: string) => {
    const m = tabla.match(new RegExp(`>\\s*${nombre}\\s*</td>\\s*<td>[^<]*</td>\\s*<td>\\s*([\\d.]+,\\d+)\\s*</td>`, "i"));
    const n = m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : NaN;
    if (!(n > 0)) throw new Error(`no está el valor de venta: ${nombre}`);
    return n;
  };
  const f = tabla.match(/class="fechaCot"[^>]*>\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!f) throw new Error("no está la fecha");
  const hora = tabla.match(/Hora Actualizaci[^:]*:\s*(\d{1,2}:\d{2})/);
  return {
    usd: venta("D[oó]lar U\\.S\\.A\\.?"), eur: venta("Euro"),
    fecha: `${f[3]}-${f[2].padStart(2, "0")}-${f[1].padStart(2, "0")}`, hora: hora ? hora[1] : null,
  };
}
