package ar.garuafinito.reloj;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;

import java.util.List;
import java.util.Random;

/**
 * Dibuja el mapa del cielo de Tejas: el borde del círculo es el horizonte y el centro lo que
 * está justo arriba. rumbo = hacia dónde mira el reloj (0 = norte arriba, como en la esfera).
 */
final class CieloRender {
    private CieloRender() {}

    static final String[] CRUZ = {"Acrux", "Gacrux", "Mimosa", "Delta Crucis"};
    static final String[] MARIAS = {"Alnitak", "Alnilam", "Mintaka"};
    /** Los que llevan nombre en el mapa. */
    static boolean conNombre(Astro.Cuerpo c) {
        if (c.tipo != Astro.ESTRELLA) return true;
        String n = c.nombre;
        return n.equals("Sirio") || n.equals("Canopus") || n.equals("Alfa Centauri") || n.equals("Antares")
                || n.equals("Betelgeuse") || n.equals("Rigel") || n.equals("Arturo") || n.equals("Achernar");
    }

    static float[] xy(Astro.Cuerpo c, float cx, float cy, float R, float rumbo) {
        double r = R * Math.cos(Math.toRadians(c.alt)), a = Math.toRadians(c.az - rumbo); // ortográfica, igual que la esfera
        return new float[]{(float) (cx + r * Math.sin(a)), (float) (cy - r * Math.cos(a))};
    }

    /** Bitmap cuadrado para la esfera (con el centro oscurecido para que se lea la hora). */
    static Bitmap bitmap(int size, long ms, boolean centroOscuro) {
        Bitmap b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        dibujar(new Canvas(b), size, ms, 0, centroOscuro, Astro.cielo(ms));
        return b;
    }

    static void dibujar(Canvas cv, int size, long ms, float rumbo, boolean centroOscuro, List<Astro.Cuerpo> cielo) {
        float s = size / 450f, cx = size / 2f, cy = size / 2f, R = 214 * s;
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        cv.drawColor(Color.BLACK);
        double altSol = 0;
        for (Astro.Cuerpo c : cielo) if (c.tipo == Astro.SOL) altSol = c.alt;
        // Color del cielo según el sol: de día azul, crepúsculo violeta, de noche azul muy oscuro.
        int fondo = altSol > 0 ? Color.rgb(16, 52, 92) : altSol > -6 ? Color.rgb(38, 30, 74) : altSol > -12 ? Color.rgb(14, 20, 48) : Color.rgb(8, 14, 32);
        p.setColor(fondo);
        cv.drawCircle(cx, cy, R, p);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(2 * s);
        p.setColor(Color.rgb(31, 53, 80));
        cv.drawCircle(cx, cy, R, p);
        p.setPathEffect(new android.graphics.DashPathEffect(new float[]{3 * s, 6 * s}, 0));
        p.setColor(Color.argb(140, 31, 53, 80));
        cv.drawCircle(cx, cy, R * 0.866f, p);
        cv.drawCircle(cx, cy, R / 2f, p);
        p.setPathEffect(null);
        p.setStyle(Paint.Style.FILL);
        // Estrellitas de fondo (decorativas) solo de noche.
        if (altSol < -6) {
            Random rnd = new Random(3);
            for (int i = 0; i < 70; i++) {
                double rr = R * Math.sqrt(rnd.nextDouble()), aa = rnd.nextDouble() * Math.PI * 2 - Math.toRadians(rumbo);
                p.setColor(Color.argb(60 + rnd.nextInt(90), 255, 255, 255));
                cv.drawCircle((float) (cx + rr * Math.sin(aa)), (float) (cy - rr * Math.cos(aa)), (0.8f + rnd.nextFloat()) * s, p);
            }
        }
        // Puntos cardinales.
        p.setTextAlign(Paint.Align.CENTER);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(19 * s);
        String[] card = {"N", "E", "S", "O"};
        for (int i = 0; i < 4; i++) {
            double a = Math.toRadians(i * 90 - rumbo), r = R - 16 * s;
            p.setColor(i == 0 ? Color.rgb(255, 107, 107) : Color.rgb(159, 180, 195));
            cv.drawText(card[i], (float) (cx + r * Math.sin(a)), (float) (cy - r * Math.cos(a)) + 7 * s, p);
        }
        // Líneas de la Cruz del Sur y las Tres Marías.
        dibujarFigura(cv, p, cielo, new String[]{"Acrux", "Gacrux"}, cx, cy, R, rumbo, s);
        dibujarFigura(cv, p, cielo, new String[]{"Mimosa", "Delta Crucis"}, cx, cy, R, rumbo, s);
        dibujarFigura(cv, p, cielo, MARIAS, cx, cy, R, rumbo, s);
        if (centroOscuro) {
            p.setShader(new RadialGradient(cx, cy * 1.05f, 120 * s, Color.argb(150, 0, 0, 0), Color.argb(0, 0, 0, 0), Shader.TileMode.CLAMP));
            cv.drawCircle(cx, cy * 1.05f, 120 * s, p);
            p.setShader(null);
        }
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(13 * s);
        boolean nombreCruz = false, nombreMarias = false;
        for (Astro.Cuerpo c : cielo) {
            if (c.alt < 0) continue;
            float[] q = xy(c, cx, cy, R, rumbo);
            float rr;
            int col;
            switch (c.tipo) {
                case Astro.SOL: rr = 11; col = Color.rgb(255, 195, 92); break;
                case Astro.LUNA: rr = 10; col = Color.rgb(232, 238, 245); break;
                case Astro.PLANETA:
                    rr = c.mag < -3 ? 6.5f : c.mag < 0 ? 6 : 5;
                    col = c.nombre.equals("Marte") ? Color.rgb(255, 140, 100) : c.nombre.equals("Venus") ? Color.rgb(255, 242, 194) : Color.rgb(243, 217, 176);
                    break;
                default: rr = c.mag < 0 ? 3.2f : c.mag < 1 ? 2.6f : 2f; col = Color.WHITE;
            }
            boolean deDia = altSol > -4 && c.tipo >= Astro.PLANETA && !(c.nombre.equals("Venus") && altSol < 0);
            if (deDia) col = Color.argb(90, Color.red(col), Color.green(col), Color.blue(col));
            if (c.tipo != Astro.ESTRELLA) {
                p.setColor(Color.argb(deDia ? 15 : 40, Color.red(col), Color.green(col), Color.blue(col)));
                cv.drawCircle(q[0], q[1], (rr + 8) * s, p);
            }
            p.setColor(col);
            if (c.tipo == Astro.LUNA) dibujarLuna(cv, p, q[0], q[1], rr * s, Astro.faseLuna(ms), fondo);
            else cv.drawCircle(q[0], q[1], rr * s, p);
            String nombre = null;
            if (conNombre(c)) nombre = c.nombre;
            else if (!nombreCruz && c.nombre.equals("Acrux")) { nombre = "Cruz del Sur"; nombreCruz = true; }
            else if (!nombreMarias && c.nombre.equals("Alnilam")) { nombre = "Tres Marías"; nombreMarias = true; }
            if (nombre != null && !(deDia && c.tipo == Astro.ESTRELLA)) {
                p.setColor(deDia ? Color.argb(110, 221, 230, 238) : Color.rgb(221, 230, 238));
                cv.drawText(nombre, q[0], q[1] + (rr + 15) * s, p);
            }
        }
    }

