// Días hábiles de Argentina. Es la misma cuenta que usa la página (finanzas/calc.js): si cambia
// una, cambia la otra. Los puentes no salen de una regla: vienen de fin_feriados.
const DIA = 86_400_000;
const utc = (f: string) => Date.parse(f + "T00:00:00Z");
const texto = (t: number) => new Date(t).toISOString().slice(0, 10);
export const masDias = (f: string, n: number) => texto(utc(f) + n * DIA);
export const mesDe = (f: string) => f.slice(0, 7) + "-01";
export function masMeses(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  return texto(Date.UTC(a, m - 1 + n, 1));
}

export function feriados(anio: number): Set<string> {
  const a = anio % 19, b = Math.floor(anio / 100), c = anio % 100;
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const m = Math.floor((a + 11 * d + 22 * e) / 451), n = d + e - 7 * m + 114;
  const pascua = Date.UTC(anio, Math.floor(n / 31) - 1, (n % 31) + 1);
  const dias = new Set(["01-01", "03-24", "04-02", "05-01", "05-25", "06-20", "07-09", "12-08", "12-25"].map((x) => `${anio}-${x}`));
  [-48, -47, -2].forEach((x) => dias.add(texto(pascua + x * DIA))); // carnaval y Viernes Santo
  // Trasladables: martes y miércoles pasan al lunes anterior; jueves y viernes, al siguiente.
  const corre: Record<number, number> = { 2: -1, 3: -2, 4: 4, 5: 3 };
  ["06-17", "08-17", "10-12", "11-20"].forEach((x) => {
    const t = utc(`${anio}-${x}`);
    dias.add(texto(t + (corre[new Date(t).getUTCDay()] || 0) * DIA));
  });
  return dias;
}

export function calendario(puentes: string[]) {
  const extra = new Set(puentes);
  const esHabil = (f: string) => {
    const s = new Date(utc(f)).getUTCDay();
    return s > 0 && s < 6 && !extra.has(f) && !feriados(Number(f.slice(0, 4))).has(f);
  };
  const habil = (f: string, paso: 1 | -1) => {
    while (!esHabil(f)) f = masDias(f, paso);
    return f;
  };
  return {
    // El día del mes, o el hábil siguiente. El 31 es el último en los meses más cortos.
    vencimiento(dia: number, mes: string) {
      const fin = masDias(masMeses(mes, 1), -1), f = mes.slice(0, 8) + String(dia).padStart(2, "0");
      return habil(f < fin ? f : fin, 1);
    },
    anterior: (f: string) => habil(masDias(f, -1), -1),
  };
}
