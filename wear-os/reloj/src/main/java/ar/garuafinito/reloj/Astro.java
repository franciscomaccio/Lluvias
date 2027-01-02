package ar.garuafinito.reloj;

import java.util.ArrayList;
import java.util.List;

/**
 * Posiciones del Sol, la Luna, los planetas y algunas estrellas vistas desde Tejas.
 * Elementos orbitales de Paul Schlyter ("How to compute planetary positions"): error de
 * pocos minutos de arco en los planetas y ~0,3° en la Luna, de sobra para un mapa en el reloj.
 */
final class Astro {
    static final double LAT = -31.46, LON = -64.36; // Malagueño / Tejas

    /** Un astro con su altura y acimut (grados; acimut desde el norte hacia el este). */
    static final class Cuerpo {
        final String nombre; final int tipo; final double mag; double alt, az;
        Cuerpo(String n, int t, double m) { nombre = n; tipo = t; mag = m; }
    }
    static final int SOL = 0, LUNA = 1, PLANETA = 2, ESTRELLA = 3;

    private Astro() {}

    private static double rad(double g) { return Math.toRadians(g); }
    private static double deg(double r) { return Math.toDegrees(r); }
    private static double rev(double g) { return ((g % 360) + 360) % 360; }

    /** Días desde 2000-01-00 0h UT (el "d" de Schlyter), con fracción. */
    static double dia(long ms) { return ms / 86400000.0 + 2440587.5 - 2451543.5; }

    private static double lst(long ms) {
        double jd = ms / 86400000.0 + 2440587.5;
        return rev(280.46061837 + 360.98564736629 * (jd - 2451545.0) + LON);
    }

