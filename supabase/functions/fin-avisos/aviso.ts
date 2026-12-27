// Qué avisar cada día. Sin red ni base. El texto se ve con el celular bloqueado: no lleva montos.
type Item = { id: number; nombre: string; tipo: string; de_a_poco: boolean; vence_dia: number | null };
type Tarjeta = { id: number; nombre: string; vence_dia: number | null };
export type Datos = {
  items: Item[];
  montos: { item_id: number; mes: string; monto: number; hecho: boolean }[];
  tarjetas: Tarjeta[];
  consumos: { id: number; tarjeta_id: number }[];
  consumoMontos: { consumo_id: number; mes: string; monto: number }[];
  pagos: { tarjeta_id: number; mes: string }[];
};

export const manana = (f: string) => new Date(Date.parse(f + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);
export const mesDe = (f: string) => f.slice(0, 7) + "-01";
const esFinDeMes = (f: string) => mesDe(manana(f)) !== mesDe(f);
const lista = (xs: string[]) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1]);

// Lo que vence en esa fecha y sigue sin pagar. El día 31 es el último en los meses más cortos.
function vencen(d: Datos, fecha: string): string[] {
  const mes = mesDe(fecha), dia = Number(fecha.slice(8));
  const toca = (x: { vence_dia: number | null }) =>
    x.vence_dia != null && (x.vence_dia === dia || (x.vence_dia > dia && esFinDeMes(fecha)));
  const tarjetas = d.tarjetas.filter((t) => {
    if (!toca(t) || d.pagos.some((p) => p.tarjeta_id === t.id && p.mes === mes)) return false;
    const suyos = new Set(d.consumos.filter((c) => c.tarjeta_id === t.id).map((c) => c.id));
    return d.consumoMontos.filter((m) => m.mes === mes && suyos.has(m.consumo_id)).reduce((a, m) => a + Number(m.monto), 0) > 0;
  });
  const items = d.items.filter((i) => toca(i) && i.tipo === "gasto" && !i.de_a_poco &&
    d.montos.some((m) => m.item_id === i.id && m.mes === mes && Number(m.monto) > 0 && !m.hecho));
  return [...tarjetas, ...items].map((x) => x.nombre);
}

export function armarAviso(hoy: string, d: Datos): { title: string; body: string } | null {
  const deHoy = vencen(d, hoy), deManana = vencen(d, manana(hoy)), renglones: string[] = [];
  if (deHoy.length) renglones.push(`Hoy: ${lista(deHoy)}.`);
  if (deManana.length) renglones.push(`Mañana: ${lista(deManana)}.`);
  const hayVencimientos = renglones.length > 0;
  if (esFinDeMes(hoy)) renglones.push("Hoy cierra el mes: actualizá tus saldos.");
  if (!renglones.length) return null;
  return { title: hayVencimientos ? "Vencimientos" : "Cierre del mes", body: renglones.join("\n") };
}
