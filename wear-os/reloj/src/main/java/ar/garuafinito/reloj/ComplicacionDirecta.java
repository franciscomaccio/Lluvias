package ar.garuafinito.reloj;

import android.os.RemoteException;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.ComplicationText;
import androidx.wear.watchface.complications.data.ComplicationType;
import androidx.wear.watchface.complications.data.EmptyComplicationData;
import androidx.wear.watchface.complications.data.LongTextComplicationData;
import androidx.wear.watchface.complications.data.PlainComplicationText;
import androidx.wear.watchface.complications.data.RangedValueComplicationData;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService;
import androidx.wear.watchface.complications.datasource.ComplicationRequest;

/** Base de las complicaciones de las esferas Pluviómetro y Cielo: arman sus datos a mano. */
public abstract class ComplicacionDirecta extends ComplicationDataSourceService {

    /** preview = true para la vista previa del selector (sin datos reales). */
    protected abstract ComplicationData datos(boolean preview);

    /** Por defecto el tipo pedido no cambia nada. */
    protected ComplicationData datos(ComplicationType tipo) { return datos(false); }

    @Override
    public void onComplicationActivated(int id, @NonNull ComplicationType type) {
        Actualizar.programar(this);
        Actualizar.ahora(this);
    }

    @Override
    public void onComplicationRequest(@NonNull ComplicationRequest request, @NonNull ComplicationRequestListener listener) {
        Actualizar.programar(this);
        if (Datos.guardado(this) == null) Actualizar.ahora(this);
        ComplicationData c;
        android.util.Log.i("ChaparronCielo", "pedido " + getClass().getSimpleName() + " " + request.getComplicationType());
        try { c = datos(request.getComplicationType()); } catch (Throwable e) { android.util.Log.e("ChaparronCielo", getClass().getSimpleName(), e); c = null; }
        try { listener.onComplicationData(c != null ? c : new EmptyComplicationData()); } catch (RemoteException ignored) { }
    }

    @Nullable
    @Override
    public ComplicationData getPreviewData(@NonNull ComplicationType type) {
        try { return datos(true); } catch (Exception e) { return null; }
    }

    static ComplicationText plano(String s) { return new PlainComplicationText.Builder(s == null ? "" : s).build(); }

    ComplicationData rango(float valor, float max, String desc) {
        return new RangedValueComplicationData.Builder(valor, 0f, max, plano(desc))
                .setText(plano(desc)).setTapAction(Complicacion.abrir(this)).build();
    }

    ComplicationData largo(String texto, String titulo) {
        if (texto == null || texto.isEmpty()) return new EmptyComplicationData();
        LongTextComplicationData.Builder b = new LongTextComplicationData.Builder(plano(texto), plano(texto + ". " + titulo))
                .setTapAction(Complicacion.abrir(this));
        if (titulo != null && !titulo.isEmpty()) b.setTitle(plano(titulo));
        return b.build();
    }

    Estado estado(boolean preview) {
        if (preview) return Estado.calcular(Formato.ejemplo(), new org.json.JSONObject(), System.currentTimeMillis());
        return Estado.calcular(this);
    }
}
