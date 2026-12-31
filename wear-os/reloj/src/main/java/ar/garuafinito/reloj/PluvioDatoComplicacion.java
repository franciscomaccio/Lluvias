package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.RangedValueComplicationData;

/**
 * Esfera Pluviómetro: el dato grande del centro (TEXT) y el chico de al lado (TITLE).
 * El valor dice si hay dato al lado (1) o no (0), para que la esfera centre el grande.
 */
public class PluvioDatoComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Estado e = estado(preview);
        if (e == null) return null;
        boolean lado = !e.lado.isEmpty();
        return new RangedValueComplicationData.Builder(lado ? 1f : 0f, 0f, 1f, plano(e.grande + " " + e.lado))
                .setText(plano(e.grande)).setTitle(plano(lado ? e.lado : " "))
                .setTapAction(Complicacion.abrir(this)).build();
    }
}
