package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;

/** Esfera Pluviómetro: el dato grande del centro y su renglón chico. */
public class PluvioDatoComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Estado e = estado(preview);
        if (e == null) return null;
        return largo(e.grande, e.chico);
    }
}
