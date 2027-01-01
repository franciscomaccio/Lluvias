package ar.garuafinito.reloj;

import android.graphics.Bitmap;
import android.graphics.drawable.Icon;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.PhotoImageComplicationData;

import java.io.ByteArrayOutputStream;

/** Esfera Cielo: el mapa del cielo de ahora, como imagen. Se rehace cada 10 minutos. */
public class CieloComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) {
        Bitmap b = CieloRender.bitmap(450, System.currentTimeMillis(), true);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        // WebP con pérdida: ~20 KB. Un PNG de este tamaño era demasiado grande para pasarlo a la esfera.
        b.compress(Bitmap.CompressFormat.WEBP_LOSSY, 85, out);
        byte[] png = out.toByteArray();
        b.recycle();
        android.util.Log.i("ChaparronCielo", "mapa " + png.length + " bytes");
        return new PhotoImageComplicationData.Builder(Icon.createWithData(png, 0, png.length), plano("Mapa del cielo"))
                .setTapAction(BrujulaActivity.abrir(this)).build();
    }
}