    private static void dibujarFigura(Canvas cv, Paint p, List<Astro.Cuerpo> cielo, String[] nombres, float cx, float cy, float R, float rumbo, float s) {
        Path path = new Path();
        boolean primero = true;
        for (String n : nombres) {
            for (Astro.Cuerpo c : cielo) {
                if (!c.nombre.equals(n)) continue;
                if (c.alt < 0) return;
                float[] q = xy(c, cx, cy, R, rumbo);
                if (primero) path.moveTo(q[0], q[1]); else path.lineTo(q[0], q[1]);
                primero = false;
            }
        }
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(1.2f * s);
        p.setColor(Color.argb(90, 159, 219, 255));
        cv.drawPath(path, p);
        p.setStyle(Paint.Style.FILL);
    }

    /** Luna con su fase, vista desde el hemisferio sur (creciente iluminada a la izquierda). */
    private static void dibujarLuna(Canvas cv, Paint p, float x, float y, float r, double[] fase, int fondo) {
        int luz = p.getColor();
        p.setColor(Color.rgb(40, 46, 60));
        cv.drawCircle(x, y, r, p);
        p.setColor(luz);
        double k = fase[0];
        boolean crece = fase[1] > 0;
        Path path = new Path();
        RectF o = new RectF(x - r, y - r, x + r, y + r);
        // Medio disco iluminado: izquierda si crece (hemisferio sur), derecha si mengua.
        path.addArc(o, crece ? 90 : -90, 180);
        float w = (float) Math.abs(1 - 2 * k) * r;
        RectF t = new RectF(x - w, y - r, x + w, y + r);
        Path term = new Path();
        term.addOval(t, Path.Direction.CW);
        if (k < 0.5) {
            path.op(term, Path.Op.DIFFERENCE);
        } else {
            path.op(term, Path.Op.UNION);
        }
        cv.drawPath(path, p);
    }
}
