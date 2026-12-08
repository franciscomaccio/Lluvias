package ar.climatejas.widget;

import android.content.Context;

/** Opacidad del fondo del widget (0 = transparente, 100 = sólido). Vale para todos los widgets. */
final class Fondo {
    private static final String PREFS = "ajustes";
    private static final String CLAVE = "fondo_opacidad";

    private Fondo() {}

    static int opacidad(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getInt(CLAVE, 100);
    }

    static void guardar(Context ctx, int pct) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putInt(CLAVE, Math.max(0, Math.min(100, pct))).apply();
    }

    /** De porcentaje a alfa de 0 a 255. */
    static int alfa(int pct) {
        return Math.round(pct * 255f / 100f);
    }
}
