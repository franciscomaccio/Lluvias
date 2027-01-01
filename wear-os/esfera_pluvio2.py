# Genera la esfera Pluviómetro 2 (temperatura con color, día y hora en columna). Uso: python3 esfera_pluvio2.py  (desde wear-os/)
# Reusa las piezas de esfera_pluvio.py (animaciones, agua, pie) sin tocar esa esfera.
src = open("esfera_pluvio.py").read()
src = src[:src.index("xml = f'''")]
exec(src)

def color(t):
    stops = [(0, (90, 140, 255)), (10, (80, 200, 255)), (18, (90, 220, 150)), (24, (240, 220, 80)), (30, (255, 150, 50)), (36, (255, 70, 60))]
    if t <= stops[0][0]: c = stops[0][1]
    elif t >= stops[-1][0]: c = stops[-1][1]
    else:
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                f = (t - a) / (b - a); c = tuple(round(x + (y - x) * f) for x, y in zip(ca, cb)); break
    return "#ff%02x%02x%02x" % c

def coloreado(nombre, x, y, w, h, size, align="CENTER"):
    """Texto de la complicación con color según su VALUE (escala de temperatura, de a 2°)."""
    casos = []
    for t in range(0, 36, 2):
        casos.append((f"{nombre}{t}", f"{V} < {t + 1}", texto(f"{nombre}T{t}", x, y, w, h, size, color(t), TXT, "BLACK", align)))
    return condicion(casos, texto(f"{nombre}T36", x, y, w, h, size, color(36), TXT, "BLACK", align))

temp_slot = slot(5, "@string/slot_temp", 75, 52, 300, 58, "RANGED_VALUE", "Pluvio2TempComplicacion",
                 '<Complication type="RANGED_VALUE">\n' + coloreado("temp", 0, 0, 300, 58, 46) + "\n</Complication>")

def numero(sid, nombre, prov, cx, etiqueta, con_color=True):
    w = 110; x = cx - w // 2
    cont = coloreado(nombre, 0, 0, w, 40, 30) if con_color else texto(nombre, 0, 0, w, 40, 30, INK, TXT, "BLACK")
    return texto(f"et_{nombre}", x, 256, w, 20, 14, "#ff9aa4b0", etiqueta, "MEDIUM") + "\n" + \
        slot(sid, f"@string/slot_{nombre}", x, 274, w, 40, "RANGED_VALUE", prov, f'<Complication type="RANGED_VALUE">\n{cont}\n</Complication>')

fila = "\n".join([numero(6, "max", "Pluvio2MaxComplicacion", 133, "máx hoy"),
                  numero(7, "sens", "Pluvio2SensComplicacion", 225, "sensación"),
                  numero(8, "hum", "Pluvio2HumComplicacion", 317, "humedad", False)])

# Día arriba de la hora (columna a la izquierda), minutos grandes a la derecha con la altura de las dos.
EJE = 205
dia = texto("dia", EJE - 200, 120, 194, 28, 20, CEL, "<Upper>" + tpl("%s %s %s", "[DAY_OF_WEEK_S]", "[DAY]", "[MONTH_S]") + "</Upper>", "BOLD", "END")
hh = texto("hh", EJE - 200, 146, 194, 96, 76, "#ffe8e8ee", tpl("%s", "[HOUR_0_23_Z]"), "BLACK", "END")
mm = texto("mm", EJE + 4, 104, 240, 150, 132, INK, tpl("%s", "[MINUTE_Z]"), "BLACK", "START")

sub2 = slot(4, "@string/slot_sub", 20, 324, 410, 26, "LONG_TEXT", "PluvioSubComplicacion",
            '<Complication type="LONG_TEXT">\n' + texto("chico", 0, 0, 410, 26, 17, SOFT, TXT, "MEDIUM") + "\n</Complication>")
linea2 = slot(3, "@string/slot_linea", 70, 350, 310, 26, "LONG_TEXT", "PluvioLineaComplicacion",
              '<Complication type="LONG_TEXT">\n' + texto("linea", 0, 0, 310, 26, 15, CEL, TXT, "MEDIUM") + "\n</Complication>", ambient=0)

xml = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por wear-os/esfera_pluvio2.py: no editar a mano. -->
<WatchFace width="450" height="450">
  <Metadata key="CLOCK_TYPE" value="DIGITAL" />
  <Metadata key="PREVIEW_TIME" value="10:54:00" />
  <Scene backgroundColor="#ff000000">
{estado_slot}
{agua_slot}
{temp_slot}
{dia}
{hh}
{mm}
{fila}
{sub2}
{linea2}
{abajo}
  </Scene>
</WatchFace>
'''
open("esfera-pluviometro2/src/main/res/raw/watchface.xml", "w").write(xml)
print("ok", len(xml))
