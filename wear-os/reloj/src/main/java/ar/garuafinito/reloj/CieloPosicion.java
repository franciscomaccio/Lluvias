package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.RangedValueComplicationData;

/**
 * Esfera Cielo: dónde dibujar un astro que se mueve (Sol, Luna, planetas).
 * RANGED_VALUE con MIN = x, MAX = 2000 + y, VALUE = x + altura + 90 y TEXT = nombre
 * (mapa de 450 px, centro 225, horizonte a 170 px). Bajo el horizonte, x queda fuera de la pantalla.
 */
public abstract class CieloPosicion extends ComplicacionDirecta {
    protected abstract String astro();

    @Override protected ComplicationData datos(boolean preview) {
        long ahora = System.currentTimeMillis();
        for (Astro.Cuerpo c : Astro.cielo(ahora)) {
            if (!c.nombre.equals(astro())) continue;
            float x, y;
            if (c.alt < 0) { x = -600; y = -600; }
            else {
                float[] q = CieloRender.xy(c, 225, 225, 170, 0);
                x = q[0]; y = q[1];
            }
            float alt = (float) Math.max(-90, Math.min(90, c.alt));
            return new RangedValueComplicationData.Builder(x + alt + 90, x, 2000 + y, plano(c.nombre))
                    .setText(plano(c.nombre)).setTapAction(BrujulaActivity.abrir(this)).build();
        }
        return null;
    }
}
