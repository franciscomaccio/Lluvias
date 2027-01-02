package ar.garuafinito.reloj;

import androidx.annotation.NonNull;
import androidx.wear.protolayout.ActionBuilders;
import androidx.wear.protolayout.ColorBuilders;
import androidx.wear.protolayout.DimensionBuilders;
import androidx.wear.protolayout.LayoutElementBuilders;
import androidx.wear.protolayout.ModifiersBuilders;
import androidx.wear.protolayout.ResourceBuilders;
import androidx.wear.protolayout.TimelineBuilders;
import androidx.wear.tiles.EventBuilders;
import androidx.wear.tiles.RequestBuilders;
import androidx.wear.tiles.TileBuilders;
import androidx.wear.tiles.TileService;

import androidx.concurrent.futures.CallbackToFutureAdapter;

import com.google.common.util.concurrent.ListenableFuture;

import org.json.JSONObject;

/** Tarjeta que aparece al deslizar desde la esfera. Al tocarla abre Chaparrón en el celular. */
public class GaruaTile extends TileService {
    private static final String RES = "1";

    private static final int INK = 0xFFF2F6F8;
    private static final int SOFT = 0xFF9FB4C3;
    private static final int FAINT = 0xFF5F7788;
    private static final int ACCENT = 0xFF7CC4EC;
    private static final int LIVE = 0xFF4FD18B;
    private static final int CAJA = 0xFF0C1820;
    private static final int BOTON_TXT = 0xFF04202F;

    @Override
    protected void onTileAddEvent(@NonNull EventBuilders.TileAddEvent e) {
        Actualizar.programar(this);
        Actualizar.ahora(this);
    }

    @NonNull
    @Override
    protected ListenableFuture<TileBuilders.Tile> onTileRequest(@NonNull RequestBuilders.TileRequest req) {
        Actualizar.programar(this);
        JSONObject d = Datos.guardadoCasa(this);
        if (d == null) Actualizar.ahora(this);
        LayoutElementBuilders.LayoutElement raiz = d == null ? sinDatos() : conDatos(d);

        TileBuilders.Tile tile = new TileBuilders.Tile.Builder()
                .setResourcesVersion(RES)
                .setFreshnessIntervalMillis(15 * 60 * 1000L)
                .setTileTimeline(TimelineBuilders.Timeline.fromLayoutElement(raiz))
                .build();
        return CallbackToFutureAdapter.getFuture(c -> c.set(tile));
    }

    @NonNull
    @Override
    protected ListenableFuture<ResourceBuilders.Resources> onTileResourcesRequest(
            @NonNull RequestBuilders.ResourcesRequest req) {
        ResourceBuilders.Resources r = new ResourceBuilders.Resources.Builder().setVersion(RES).build();
        return CallbackToFutureAdapter.getFuture(c -> c.set(r));
    }

    private LayoutElementBuilders.LayoutElement conDatos(JSONObject d) {
        String maxMin = "";
        double max = Formato.num(d, "max_c"), min = Formato.num(d, "min_c");
        if (!Double.isNaN(max)) maxMin = "   ↑ " + Formato.fmt(max, 1) + "°   ↓ " + Formato.fmt(min, 1) + "°";

        LayoutElementBuilders.Row cajas = new LayoutElementBuilders.Row.Builder()
                .addContent(caja("HUMEDAD", Formato.humedad(d)))
                .addContent(espacioAncho(5))
                .addContent(caja("VIENTO", Formato.fmt(Formato.num(d, "wind_kmh"), 0) + " " + Formato.rumbo(Formato.num(d, "wind_dir"))))
                .addContent(espacioAncho(5))
                .addContent(caja("LLUVIA", Formato.lluvia(d) + " mm"))
                .build();

        LayoutElementBuilders.Column col = new LayoutElementBuilders.Column.Builder()
                .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                .addContent(new LayoutElementBuilders.Row.Builder()
                        .setVerticalAlignment(LayoutElementBuilders.VERTICAL_ALIGN_CENTER)
                        .addContent(texto("●", 9, LIVE, false))
                        .addContent(texto(" TEJAS · EN VIVO", 12, ACCENT, true))
                        .build())
                .addContent(texto(Formato.temp(d), 44, INK, true))
                .addContent(texto(Formato.st(d) + maxMin, 13, SOFT, false))
                .addContent(espacioAlto(8))
                .addContent(cajas)
                .addContent(espacioAlto(6))
                .addContent(texto(Formato.hace(d), 11, FAINT, false))
                .addContent(espacioAlto(6))
                .addContent(boton())
                .build();
        return tocable(col);
    }

