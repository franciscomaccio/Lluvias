package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;

/** Esfera Cielo: a qué hora sale o se pone el sol y cuánto se ve de la luna. */
public class CieloTextoComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        return largo(texto(System.currentTimeMillis()), "");
    }

    static String texto(long ahora) {
        long[] hoy = Astro.solDelDia(ahora, Extras.TZ);
        String sol;
        if (hoy[0] > 0 && ahora < hoy[0]) sol = "Sale el sol " + Estado.hora(hoy[0]);
        else if (hoy[1] > 0 && ahora < hoy[1]) sol = "Sol se pone " + Estado.hora(hoy[1]);
        else {
            long[] man = Astro.solDelDia(ahora + 86400000L, Extras.TZ);
            sol = "Sale el sol " + Estado.hora(man[0]);
        }
        double[] f = Astro.faseLuna(ahora);
        return sol + " · Luna " + Math.round(f[0] * 100) + "%";
    }
}