    /** RA/Dec (grados) a altura/acimut para el momento dado. */
    static double[] altAz(double ra, double dec, long ms) {
        double ha = rad(lst(ms) - ra), la = rad(LAT), de = rad(dec);
        double sinAlt = Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha);
        double alt = Math.asin(sinAlt);
        double az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(de) * Math.cos(la));
        return new double[]{deg(alt), rev(deg(az) + 180)};
    }

    // ---------- Órbitas
    private static double kepler(double M, double e) {
        double E = M + e * Math.sin(M) * (1 + e * Math.cos(M));
        for (int i = 0; i < 8; i++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
        return E;
    }

    /** Coordenadas eclípticas rectangulares heliocéntricas (o geocéntricas para la Luna). */
    private static double[] orbita(double N, double i, double w, double a, double e, double M) {
        double E = kepler(rad(rev(M)), e);
        double xv = a * (Math.cos(E) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
        double v = Math.atan2(yv, xv), r = Math.hypot(xv, yv);
        double n = rad(N), ii = rad(i), vw = v + rad(w);
        return new double[]{
                r * (Math.cos(n) * Math.cos(vw) - Math.sin(n) * Math.sin(vw) * Math.cos(ii)),
                r * (Math.sin(n) * Math.cos(vw) + Math.cos(n) * Math.sin(vw) * Math.cos(ii)),
                r * Math.sin(vw) * Math.sin(ii)};
    }

    private static double ecl(double d) { return 23.4393 - 3.563E-7 * d; }

    /** Eclípticas rectangulares a RA/Dec (grados) y distancia. */
    private static double[] aEcuatorial(double x, double y, double z, double d) {
        double e = rad(ecl(d));
        double xe = x, ye = y * Math.cos(e) - z * Math.sin(e), ze = y * Math.sin(e) + z * Math.cos(e);
        return new double[]{rev(deg(Math.atan2(ye, xe))), deg(Math.atan2(ze, Math.hypot(xe, ye))),
                Math.sqrt(xe * xe + ye * ye + ze * ze)};
    }

    private static double[] sol(double d) {
        return orbita(0, 0, 282.9404 + 4.70935E-5 * d, 1.0, 0.016709 - 1.151E-9 * d, 356.0470 + 0.9856002585 * d);
    }

    /** RA, Dec del Sol. */
    static double[] solRaDec(double d) { double[] s = sol(d); return aEcuatorial(s[0], s[1], s[2], d); }

    /** RA, Dec, distancia (radios terrestres) y longitud eclíptica de la Luna. */
    static double[] lunaRaDec(double d) {
        double N = 125.1228 - 0.0529538083 * d, w = 318.0634 + 0.1643573223 * d, M = 115.3654 + 13.0649929509 * d;
        double[] p = orbita(N, 5.1454, w, 60.2666, 0.054900, M);
        double lon = deg(Math.atan2(p[1], p[0])), lat = deg(Math.atan2(p[2], Math.hypot(p[0], p[1])));
        double r = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
        double Ms = 356.0470 + 0.9856002585 * d, ws = 282.9404 + 4.70935E-5 * d;
        double Ls = Ms + ws, Lm = M + w + N, D = Lm - Ls, F = Lm - N, Mm = M;
        lon += -1.274 * sinD(Mm - 2 * D) + 0.658 * sinD(2 * D) - 0.186 * sinD(Ms) - 0.059 * sinD(2 * Mm - 2 * D)
                - 0.057 * sinD(Mm - 2 * D + Ms) + 0.053 * sinD(Mm + 2 * D) + 0.046 * sinD(2 * D - Ms)
                + 0.041 * sinD(Mm - Ms) - 0.035 * sinD(D) - 0.031 * sinD(Mm + Ms);
        lat += -0.173 * sinD(F - 2 * D) - 0.055 * sinD(Mm - F - 2 * D) - 0.046 * sinD(Mm + F - 2 * D)
                + 0.033 * sinD(F + 2 * D) + 0.017 * sinD(2 * Mm + F);
        r += -0.58 * cosD(Mm - 2 * D) - 0.46 * cosD(2 * D);
        double x = r * cosD(lon) * cosD(lat), y = r * sinD(lon) * cosD(lat), z = r * sinD(lat);
        double[] eq = aEcuatorial(x, y, z, d);
        return new double[]{eq[0], eq[1], r, rev(lon)};
    }

    private static double sinD(double g) { return Math.sin(rad(g)); }
    private static double cosD(double g) { return Math.cos(rad(g)); }

    /** Fracción iluminada (0-1) y si está creciendo. */
    static double[] faseLuna(long ms) {
        double d = dia(ms);
        double[] s = sol(d);
        double lonSol = rev(deg(Math.atan2(s[1], s[0])));
        double lonLuna = lunaRaDec(d)[3];
        double elong = rev(lonLuna - lonSol);
        return new double[]{(1 - Math.cos(rad(elong))) / 2, elong < 180 ? 1 : 0, elong};
    }

    private static final String[] PLANETAS = {"Mercurio", "Venus", "Marte", "Júpiter", "Saturno"};
    private static final double[] MAG = {0.0, -4.2, 0.5, -2.3, 0.6};

    private static double[] planeta(int k, double d) {
        switch (k) {
            case 0: return orbita(48.3313 + 3.24587E-5 * d, 7.0047 + 5.00E-8 * d, 29.1241 + 1.01444E-5 * d, 0.387098, 0.205635 + 5.59E-10 * d, 168.6562 + 4.0923344368 * d);
            case 1: return orbita(76.6799 + 2.46590E-5 * d, 3.3946 + 2.75E-8 * d, 54.8910 + 1.38374E-5 * d, 0.723330, 0.006773 - 1.302E-9 * d, 48.0052 + 1.6021302244 * d);
            case 2: return orbita(49.5574 + 2.11081E-5 * d, 1.8497 - 1.78E-8 * d, 286.5016 + 2.92961E-5 * d, 1.523688, 0.093405 + 2.516E-9 * d, 18.6021 + 0.5240207766 * d);
            case 3: return orbita(100.4542 + 2.76854E-5 * d, 1.3030 - 1.557E-7 * d, 273.8777 + 1.64505E-5 * d, 5.20256, 0.048498 + 4.469E-9 * d, 19.8950 + 0.0830853001 * d);
            default: return orbita(113.6634 + 2.38980E-5 * d, 2.4886 - 1.081E-7 * d, 339.3939 + 2.97661E-5 * d, 9.55475, 0.055546 - 9.499E-9 * d, 316.9670 + 0.0334442282 * d);
        }
    }

    /** Estrellas que vale la pena ubicar: nombre, AR (horas), Dec (grados), magnitud. */
    static final Object[][] ESTRELLAS = {
            {"Sirio", 6.7525, -16.716, -1.46}, {"Canopus", 6.3992, -52.696, -0.74},
            {"Alfa Centauri", 14.6600, -60.834, -0.27}, {"Beta Centauri", 14.0637, -60.373, 0.61},
            {"Acrux", 12.4433, -63.099, 0.77}, {"Mimosa", 12.7953, -59.689, 1.25},
            {"Gacrux", 12.5194, -57.113, 1.63}, {"Delta Crucis", 12.2524, -58.749, 2.79},
            {"Alnitak", 5.6793, -1.943, 1.77}, {"Alnilam", 5.6036, -1.202, 1.69}, {"Mintaka", 5.5334, -0.299, 2.23},
            {"Betelgeuse", 5.9195, 7.407, 0.5}, {"Rigel", 5.2423, -8.202, 0.13}, {"Antares", 16.4901, -26.432, 1.06},
            {"Achernar", 1.6286, -57.237, 0.46}, {"Arturo", 14.2610, 19.182, -0.05}, {"Vega", 18.6156, 38.784, 0.03},
            {"Aldebarán", 4.5987, 16.509, 0.85}, {"Fomalhaut", 22.9608, -29.622, 1.16}, {"Proción", 7.6550, 5.225, 0.34},
    };

    /** Todos los astros con su posición en el cielo de Tejas en el momento dado. */
    static List<Cuerpo> cielo(long ms) {
        double d = dia(ms);
        List<Cuerpo> out = new ArrayList<>();
        double[] s = sol(d);
        double[] eqSol = aEcuatorial(s[0], s[1], s[2], d);
        Cuerpo sol = new Cuerpo("Sol", SOL, -26.7);
        double[] aa = altAz(eqSol[0], eqSol[1], ms); sol.alt = aa[0]; sol.az = aa[1]; out.add(sol);
        double[] l = lunaRaDec(d);
        Cuerpo luna = new Cuerpo("Luna", LUNA, -12);
        aa = altAz(l[0], l[1], ms);
        luna.alt = aa[0] - deg(Math.asin(1 / l[2])) * Math.cos(rad(aa[0])); // paralaje
        luna.az = aa[1]; out.add(luna);
        for (int k = 0; k < PLANETAS.length; k++) {
            double[] p = planeta(k, d);
            double[] eq = aEcuatorial(p[0] + s[0], p[1] + s[1], p[2] + s[2], d);
            Cuerpo c = new Cuerpo(PLANETAS[k], PLANETA, MAG[k]);
            aa = altAz(eq[0], eq[1], ms); c.alt = aa[0]; c.az = aa[1]; out.add(c);
        }
        for (Object[] e : ESTRELLAS) {
            Cuerpo c = new Cuerpo((String) e[0], ESTRELLA, (Double) e[3]);
            aa = altAz((Double) e[1] * 15, (Double) e[2], ms); c.alt = aa[0]; c.az = aa[1]; out.add(c);
        }
        return out;
    }

    static double altLuna(long ms) {
        double[] l = lunaRaDec(dia(ms));
        double a = altAz(l[0], l[1], ms)[0];
        return a - deg(Math.asin(1 / l[2])) * Math.cos(rad(a));
    }

    /**
     * El tramo en el cielo del astro que está arriba ahora: {tipo, salida, puesta} (tipo 1 = sol, 2 = luna),
     * o null si no hay sol ni luna. Busca de a 5 minutos hasta 26 horas para atrás y para adelante.
     */
    static long[] tramoArriba(long ahora) {
        int tipo;
        if (altSol(ahora) + 0.833 >= 0) tipo = 1;
        else if (altLuna(ahora) + 0.583 >= 0) tipo = 2;
        else return null;
        long paso = 5 * 60000L, lim = 26 * 3600000L, salida = ahora - lim, puesta = ahora + lim;
        for (long t = ahora - paso; t > ahora - lim; t -= paso) if (alto(tipo, t) < 0) { salida = t + paso / 2; break; }
        for (long t = ahora + paso; t < ahora + lim; t += paso) if (alto(tipo, t) < 0) { puesta = t - paso / 2; break; }
        return new long[]{tipo, salida, puesta};
    }

    private static double alto(int tipo, long t) { return tipo == 1 ? altSol(t) + 0.833 : altLuna(t) + 0.583; }

    static double altSol(long ms) {
        double[] e = solRaDec(dia(ms));
        return altAz(e[0], e[1], ms)[0];
    }

    /** Salida y puesta del sol del día local que contiene ms: {salida, puesta} en ms (0 si no hay). */
    static long[] solDelDia(long ms, java.util.TimeZone tz) {
        java.util.Calendar c = java.util.Calendar.getInstance(tz);
        c.setTimeInMillis(ms);
        c.set(java.util.Calendar.HOUR_OF_DAY, 0); c.set(java.util.Calendar.MINUTE, 0);
        c.set(java.util.Calendar.SECOND, 0); c.set(java.util.Calendar.MILLISECOND, 0);
        long t0 = c.getTimeInMillis(), paso = 5 * 60000L;
        long salida = 0, puesta = 0;
        double prev = altSol(t0) + 0.833;
        for (long t = t0 + paso; t <= t0 + 86400000L; t += paso) {
            double a = altSol(t) + 0.833;
            if (prev < 0 && a >= 0 && salida == 0) salida = t - (long) (paso * a / (a - prev));
            if (prev >= 0 && a < 0 && puesta == 0) puesta = t - (long) (paso * a / (a - prev));
            prev = a;
        }
        return new long[]{salida, puesta};
    }
}
