// Sistema canadiense de índices meteorológicos de peligro de incendio (FWI),
// según Van Wagner (1987), con los ajustes de duración del día para el
// hemisferio sur que usa el paquete cffdrs. Es el mismo índice que publican
// el SMN y la Provincia, pero calculado acá con datos de Open-Meteo.

export type Day = { month: number; temp: number; rh: number; wind: number; rain: number };
export type Codes = { ffmc: number; dmc: number; dc: number };
export type Result = Codes & { isi: number; bui: number; fwi: number };

// Valores de arranque estándar.
export const START: Codes = { ffmc: 85, dmc: 6, dc: 15 };

// Duración efectiva del día (DMC) y ajuste estacional (DC) para latitudes al sur de -30°.
const DMC_DAY_S30 = [11.5, 10.5, 9.2, 7.9, 6.8, 6.2, 6.5, 7.4, 8.7, 10, 11.2, 11.8];
const DMC_DAY_S10 = [10.1, 9.6, 9.1, 8.5, 8.1, 7.8, 7.9, 8.3, 8.9, 9.4, 9.9, 10.2];
const DC_DAY_S = [6.4, 5, 2.4, 0.4, -1.6, -1.6, -1.6, -1.6, -1.6, 0.9, 3.8, 5.8];

export function ffmcStep(t: number, h: number, w: number, r: number, prev: number): number {
  let mo = 147.2 * (101 - prev) / (59.5 + prev);
  if (r > 0.5) {
    const rf = r - 0.5;
    let mr = mo + 42.5 * rf * Math.exp(-100 / (251 - mo)) * (1 - Math.exp(-6.93 / rf));
    if (mo > 150) mr += 0.0015 * (mo - 150) ** 2 * Math.sqrt(rf);
    mo = Math.min(mr, 250);
  }
  const ed = 0.942 * h ** 0.679 + 11 * Math.exp((h - 100) / 10) + 0.18 * (21.1 - t) * (1 - Math.exp(-0.115 * h));
  let m: number;
  if (mo > ed) {
    const ko = 0.424 * (1 - (h / 100) ** 1.7) + 0.0694 * Math.sqrt(w) * (1 - (h / 100) ** 8);
    const kd = ko * 0.581 * Math.exp(0.0365 * t);
    m = ed + (mo - ed) * 10 ** -kd;
  } else {
    const ew = 0.618 * h ** 0.753 + 10 * Math.exp((h - 100) / 10) + 0.18 * (21.1 - t) * (1 - Math.exp(-0.115 * h));
    if (mo < ew) {
      const k1 = 0.424 * (1 - ((100 - h) / 100) ** 1.7) + 0.0694 * Math.sqrt(w) * (1 - ((100 - h) / 100) ** 8);
      const kw = k1 * 0.581 * Math.exp(0.0365 * t);
      m = ew - (ew - mo) * 10 ** -kw;
    } else m = mo;
  }
  return Math.max(0, Math.min(101, 59.5 * (250 - m) / (147.2 + m)));
}

export function dmcStep(t: number, h: number, r: number, prev: number, month: number, lat: number): number {
  const el = (lat <= -30 ? DMC_DAY_S30 : DMC_DAY_S10)[month - 1];
  const tt = Math.max(t, -1.1);
  const rk = 1.894 * (tt + 1.1) * (100 - h) * el * 1e-6;
  let pr = prev;
  if (r > 1.5) {
    const ra = r;
    const rw = 0.92 * ra - 1.27;
    const wmi = 20 + 280 / Math.exp(0.023 * prev);
    const b = prev <= 33 ? 100 / (0.5 + 0.3 * prev) : prev <= 65 ? 14 - 1.3 * Math.log(prev) : 6.2 * Math.log(prev) - 17.2;
    const wmr = wmi + 1000 * rw / (48.77 + b * rw);
    pr = Math.max(0, 43.43 * (5.6348 - Math.log(wmr - 20)));
  }
  return Math.max(0, pr + 100 * rk);
}

export function dcStep(t: number, r: number, prev: number, month: number): number {
  const tt = Math.max(t, -2.8);
  const pe = Math.max(0, (0.36 * (tt + 2.8) + DC_DAY_S[month - 1]) / 2);
  let dr = prev;
  if (r > 2.8) {
    const rw = 0.83 * r - 1.27;
    const smi = 800 * Math.exp(-prev / 400);
    dr = Math.max(0, 400 * Math.log(800 / (smi + 3.937 * rw)));
  }
  return dr + pe;
}

export function isiOf(w: number, ffmc: number): number {
  const m = 147.2 * (101 - ffmc) / (59.5 + ffmc);
  const ff = 19.115 * Math.exp(-0.1386 * m) * (1 + m ** 5.31 / 4.93e7);
  return ff * Math.exp(0.05039 * w);
}

export function buiOf(dmc: number, dc: number): number {
  if (dmc <= 0 && dc <= 0) return 0;
  const u = dmc <= 0.4 * dc ? 0.8 * dmc * dc / (dmc + 0.4 * dc)
    : dmc - (1 - 0.8 * dc / (dmc + 0.4 * dc)) * (0.92 + (0.0114 * dmc) ** 1.7);
  return Math.max(0, u);
}

export function fwiOf(isi: number, bui: number): number {
  const fd = bui <= 80 ? 0.626 * bui ** 0.809 + 2 : 1000 / (25 + 108.64 * Math.exp(-0.023 * bui));
  const b = 0.1 * isi * fd;
  return b > 1 ? Math.exp(2.72 * (0.434 * Math.log(b)) ** 0.647) : b;
}

// Recorre una serie diaria y devuelve los índices de cada día.
export function run(days: Day[], lat: number, start: Codes = START): Result[] {
  let c = { ...start };
  const out: Result[] = [];
  for (const d of days) {
    const h = Math.max(0, Math.min(100, d.rh));
    const w = Math.max(0, d.wind), r = Math.max(0, d.rain);
    c = {
      ffmc: ffmcStep(d.temp, h, w, r, c.ffmc),
      dmc: dmcStep(d.temp, h, r, c.dmc, d.month, lat),
      dc: dcStep(d.temp, r, c.dc, d.month),
    };
    const isi = isiOf(w, c.ffmc);
    const bui = buiOf(c.dmc, c.dc);
    out.push({ ...c, isi, bui, fwi: fwiOf(isi, bui) });
  }
  return out;
}
