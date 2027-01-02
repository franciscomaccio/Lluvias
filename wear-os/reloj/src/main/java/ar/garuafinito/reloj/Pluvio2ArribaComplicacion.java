package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.EmptyComplicationData;
import androidx.wear.watchface.complications.data.RangedValueComplicationData;

import java.util.Calendar;
import java.util.TimeZone;

/**
 * Esfera Pluviómetro 2, barra de arriba: el sol (o la luna de noche) desde que sale hasta que se pone.
 * MIN = salida y MAX = puesta, en minutos desde la medianoche local (pueden caer en otro día).
 * Para la luna se suma 10000 a los dos: la esfera lo usa para saber cuál es. La esfera mueve el punto sola con la hora.
 */
public class Pluvio2ArribaComplicacion extends ComplicacionDirecta {
    static final float LUNA = 10000f;

    @Override protected ComplicationData datos(boolean preview) {
        long ahora = System.currentTimeMillis();
        long[] t = Astro.tramoArriba(ahora);
        if (t == null) return new EmptyComplicationData();
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/Argentina/Cordoba"));
        c.setTimeInMillis(ahora);
        c.set(Calendar.HOUR_OF_DAY, 0); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
        long t0 = c.getTimeInMillis();
        float extra = t[0] == 2 ? LUNA : 0f;
        float min = (t[1] - t0) / 60000f + extra, max = (t[2] - t0) / 60000f + extra;
        String desc = (t[0] == 2 ? "Luna: sale " : "Sol: sale ") + Estado.hora(t[1]) + ", se pone " + Estado.hora(t[2]);
        return new RangedValueComplicationData.Builder(min, min, max, plano(desc))
                .setText(plano(desc)).setTapAction(Complicacion.abrir(this)).build();
    }
}
