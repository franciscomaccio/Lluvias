package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;

/** Esfera Pluviómetro: qué animación mostrar (ver {@link Estado}). */
public class PluvioEstadoComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Estado e = estado(preview);
        if (e == null) return null;
        return rango(e.valor, 200f, "Clima " + e.valor);
    }
}
