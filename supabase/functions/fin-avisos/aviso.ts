// Qué avisar cada día. Sin red ni base. El texto se ve con el celular bloqueado: no lleva montos.
import { calendario, masDias, masMeses, mesDe } from "./habiles.ts";

type Item = { id: number; nombre: string; tipo: string; de_a_poco: boolean; vence_dia: number | null };
type Tarjeta = { id: number; nombre: string; vence_dia: number | null };
export type Datos = {
  items: Item[];
  montos: { item_id: number; mes: string; monto: number; hecho: boolean }[];
  tarjetas: Tarjeta[];
  consumos: { id: number; tarjeta_id: number }[];
  consumoMontos: { consumo_id: number; mes: string; monto: number }[];
  pagos: { tarjeta_id: number; mes: string }[];
  feriados: { fecha: string }[]; // los puentes; los demás se calculan
};

const lista = (xs: string[]) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1]);

// Un vencimiento puede correrse al mes siguiente, o avisarse en el anterior.
export const mesesDe = (hoy: string) => [-1, 0, 1].map((n) => masMeses(mesDe(hoy), n));
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

// Lo que está sin pagar en ese mes y vence en una fecha que cumple la condición.
function vencen(d: Datos, mes: string, cumple: (fecha: string) => boolean): string[] {
  const { vencimiento } = calendario(d.feriados.map((f) => f.fecha));
  const toca = (x: { vence_dia: number | null }) => x.vence_dia != null && cumple(vencimiento(x.vence_dia, mes));
  const tarjetas = d.tarjetas.filter((t) => {
    if (!toca(t) || d.pagos.some((p) => p.tarjeta_id === t.id && p.mes === mes)) return false;
    const suyos = new Set(d.consumos.filter((c) => c.tarjeta_id === t.id).map((c) => c.id));
    return d.consumoMontos.filter((m) => m.mes === mes && suyos.has(m.consumo_id)).reduce((a, m) => a + Number(m.monto), 0) > 0;
  });
  const items = d.items.filter((i) => toca(i) && i.tipo === "gasto" && !i.de_a_poco &&
    d.montos.some((m) => m.item_id === i.id && m.mes === mes && Number(m.monto) > 0 && !m.hecho));
  return [...tarjetas, ...items].map((x) => x.nombre);
}

// Avisa el día hábil anterior al vencimiento y el mismo día.
export function armarAviso(hoy: string, d: Datos): { title: string; body: string } | null {
  const { anterior, vencimiento } = calendario(d.feriados.map((f) => f.fecha)), renglones: string[] = [];
  const buscar = (cumple: (f: string) => boolean) => mesesDe(hoy).flatMap((mes) => vencen(d, mes, cumple));
  const deHoy = buscar((f) => f === hoy), proximos = buscar((f) => f > hoy && anterior(f) === hoy);
  if (deHoy.length) renglones.push(`Hoy: ${lista(deHoy)}.`);
  if (proximos.length) {
    const manana = masDias(hoy, 1), fecha = vencimiento(Number(manana.slice(8)), mesDe(manana)); // el próximo día hábil
    const cuando = fecha === manana ? "Mañana" : `El ${DIAS[new Date(fecha + "T00:00:00Z").getUTCDay()]} ${Number(fecha.slice(8))}`;
    renglones.push(`${cuando}: ${lista(proximos)}.`);
  }
  const hayVencimientos = renglones.length > 0;
  if (mesDe(masDias(hoy, 1)) !== mesDe(hoy)) renglones.push("Hoy cierra el mes: actualizá tus saldos.");
  if (!renglones.length) return null;
  return { title: hayVencimientos ? "Vencimientos" : "Cierre del mes", body: renglones.join("\n") };
}
