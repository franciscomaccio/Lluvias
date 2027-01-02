package ar.garuafinito.reloj;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.RemoteException;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.ComplicationText;
import androidx.wear.watchface.complications.data.ComplicationType;
import androidx.wear.watchface.complications.data.LongTextComplicationData;
import androidx.wear.watchface.complications.data.MonochromaticImage;
import androidx.wear.watchface.complications.data.NoDataComplicationData;
import androidx.wear.watchface.complications.data.PlainComplicationText;
import androidx.wear.watchface.complications.data.ShortTextComplicationData;
import androidx.wear.watchface.complications.datasource.ComplicationDataSourceService;
import androidx.wear.watchface.complications.datasource.ComplicationRequest;

import org.json.JSONObject;

/**
 * Base de los datos que la esfera muestra en sus pastillas.
 * Lee lo último que bajó {@link Actualizar}; nunca usa la red acá.
 */
public abstract class Complicacion extends ComplicationDataSourceService {

    /** Texto grande, título chico, ícono (0 = ninguno) y descripción para lectores de pantalla. */
    protected abstract String texto(JSONObject d);
    protected abstract String titulo(JSONObject d);
    protected abstract int icono(JSONObject d);
    protected abstract String descripcion(JSONObject d);

    @Override
    public void onComplicationActivated(int id, @NonNull ComplicationType type) {
        Actualizar.programar(this);
        Actualizar.ahora(this);
    }

    @Override
    public void onComplicationRequest(@NonNull ComplicationRequest request,
                                      @NonNull ComplicationRequestListener listener) {
        Actualizar.programar(this);
        JSONObject d = Datos.guardado(this);
        if (d == null) Actualizar.ahora(this);
        try {
            listener.onComplicationData(armar(request.getComplicationType(), d, abrir(this)));
        } catch (RemoteException ignored) { }
    }

    @Nullable
    @Override
    public ComplicationData getPreviewData(@NonNull ComplicationType type) {
        return armar(type, Formato.ejemplo(), null);
    }

    private ComplicationData armar(ComplicationType type, JSONObject d, PendingIntent tap) {
        if (d == null) return new NoDataComplicationData();
        ComplicationText desc = plano(descripcion(d));
        if (type == ComplicationType.SHORT_TEXT) {
            ShortTextComplicationData.Builder b =
                    new ShortTextComplicationData.Builder(plano(texto(d)), desc).setTitle(plano(titulo(d)));
            if (icono(d) != 0) {
                b.setMonochromaticImage(new MonochromaticImage.Builder(
                        Icon.createWithResource(this, icono(d))).build());
            }
            if (tap != null) b.setTapAction(tap);
            return b.build();
        }
        if (type == ComplicationType.LONG_TEXT) {
            LongTextComplicationData.Builder b =
                    new LongTextComplicationData.Builder(plano(descripcion(d)), desc);
            if (tap != null) b.setTapAction(tap);
            return b.build();
        }
        return new NoDataComplicationData();
    }

    private static ComplicationText plano(String s) {
        return new PlainComplicationText.Builder(s).build();
    }

    /** Al tocar una pastilla se abre Chaparrón en el celular. */
    static PendingIntent abrir(Context ctx) {
        Intent i = new Intent(ctx, AbrirActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
