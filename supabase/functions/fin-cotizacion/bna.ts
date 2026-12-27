// Lee la tabla "Billetes" de la página del Banco Nación y devuelve los valores de compra y de venta.
// usd y eur son los de venta.
export type Cotizacion = {
  usd: number; eur: number; usdCompra: number; eurCompra: number; fecha: string; hora: string | null;
};

export function leerBna(html: string): Cotizacion {
  const desde = html.indexOf('id="billetes"');
  const hasta = html.indexOf('id="divisas"', desde);
  if (desde < 0 || hasta < 0) throw new Error("no está la tabla de billetes");
  const tabla = html.slice(desde, hasta);
  const valores = (nombre: string) => {
    const monto = "\\s*<td>\\s*([\\d.]+,\\d+)\\s*</td>";
    const m = tabla.match(new RegExp(`>\\s*${nombre}\\s*</td>${monto}${monto}`, "i"));
    const [compra, venta] = [1, 2].map((i) => m ? Number(m[i].replace(/\./g, "").replace(",", ".")) : NaN);
    if (!(compra > 0 && venta >= compra)) throw new Error(`no están los valores: ${nombre}`);
    return { compra, venta };
  };
  const usd = valores("D[oó]lar U\\.S\\.A\\.?"), eur = valores("Euro");
  const f = tabla.match(/class="fechaCot"[^>]*>\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!f) throw new Error("no está la fecha");
  const hora = tabla.match(/Hora Actualizaci[^:]*:\s*(\d{1,2}:\d{2})/);
  return {
    usd: usd.venta, eur: eur.venta, usdCompra: usd.compra, eurCompra: eur.compra,
    fecha: `${f[3]}-${f[2].padStart(2, "0")}-${f[1].padStart(2, "0")}`, hora: hora ? hora[1] : null,
  };
}