    private LayoutElementBuilders.LayoutElement sinDatos() {
        return tocable(new LayoutElementBuilders.Column.Builder()
                .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                .addContent(texto("CHAPARRÓN", 13, ACCENT, true))
                .addContent(espacioAlto(8))
                .addContent(texto("Bajando los datos…", 14, SOFT, false))
                .addContent(espacioAlto(10))
                .addContent(boton())
                .build());
    }

    private LayoutElementBuilders.LayoutElement tocable(LayoutElementBuilders.LayoutElement hijo) {
        ModifiersBuilders.Clickable click = new ModifiersBuilders.Clickable.Builder()
                .setId("abrir")
                .setOnClick(new ActionBuilders.LaunchAction.Builder()
                        .setAndroidActivity(new ActionBuilders.AndroidActivity.Builder()
                                .setPackageName(getPackageName())
                                .setClassName(AbrirActivity.class.getName())
                                .build())
                        .build())
                .build();
        return new LayoutElementBuilders.Box.Builder()
                .setWidth(DimensionBuilders.expand())
                .setHeight(DimensionBuilders.expand())
                .setModifiers(new ModifiersBuilders.Modifiers.Builder().setClickable(click).build())
                .addContent(hijo)
                .build();
    }

    private LayoutElementBuilders.LayoutElement boton() {
        return new LayoutElementBuilders.Box.Builder()
                .setModifiers(new ModifiersBuilders.Modifiers.Builder()
                        .setBackground(new ModifiersBuilders.Background.Builder()
                                .setColor(ColorBuilders.argb(ACCENT))
                                .setCorner(new ModifiersBuilders.Corner.Builder()
                                        .setRadius(DimensionBuilders.dp(16)).build())
                                .build())
                        .setPadding(new ModifiersBuilders.Padding.Builder()
                                .setStart(DimensionBuilders.dp(14)).setEnd(DimensionBuilders.dp(14))
                                .setTop(DimensionBuilders.dp(5)).setBottom(DimensionBuilders.dp(5))
                                .build())
                        .build())
                .addContent(texto("Abrir Chaparrón", 13, BOTON_TXT, true))
                .build();
    }

    private LayoutElementBuilders.LayoutElement caja(String titulo, String valor) {
        return new LayoutElementBuilders.Box.Builder()
                .setWidth(DimensionBuilders.dp(50))
                .setModifiers(new ModifiersBuilders.Modifiers.Builder()
                        .setBackground(new ModifiersBuilders.Background.Builder()
                                .setColor(ColorBuilders.argb(CAJA))
                                .setCorner(new ModifiersBuilders.Corner.Builder()
                                        .setRadius(DimensionBuilders.dp(12)).build())
                                .build())
                        .setPadding(new ModifiersBuilders.Padding.Builder()
                                .setTop(DimensionBuilders.dp(5)).setBottom(DimensionBuilders.dp(5)).build())
                        .build())
                .addContent(new LayoutElementBuilders.Column.Builder()
                        .setHorizontalAlignment(LayoutElementBuilders.HORIZONTAL_ALIGN_CENTER)
                        .addContent(texto(titulo, 8, SOFT, false))
                        .addContent(texto(valor, 13, INK, true))
                        .build())
                .build();
    }

    private static LayoutElementBuilders.Text texto(String s, float sp, int color, boolean negrita) {
        return new LayoutElementBuilders.Text.Builder()
                .setText(s)
                .setMaxLines(1)
                .setFontStyle(new LayoutElementBuilders.FontStyle.Builder()
                        .setSize(DimensionBuilders.sp(sp))
                        .setColor(ColorBuilders.argb(color))
                        .setWeight(negrita ? LayoutElementBuilders.FONT_WEIGHT_BOLD
                                : LayoutElementBuilders.FONT_WEIGHT_NORMAL)
                        .build())
                .build();
    }

    private static LayoutElementBuilders.Spacer espacioAlto(float dp) {
        return new LayoutElementBuilders.Spacer.Builder().setHeight(DimensionBuilders.dp(dp)).build();
    }

    private static LayoutElementBuilders.Spacer espacioAncho(float dp) {
        return new LayoutElementBuilders.Spacer.Builder().setWidth(DimensionBuilders.dp(dp)).build();
    }
}
