package ar.garuafinito.reloj;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.EmptyComplicationData;
import androidx.wear.watchface.complications.data.LongTextComplicationData;

/** Esfera Pluviómetro 2: los dos renglones de abajo juntos (TITLE = detalle, TEXT = línea celeste). */
public class Pluvio2TextosComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Estado e = estado(preview);
        if (e == null) return null;
        String sub = e.chico == null ? "" : e.chico, linea = e.linea == null ? "" : e.linea;
        if (sub.isEmpty() && linea.isEmpty()) return new EmptyComplicationData();
        return new LongTextComplicationData.Builder(plano(linea.isEmpty() ? " " : linea), plano(sub + ". " + linea))
                .setTitle(plano(sub.isEmpty() ? " " : sub))
                .setTapAction(Complicacion.abrir(this)).build();
    }
}
