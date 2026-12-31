# Genera la esfera Pluviómetro (Watch Face Format v1). Uso: python3 esfera_pluvio.py  (desde wear-os/)
# El estado del clima lo calcula la app Chaparrón del reloj (ar.garuafinito.reloj) y lo pasa como
# RANGED_VALUE = código*10 + detalle (ver Estado.java). El agua es otro RANGED_VALUE: mm de hoy / escala.
PKG = "ar.garuafinito.reloj/ar.garuafinito.reloj."
INK = "#fff2f6f8"; SOFT = "#ffc9d6df"; NARANJA = "#ffffb070"; VERDE = "#ff7fe0b4"; ROJO = "#ffff6b6b"; CEL = "#ff7cc4ec"
V = "[COMPLICATION.RANGED_VALUE_VALUE]"
def anim(nombre, loops=5):
    return f'''<PartAnimatedImage name="a_{nombre}" x="0" y="0" width="450" height="450">
  <AnimationController play="ON_VISIBLE TAP" repeat="TRUE" loopCount="{loops}" beforePlaying="FIRST_FRAME" afterPlaying="FIRST_FRAME" />
  <AnimatedImage resource="{nombre}" format="WEBP" />
</PartAnimatedImage>'''
def img(nombre, x=0, y=0, w=450, h=450):
    return f'<PartImage name="i_{nombre}_{x}_{y}" x="{x}" y="{y}" width="{w}" height="{h}"><Image resource="{nombre}" /></PartImage>'
def texto(name, x, y, w, h, size, color, cont, weight="SEMI_BOLD", align="CENTER"):
    return f'''<PartText name="{name}" x="{x}" y="{y}" width="{w}" height="{h}">
  <Text align="{align}" ellipsis="TRUE"><Font family="SYNC_TO_DEVICE" size="{size}" weight="{weight}" color="{color}">{cont}</Font></Text>
</PartText>'''
def tpl(fmt, *exprs):
    return "<Template>" + fmt + "".join(f'<Parameter expression="{e}" />' for e in exprs) + "</Template>"
def condicion(casos, default=""):
    exps = "\n".join(f'    <Expression name="{n}"><![CDATA[{e}]]></Expression>' for n, e, _ in casos)
    comps = "\n".join(f'  <Compare expression="{n}">\n{c}\n  </Compare>' for n, _, c in casos)
    d = f"\n  <Default>\n{default}\n  </Default>" if default else ""
    return f"<Condition>\n  <Expressions>\n{exps}\n  </Expressions>\n{comps}{d}\n</Condition>"
def rango(a, b): return f"{V} >= {a} && {V} < {b}"
def grupo(name, cont):
    return f'<Group name="{name}" x="0" y="0" width="450" height="450">\n{cont}\n</Group>'
lunas = condicion([(f"luna{k}", f"{V} == {90 + k}", img(f"luna_{k}", 316, 40, 60, 60)) for k in range(8)])
noche = img("fondo_noche") + anim("noche", 4)
badge = '''<PartDraw name="badge" x="125" y="346" width="200" height="28">
  <RoundRectangle x="0" y="0" width="200" height="28" cornerRadiusX="14" cornerRadiusY="14"><Fill color="#ffffd54a" /></RoundRectangle>
</PartDraw>''' + texto("badgeTxt", 125, 346, 200, 28, 16, "#ff2a1a00", "¡RÉCORD DEL AÑO!", "BLACK")
estados = condicion([
    ("lluvia", rango(10, 20), anim("lluvia", 8)),
    ("lluviaViento", rango(20, 30), anim("lluvia_viento", 8)),
    ("tormentaLluvia", f"{V} == 31", grupo("tor1", img("fondo_tormenta") + anim("lluvia", 8) + anim("rayo", 3))),
    ("tormenta", rango(30, 40), grupo("tor0", img("fondo_tormenta") + anim("rayo", 3))),
    ("rafagas", rango(40, 50), anim("viento", 6)),
    ("calor", rango(50, 60), grupo("cal", img("fondo_calor") + anim("calor", 5))),
    ("frio", rango(60, 70), grupo("fri", img("fondo_frio") + anim("frio", 5))),
    ("niebla", rango(70, 80), anim("niebla", 3)),
    ("atardecer", rango(80, 90), img("fondo_atardecer")),
    ("noche", rango(90, 100), grupo("noc", noche + lunas)),
    ("especialNoche", f"{V} == 101", grupo("esp1", noche + anim("fugaces", 3))),
    ("especial", rango(100, 110), anim("fugaces", 3)),
    ("recordLluvia", f"{V} == 111", grupo("rec1", anim("lluvia", 8) + anim("brillo", 6) + badge)),
    ("record", rango(110, 120), grupo("rec0", anim("brillo", 6) + badge)),
])
def regla(maximo):
    s = ""
    for f in (0.2, 0.4, 0.6, 0.8):
        y = int(450 - 450 * f)
        s += f'<PartDraw name="r{maximo}_{int(f*10)}" x="390" y="{y-1}" width="20" height="3"><Line startX="0" startY="1" endX="18" endY="1"><Stroke color="#99ffffff" thickness="2" /></Line></PartDraw>\n'
        s += texto(f"rt{maximo}_{int(f*10)}", 340, y - 11, 46, 22, 13, "#bbffffff", f"{maximo * f:g}", "MEDIUM", "END") + "\n"
    return s
