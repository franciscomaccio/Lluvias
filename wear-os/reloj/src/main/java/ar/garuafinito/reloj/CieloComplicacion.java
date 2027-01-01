package ar.garuafinito.reloj;

import android.graphics.Bitmap;
import android.graphics.drawable.Icon;

import androidx.wear.watchface.complications.data.ComplicationData;
import androidx.wear.watchface.complications.data.PhotoImageComplicationData;
import androidx.wear.watchface.complications.data.SmallImage;
import androidx.wear.watchface.complications.data.SmallImageComplicationData;
import androidx.wear.watchface.complications.data.SmallImageType;
import androidx.wear.watchface.complications.data.ComplicationType;

import java.io.ByteArrayOutputStream;

/** Esfera Cielo: el mapa del cielo de ahora, como imagen. Se rehace cada 10 minutos. */
public class CieloComplicacion extends ComplicacionDirecta {
    @Override protected ComplicationData datos(boolean preview) { return datos(ComplicationType.PHOTO_IMAGE); }

    /** Si la esfera no acepta PHOTO_IMAGE, el mismo mapa va como SMALL_IMAGE tipo foto. */
    @Override protected ComplicationData datos(ComplicationType tipo) {
        Bitmap b = CieloRender.bitmap(450, System.currentTimeMillis(), true);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        // WebP con pérdida: ~20 KB. Un PNG de este tamaño era demasiado grande para pasarlo a la esfera.
        b.compress(Bitmap.CompressFormat.WEBP_LOSSY, 85, out);
        byte[] png = out.toByteArray();
        b.recycle();
        android.util.Log.i("ChaparronCielo", "mapa " + png.length + " bytes");
        Icon icon = Icon.createWithData(png, 0, png.length);
        android.util.Log.i("ChaparronCielo", "tipo pedido " + tipo);
        if (tipo == ComplicationType.SMALL_IMAGE)
            return new SmallImageComplicationData.Builder(new SmallImage.Builder(icon, SmallImageType.PHOTO).build(), plano("Mapa del cielo"))
                    .setTapAction(BrujulaActivity.abrir(this)).build();
        return new PhotoImageComplicationData.Builder(icon, plano("Mapa del cielo"))
                .setTapAction(BrujulaActivity.abrir(this)).build();
    }
}
