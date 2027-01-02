# Genera la esfera Pluviómetro 2 (temperatura con color, día y hora en columna). Uso: python3 esfera_pluvio2.py  (desde wear-os/)
# Reusa las piezas de esfera_pluvio.py (animaciones, agua, pie) sin tocar esa esfera.
src = open("esfera_pluvio.py").read()
src = src[:src.index("xml = f'''")]
exec(src)

# De noche sin cielo estrellado (pedido de Fran): solo quedan los estados esporádicos.
estados = condicion([c for c in [
    ("lluvia", rango(10, 20), anim("lluvia", 8)),
    ("lluviaViento", rango(20, 30), anim("lluvia_viento", 8)),
    ("tormentaLluvia", f"{V} == 31", grupo("tor1", img("fondo_tormenta") + anim("lluvia", 8) + anim("rayo", 3))),
    ("tormenta", rango(30, 40), grupo("tor0", img("fondo_tormenta") + anim("rayo", 3))),
    ("rafagas", rango(40, 50), anim("viento", 6)),
    ("calor", rango(50, 60), grupo("cal", img("fondo_calor") + anim("calor", 5))),
    ("frio", rango(60, 70), grupo("fri", img("fondo_frio") + anim("frio", 5))),
    ("niebla", rango(70, 80), anim("niebla", 3)),
    ("atardecer", rango(80, 90), img("fondo_atardecer")),
    ("especial", rango(100, 110), anim("fugaces", 3)),
    ("recordLluvia", f"{V} == 111", grupo("rec1", anim("lluvia", 8) + anim("brillo", 6) + badge)),
    ("record", rango(110, 120), grupo("rec0", anim("brillo", 6) + badge)),
]])
estado_slot = slot(0, "@string/slot_estado", 0, 0, 450, 450, "RANGED_VALUE", "PluvioEstadoComplicacion",
                   f'<Complication type="RANGED_VALUE">\n{estados}\n</Complication>', ambient=0)
# Pie centrado y barras de los costados más cortas abajo, para que los números no toquen las barras.
abajo = (abajo.replace('name="pasos" x="20"', 'name="pasos" x="2"').replace('name="corazon" x="198"', 'name="corazon" x="180"')
         .replace('name="pulso0" x="225"', 'name="pulso0" x="207"').replace('name="pulso" x="225"', 'name="pulso" x="207"')
         .replace('name="pila" x="284"', 'name="pila" x="266"').replace('name="bat" x="301"', 'name="bat" x="283"'))
abajo = abajo.replace(arco(212, 212, 328, "clamp([STEP_PERCENT], 0, 100)", NARANJA), arco(212, 220, 328, "clamp([STEP_PERCENT], 0, 100)", NARANJA))
assert 'x="283"' in abajo and 'startAngle="220"' in abajo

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

# Sensación y humedad van en la misma complicación (TEXT y TITLE): la esfera admite 8 como máximo.
sens_cont = coloreado("sens", 0, 0, 110, 40, 30) + "\n" + texto("hum", 92, 0, 110, 40, 30, INK, TIT, "BLACK")
fila = "\n".join([numero(6, "max", "Pluvio2MaxComplicacion", 133, "máx hoy"),
                  texto("et_sens", 170, 256, 110, 20, 14, "#ff9aa4b0", "sensación", "MEDIUM"),
                  texto("et_hum", 262, 256, 110, 20, 14, "#ff9aa4b0", "humedad", "MEDIUM"),
                  slot(7, "@string/slot_sens", 170, 274, 202, 40, "RANGED_VALUE", "Pluvio2SensComplicacion",
                       f'<Complication type="RANGED_VALUE">\n{sens_cont}\n</Complication>')])

# Día arriba de la hora (columna a la izquierda), minutos grandes a la derecha con la altura de las dos.
EJE = 205
dia = texto("dia", EJE - 200, 120, 194, 28, 20, CEL, "<Upper>" + tpl("%s %s %s", "[DAY_OF_WEEK_S]", "[DAY]", "[MONTH_S]") + "</Upper>", "BOLD", "END")
hh = texto("hh", EJE - 200, 146, 194, 96, 76, "#ffe8e8ee", tpl("%s", "[HOUR_0_23_Z]"), "BLACK", "END")
mm = texto("mm", EJE + 4, 104, 240, 150, 132, INK, tpl("%s", "[MINUTE_Z]"), "BLACK", "START")