reglas = condicion([(f"esc{m}", f"[COMPLICATION.RANGED_VALUE_MAX] == {m}", grupo(f"regla{m}", regla(m))) for m in (10, 25, 50, 100)])
agua = condicion([("hayAgua", f"{V} > 0", f'''<Group name="nivel" x="0" y="450" width="450" height="490">
  <Transform target="y" value="428 - clamp(450 * {V} / [COMPLICATION.RANGED_VALUE_MAX], 0, 450)" />
  <Variant mode="AMBIENT" target="alpha" value="70" />
  <PartAnimatedImage name="a_ola" x="0" y="0" width="450" height="40">
    <AnimationController play="ON_VISIBLE TAP" repeat="TRUE" loopCount="6" beforePlaying="FIRST_FRAME" afterPlaying="FIRST_FRAME" />
    <AnimatedImage resource="ola" format="WEBP" />
  </PartAnimatedImage>
  {img("agua", 0, 38, 450, 452)}
</Group>
{reglas}''')])
def slot(sid, name, x, y, w, h, types, prov, cont, ambient=None):
    amb = f'\n  <Variant mode="AMBIENT" target="alpha" value="{ambient}" />' if ambient is not None else ""
    return f'''<ComplicationSlot slotId="{sid}" name="{name}" displayName="{name}" x="{x}" y="{y}" width="{w}" height="{h}" supportedTypes="{types} EMPTY" isCustomizable="FALSE">
  <DefaultProviderPolicy defaultSystemProvider="EMPTY" defaultSystemProviderType="EMPTY" primaryProvider="{PKG}{prov}" primaryProviderType="{types.split()[0]}" />
  <BoundingBox x="0" y="0" width="{w}" height="{h}" />{amb}
{cont}
  <Complication type="EMPTY" />
</ComplicationSlot>'''
estado_slot = slot(0, "@string/slot_estado", 0, 0, 450, 450, "RANGED_VALUE", "PluvioEstadoComplicacion",
                   f'<Complication type="RANGED_VALUE">\n{estados}\n</Complication>', ambient=0)
agua_slot = slot(1, "@string/slot_agua", 0, 0, 450, 450, "RANGED_VALUE", "PluvioAguaComplicacion",
                 f'<Complication type="RANGED_VALUE">\n{agua}\n</Complication>')
TXT = tpl("%s", "[COMPLICATION.TEXT]"); TIT = tpl("%s", "[COMPLICATION.TITLE]")
dato_cont = condicion([("conLado", f"{V} > 0", grupo("conLado",
    texto("grandeIzq", 0, 0, 218, 60, 50, INK, TXT, "BLACK", "END") + "\n" +
    texto("ladoDer", 230, 14, 180, 40, 26, SOFT, TIT, "BOLD", "START")))],
    texto("grande", 0, 0, 410, 60, 50, INK, TXT, "BLACK"))
dato_slot = slot(2, "@string/slot_dato", 20, 256, 410, 60, "RANGED_VALUE", "PluvioDatoComplicacion",
                 f'<Complication type="RANGED_VALUE">\n{dato_cont}\n</Complication>')
sub_slot = slot(4, "@string/slot_sub", 20, 316, 410, 28, "LONG_TEXT", "PluvioSubComplicacion",
                '<Complication type="LONG_TEXT">\n' + texto("chico", 0, 0, 410, 28, 17, SOFT, TIT.replace("TITLE", "TEXT"), "MEDIUM") + "\n</Complication>")
