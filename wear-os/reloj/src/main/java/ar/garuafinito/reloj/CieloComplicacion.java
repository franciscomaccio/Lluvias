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
        b.compress(Bitmap.CompressFormat.PNG, 100, out);
        byte[] png = out.toByteArray();
        b.recycle();
        return new PhotoImageComplicationData.Builder(Icon.createWithData(png, 0, png.length), plano("Mapa del cielo"))
                .setTapAction(BrujulaActivity.abrir(this)).build();
    }
}