# Los dos renglones de abajo en una sola complicación: TITLE = detalle, TEXT = línea celeste.
sub2 = slot(4, "@string/slot_sub", 20, 324, 410, 52, "LONG_TEXT", "Pluvio2TextosComplicacion",
            '<Complication type="LONG_TEXT">\n' + texto("chico", 0, 0, 410, 26, 17, SOFT, TIT, "MEDIUM") + "\n"
            + '<Group name="lineaG" x="0" y="0" width="410" height="52">\n  <Variant mode="AMBIENT" target="alpha" value="0" />\n'
            + texto("linea", 50, 26, 310, 26, 15, CEL, TXT, "MEDIUM") + "\n</Group>\n</Complication>")
linea2 = ""

# Barra de arriba: sol (o luna de noche) desde que sale hasta que se pone. La app da salida/puesta en minutos
# desde la medianoche (MIN/MAX, la luna con +10000) y la esfera mueve el punto con la hora.
AHORA = "([HOUR_0_23] * 60 + [MINUTE])"
MINC, MAXC = "[COMPLICATION.RANGED_VALUE_MIN]", "[COMPLICATION.RANGED_VALUE_MAX]"
def astro(nombre, off, col, punto):
    f = f"clamp(({AHORA} - ({MINC} - {off})) / ({MAXC} - {MINC}), 0, 1)"
    ang = f"(340 + 40 * {f})"
    return f'''<Group name="{nombre}" x="0" y="0" width="450" height="450">
  <PartDraw name="{nombre}Arco" x="0" y="0" width="450" height="450">
    <Arc centerX="225" centerY="225" width="424" height="424" startAngle="340" endAngle="340.1">
      <Transform target="endAngle" value="340.1 + 40 * {f}" />
      <Stroke color="{col}" thickness="10" cap="ROUND" />
    </Arc>
  </PartDraw>
  <Group name="{nombre}PuntoG" x="0" y="0" width="22" height="22">
    <Transform target="x" value="214 + 212 * sin(rad({ang}))" />
    <Transform target="y" value="214 - 212 * cos(rad({ang}))" />
    <PartDraw name="{nombre}Punto" x="0" y="0" width="22" height="22">
      <Ellipse x="0" y="0" width="22" height="22"><Fill color="#ff000000" /></Ellipse>
      <Ellipse x="3" y="3" width="16" height="16"><Fill color="{punto}" /></Ellipse>
      {'<Ellipse x="8" y="1" width="13" height="13"><Fill color="#ff000000" /></Ellipse>' if off else ''}
    </PartDraw>
  </Group>
</Group>'''
arriba_cont = condicion([("esLuna", f"{MINC} >= 5000", astro("luna", 10000, "#ffc9d6f0", "#ffe8eef8"))],
                        astro("sol", 0, "#ffffc35c", "#ffffd36e"))
arriba_slot = slot(9, "@string/slot_arriba", 0, 0, 450, 450, "RANGED_VALUE", "Pluvio2ArribaComplicacion",
                   f'<Complication type="RANGED_VALUE">\n{arriba_cont}\n</Complication>', ambient=0)
# Barra de la derecha: chance de lluvia en las próximas 12 horas, se llena de abajo hacia arriba (sin número).
lluvia_cont = f'''<PartDraw name="lluviaArco" x="0" y="0" width="450" height="450">
  <Arc centerX="225" centerY="225" width="424" height="424" startAngle="139.9" endAngle="140">
    <Transform target="startAngle" value="139.9 - 1.08 * clamp({V}, 0, 100)" />
    <Stroke color="#ff5aa8f0" thickness="10" cap="ROUND" />
  </Arc>
</PartDraw>'''
lluvia_slot = slot(10, "@string/slot_lluvia", 0, 0, 450, 450, "RANGED_VALUE", "Pluvio2LluviaComplicacion",
                   f'<Complication type="RANGED_VALUE">\n{lluvia_cont}\n</Complication>', ambient=0)