linea_slot = slot(3, "@string/slot_linea", 70, 346, 310, 28, "LONG_TEXT", "PluvioLineaComplicacion",
                  '<Complication type="LONG_TEXT">\n' + texto("linea", 0, 0, 310, 28, 15, CEL, tpl("%s", "[COMPLICATION.TEXT]"), "MEDIUM") + "\n</Complication>", ambient=0)
def arco(r, a1, a2, expr, color, th=10):
    return f'''  <Arc centerX="225" centerY="225" width="{2*r}" height="{2*r}" startAngle="{a1}" endAngle="{a2}"><Stroke color="#33ffffff" thickness="{th}" cap="ROUND" /></Arc>
  <Arc centerX="225" centerY="225" width="{2*r}" height="{2*r}" startAngle="{a1}" endAngle="{a1+0.1}">
    <Transform target="endAngle" value="{a1}+0.1 + {(a2-a1)/100:.4f} * {expr}" />
    <Stroke color="{color}" thickness="{th}" cap="ROUND" />
  </Arc>'''
meta = condicion([("meta", "[STEP_GOAL] > 0 && [STEP_COUNT] >= [STEP_GOAL]", grupo("metaOk", anim("meta", 4)
        + texto("metaTxt", 100, 56, 250, 26, 15, NARANJA, "¡META CUMPLIDA!", "BLACK")))])
bateria = condicion([("bajo", "[BATTERY_PERCENT] <= 20",
                      f'<PartDraw name="batArcoBajo" x="0" y="0" width="450" height="450">\n{arco(212, 160, 200, "[BATTERY_PERCENT]", ROJO)}\n</PartDraw>')],
                    f'<PartDraw name="batArco" x="0" y="0" width="450" height="450">\n{arco(212, 160, 200, "[BATTERY_PERCENT]", VERDE)}\n</PartDraw>')
abajo = f'''<Group name="bordes" x="0" y="0" width="450" height="450">
  <Variant mode="AMBIENT" target="alpha" value="0" />
  <PartDraw name="pasosArco" x="0" y="0" width="450" height="450">
{arco(212, 212, 328, "clamp([STEP_PERCENT], 0, 100)", NARANJA)}
  </PartDraw>
{bateria}
{meta}
{texto("pasos", 20, 380, 168, 34, 23, NARANJA, tpl("%s", "[STEP_COUNT]"), "BOLD", "END")}
  <PartImage name="corazon" x="198" y="388" width="22" height="20"><Image resource="corazon" /></PartImage>
{condicion([("sinPulso", "[HEART_RATE] <= 0", texto("pulso0", 225, 380, 56, 34, 23, INK, "--", "BOLD", "START"))],
           texto("pulso", 225, 380, 56, 34, 23, INK, tpl("%s", "[HEART_RATE]"), "BOLD", "START"))}
  <PartDraw name="pila" x="284" y="387" width="11" height="20"><RoundRectangle x="0" y="0" width="11" height="20" cornerRadiusX="2" cornerRadiusY="2"><Fill color="{VERDE}" /></RoundRectangle></PartDraw>
{texto("bat", 301, 380, 90, 34, 23, INK, tpl("%s", "[BATTERY_PERCENT]") + "%", "BOLD", "START")}
</Group>'''
fecha = texto("fecha", 75, 86, 300, 30, 20, CEL, "<Upper>" + tpl("%s %s %s", "[DAY_OF_WEEK_S]", "[DAY]", "[MONTH_S]") + "</Upper>", "BOLD")
hora = texto("hora", 0, 112, 450, 140, 124, INK, tpl("%s:%s", "[HOUR_0_23_Z]", "[MINUTE_Z]"), "BLACK")
xml = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por wear-os/esfera_pluvio.py: no editar a mano. -->
<WatchFace width="450" height="450">
  <Metadata key="CLOCK_TYPE" value="DIGITAL" />
  <Metadata key="PREVIEW_TIME" value="19:40:00" />
  <Scene backgroundColor="#ff000000">
{estado_slot}
{agua_slot}
{fecha}
{hora}
{dato_slot}
{sub_slot}
{linea_slot}
{abajo}
  </Scene>
</WatchFace>
'''
open("esfera-pluviometro/src/main/res/raw/watchface.xml", "w").write(xml)
print("ok")