pistas = '''<PartDraw name="pistas" x="0" y="0" width="450" height="450">
  <Variant mode="AMBIENT" target="alpha" value="0" />
  <Arc centerX="225" centerY="225" width="424" height="424" startAngle="340" endAngle="380"><Stroke color="#33ffffff" thickness="10" cap="ROUND" /></Arc>
  <Arc centerX="225" centerY="225" width="424" height="424" startAngle="32" endAngle="140"><Stroke color="#33ffffff" thickness="10" cap="ROUND" /></Arc>
</PartDraw>'''

# Barra de arriba: sol (o luna de noche) desde que sale hasta que se pone. La app da salida/puesta en minutos
# desde la medianoche (MIN/MAX, la luna con +10000) y la esfera mueve el punto con la hora.
AHORA = "([HOUR_0_23] * 60 + [MINUTE])"
MINC, MAXC = "[COMPLICATION.RANGED_VALUE_MIN]", "[COMPLICATION.RANGED_VALUE_MAX]"
def astro(nombre, off, col, punto):
    f = f"clamp(({AHORA} - ({MINC} - {off})) / ({MAXC} - {MINC}), 0, 1)"
    ang = f"(340 + 40 * {f})"
    return f'''<Group name="{nombre}" x="0" y="0" width="450" height="450">
  <PartDraw name="{nombre}Arco" x="0" y="0" width="450" height="450">
    <Arc centerX="225" centerY="225" width="424" height="424" startAngle="340" endAngle="340.1">
      <Transform target="endAngle" value="340.1 + 40 * {f}" />
      <Stroke color="{col}" thickness="10" cap="ROUND" />
    </Arc>
  </PartDraw>
  <Group name="{nombre}PuntoG" x="0" y="0" width="22" height="22">
    <Transform target="x" value="214 + 212 * sin(rad({ang}))" />
    <Transform target="y" value="214 - 212 * cos(rad({ang}))" />
    <PartDraw name="{nombre}Punto" x="0" y="0" width="22" height="22">
      <Ellipse x="0" y="0" width="22" height="22"><Fill color="#ff000000" /></Ellipse>
      <Ellipse x="3" y="3" width="16" height="16"><Fill color="{punto}" /></Ellipse>
      {'<Ellipse x="8" y="1" width="13" height="13"><Fill color="#ff000000" /></Ellipse>' if off else ''}
    </PartDraw>
  </Group>
</Group>'''
arriba_cont = condicion([("esLuna", f"{MINC} >= 5000", astro("luna", 10000, "#ffc9d6f0", "#ffe8eef8"))],
                        astro("sol", 0, "#ffffc35c", "#ffffd36e"))
arriba_slot = slot(9, "@string/slot_arriba", 0, 0, 450, 450, "RANGED_VALUE", "Pluvio2ArribaComplicacion",
                   f'<Complication type="RANGED_VALUE">\n{arriba_cont}\n</Complication>', ambient=0)
# Barra de la derecha: chance de lluvia en las próximas 12 horas, se llena de abajo hacia arriba (sin número).
lluvia_cont = f'''<PartDraw name="lluviaArco" x="0" y="0" width="450" height="450">
  <Arc centerX="225" centerY="225" width="424" height="424" startAngle="139.9" endAngle="140">
    <Transform target="startAngle" value="139.9 - 1.08 * clamp({V}, 0, 100)" />
    <Stroke color="#ff5aa8f0" thickness="10" cap="ROUND" />
  </Arc>
</PartDraw>'''
lluvia_slot = slot(10, "@string/slot_lluvia", 0, 0, 450, 450, "RANGED_VALUE", "Pluvio2LluviaComplicacion",
                   f'<Complication type="RANGED_VALUE">\n{lluvia_cont}\n</Complication>', ambient=0)
pistas = '''<PartDraw name="pistas" x="0" y="0" width="450" height="450">
  <Variant mode="AMBIENT" target="alpha" value="0" />
  <Arc centerX="225" centerY="225" width="424" height="424" startAngle="340" endAngle="380"><Stroke color="#33ffffff" thickness="10" cap="ROUND" /></Arc>
  <Arc centerX="225" centerY="225" width="424" height="424" startAngle="32" endAngle="140"><Stroke color="#33ffffff" thickness="10" cap="ROUND" /></Arc>
</PartDraw>'''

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
{pistas}
{lluvia_slot}
{arriba_slot}
  </Scene>
</WatchFace>
'''
open("esfera-pluviometro2/src/main/res/raw/watchface.xml", "w").write(xml)
print("ok", len(xml))
