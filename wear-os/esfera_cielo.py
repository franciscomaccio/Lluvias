# Genera la esfera Cielo (Watch Face Format v1). Uso: python3 esfera_cielo.py  (desde wear-os/)
# La esfera calcula sola la posición de los astros con expresiones (fecha y hora del reloj),
# así no depende de que le llegue una imagen. Sol, Luna y planetas con fórmulas de baja precisión
# (error de 1-2°); estrellas exactas salvo la precesión.
import math
PKG = "ar.garuafinito.reloj/ar.garuafinito.reloj."
LAT, LON, TZH = -31.46, -64.36, 3          # Tejas; Argentina UTC-3 fijo
CX = CY = 225; R = 214
def f(x): return f"{x:.6f}".rstrip("0").rstrip(".") if isinstance(x, float) else str(x)
# Días desde J2000.0 con la fecha/hora local del reloj (cambia una vez por minuto).
D = ("(365 * ([YEAR] - 2000) + floor(([YEAR] - 2001) / 4) + 1 + [DAY_OF_YEAR] - 1"
     f" + ([HOUR_0_23] + {TZH} + [MINUTE] / 60) / 24 - 0.5)")
def S(x): return f"sin(rad({x}))"
def C(x): return f"cos(rad({x}))"
EPS = 23.439; se, ce = math.sin(math.radians(EPS)), math.cos(math.radians(EPS))
sl, cl = math.sin(math.radians(LAT)), math.cos(math.radians(LAT))
# Tiempo sidéreo local (grados), partido para no perder precisión.
LST = f"(280.46061837 + 360 * fract({D}) + 0.98564736629 * {D} + {LON})"
sLST, cLST = S(LST), C(LST)
def desde_ecliptica(lam, beta=None):
    """A = cosδ cosα, B = cosδ sinα, Sd = sinδ"""
    if beta is None:
        return (C(lam), f"({f(ce)} * {S(lam)})", f"({f(se)} * {S(lam)})")
    return (f"({C(beta)} * {C(lam)})", f"({C(beta)} * {S(lam)} * {f(ce)} - {S(beta)} * {f(se)})",
            f"({S(beta)} * {f(ce)} + {C(beta)} * {S(lam)} * {f(se)})")
def posicion(A, B, Sd):
    """Proyección ortográfica (el cielo visto desde arriba): x, y y visible (0/1). Sin raíces ni arcoseno."""
    ch = f"({cLST} * {A} + {sLST} * {B})"       # cosδ cosH
    sh = f"({sLST} * {A} - {cLST} * {B})"       # cosδ sinH
    sa = f"({f(sl)} * {Sd} + {f(cl)} * {ch})"   # sin(alt)
    return (f"{CX} - {R} * {sh}", f"{CY} - {R} * ({Sd} - {sa} * {f(sl)}) / {f(cl)}", f"clamp({sa} * 50, 0, 1)")
# Sol
g = f"(357.529 + 0.98560028 * {D})"
LS = f"(280.459 + 0.98564736 * {D} + 1.915 * {S(g)} + 0.020 * sin(rad(2 * {g})))"
RS = f"(1.00014 - 0.01671 * {C(g)} - 0.00014 * cos(rad(2 * {g})))"
SOL = desde_ecliptica(LS)
# Luna
LM = f"(218.316 + 13.176396 * {D} + 6.289 * sin(rad(134.963 + 13.064993 * {D})))"
BM = f"(5.128 * sin(rad(93.272 + 13.229350 * {D})))"
LUNA = desde_ecliptica(LM, BM)
PLANETAS = [("Mercurio", .38710, .20563, 252.2503, 4.0923344, 77.4561, "#ffd9c9a8"),
            ("Venus", .72333, .00677, 181.9798, 1.6021302, 131.5637, "#fffff2c2"),
            ("Marte", 1.52368, .09340, 355.4330, .5240208, 336.0602, "#ffff8c64"),
            ("Júpiter", 5.20260, .04849, 34.3515, .0830853, 14.3312, "#fff3d9b0"),
            ("Saturno", 9.55491, .05551, 50.0774, .0334442, 93.0572, "#ffe6cf8f")]
def planeta(a, e, L0, n, w):
    """Devuelve x, y, visible directamente (vector geocéntrico sin normalizar, para que la expresión no crezca)."""
    M = f"({L0} + {n} * {D} - {w})"
    v = f"({M} + {f((2*e - e**3/4) * 57.29578)} * {S(M)}" + (f" + {f(1.25*e*e*57.29578)} * sin(rad(2 * {M}))" if e > 0.05 else "") + ")"
    r = f"({f(a*(1-e*e))} / (1 + {e} * {C(v)}))" if e > 0.02 else f"{a}"
    l = f"({v} + {w})"
    X = f"({r} * {C(l)} + {C(LS)})"
    Y = f"({r} * {S(l)} + {S(LS)})"
    rho = f"sqrt({X} * {X} + {Y} * {Y})"
    A, B, Sd = X, f"({f(ce)} * {Y})", f"({f(se)} * {Y})"
    sh = f"({sLST} * {A} - {cLST} * {B})"
    ch = f"({cLST} * {A} + {sLST} * {B})"
    sa = f"({f(sl)} * {Sd} + {f(cl)} * {ch})"
    return (f"{CX} - {R} * {sh} / {rho}", f"{CY} - {R} * ({Sd} - {sa} * {f(sl)}) / {f(cl)} / {rho}", f"clamp({sa} * 100, 0, 1)")
ESTRELLAS = [("Sirio", 6.7525, -16.716, -1.46, True), ("Canopus", 6.3992, -52.696, -0.74, True),
             ("Alfa Centauri", 14.6600, -60.834, -0.27, True), ("Beta Centauri", 14.0637, -60.373, 0.61, False),
             ("Acrux", 12.4433, -63.099, 0.77, "Cruz del Sur"), ("Mimosa", 12.7953, -59.689, 1.25, False),
             ("Gacrux", 12.5194, -57.113, 1.63, False), ("Delta Crucis", 12.2524, -58.749, 2.79, False),
             ("Alnitak", 5.6793, -1.943, 1.77, False), ("Alnilam", 5.6036, -1.202, 1.69, "Tres Marías"),
             ("Mintaka", 5.5334, -0.299, 2.23, False), ("Betelgeuse", 5.9195, 7.407, 0.5, True),
             ("Rigel", 5.2423, -8.202, 0.13, True), ("Antares", 16.4901, -26.432, 1.06, True),
             ("Achernar", 1.6286, -57.237, 0.46, True), ("Arturo", 14.2610, 19.182, -0.05, True),
             ("Aldebarán", 4.5987, 16.509, 0.85, False), ("Fomalhaut", 22.9608, -29.622, 1.16, False),
             ("Proción", 7.6550, 5.225, 0.34, False), ("Vega", 18.6156, 38.784, 0.03, False)]
def estrella(ra_h, dec):
    a, d = math.radians(ra_h * 15), math.radians(dec)
    return (f(math.cos(d) * math.cos(a)), f(math.cos(d) * math.sin(a)), f(math.sin(d)))
# ---------- XML
N = [0]
def astro(nombre, pos, radio, color, etiqueta, alfa_extra="1"):
    x, y, vis = pos; N[0] += 1; k = N[0]
    lbl = ""
    if etiqueta:
        lbl = f'''
      <PartText name="t{k}" x="0" y="{radio * 2 + 1}" width="120" height="18">
        <Transform target="y" value="{radio * 2 + 1} - clamp(({y} - 385) * 100, 0, 1) * {radio * 2 + 20}" />
        <Text align="CENTER"><Font family="SYNC_TO_DEVICE" size="13" weight="MEDIUM" color="#ffdde6ee">{etiqueta}</Font></Text>
      </PartText>'''
    return f'''    <Group name="a{k}" x="0" y="0" width="120" height="{radio * 2 + 20}">
      <Transform target="x" value="{x} - 60" />
      <Transform target="y" value="{y} - {radio}" />
      <Transform target="alpha" value="255 * {vis} * {alfa_extra}" />
      <PartDraw name="d{k}" x="{60 - radio}" y="0" width="{radio * 2}" height="{radio * 2}">
        <Ellipse x="0" y="0" width="{radio * 2}" height="{radio * 2}"><Fill color="{color}" /></Ellipse>
      </PartDraw>{lbl}
    </Group>'''
sol_pos = posicion(*SOL)
sol_sa = sol_pos[2][len("clamp("):-len(" * 50, 0, 1)")]
dia = f"clamp({sol_sa} * 10 + 0.3, 0, 1)"            # 1 de día, 0 de noche
noche = f"(1 - 0.7 * {dia})"                          # de día, estrellas y planetas tenues
cuerpos = []
for n, ra, de, mag, lab in ESTRELLAS:
    rad_ = 3 if mag < 0 else 2
    etiqueta = n if lab is True else (lab or "")
    cuerpos.append(astro(n, posicion(*estrella(ra, de)), rad_, "#ffffffff", etiqueta, noche))
for n, a, e, L0, nn, w, col in PLANETAS:
    cuerpos.append(astro(n, planeta(a, e, L0, nn, w), 4 if n == "Mercurio" else 5, col, n, noche))
cuerpos.append(astro("Luna", posicion(*LUNA), 9, "#ffe8eef5", "Luna"))
cuerpos.append(astro("Sol", sol_pos, 11, "#ffffc35c", "Sol"))
cardinal = "".join(f'''
      <PartText name="c{t}" x="{int(CX + (R - 16) * math.sin(math.radians(a))) - 15}" y="{int(CY - (R - 16) * math.cos(math.radians(a))) - 12}" width="30" height="24">
        <Text align="CENTER"><Font family="SYNC_TO_DEVICE" size="18" weight="BOLD" color="{'#ffff6b6b' if t == 'N' else '#ff9fb4c3'}">{t}</Font></Text>
      </PartText>''' for t, a in [("N", 0), ("E", 90), ("S", 180), ("O", 270)])
fondo = f'''    <Group name="cielo" x="0" y="0" width="450" height="450">
      <Variant mode="AMBIENT" target="alpha" value="90" />
      <PartDraw name="noche" x="{CX - R}" y="{CY - R}" width="{2 * R}" height="{2 * R}">
        <Ellipse x="0" y="0" width="{2 * R}" height="{2 * R}"><Fill color="#ff08101f" /><Stroke color="#ff1f3550" thickness="2" /></Ellipse>
      </PartDraw>
      <PartDraw name="dia" x="{CX - R}" y="{CY - R}" width="{2 * R}" height="{2 * R}">
        <Transform target="alpha" value="255 * {dia}" />
        <Ellipse x="0" y="0" width="{2 * R}" height="{2 * R}"><Fill color="#ff17446f" /></Ellipse>
      </PartDraw>
      <PartDraw name="anillos" x="{CX - R}" y="{CY - R}" width="{2 * R}" height="{2 * R}">
        <Ellipse x="{R - int(R * 0.866)}" y="{R - int(R * 0.866)}" width="{2 * int(R * 0.866)}" height="{2 * int(R * 0.866)}"><Stroke color="#441f3550" thickness="1" /></Ellipse>
        <Ellipse x="{R // 2}" y="{R // 2}" width="{R}" height="{R}"><Stroke color="#441f3550" thickness="1" /></Ellipse>
      </PartDraw>{cardinal}
{chr(10).join(cuerpos)}
    </Group>'''
def texto(name, x, y, w, h, size, color, cont, weight="SEMI_BOLD"):
    return f'''    <PartText name="{name}" x="{x}" y="{y}" width="{w}" height="{h}">
      <Text align="CENTER" ellipsis="TRUE"><Font family="SYNC_TO_DEVICE" size="{size}" weight="{weight}" color="{color}">{cont}</Font></Text>
    </PartText>'''
def tpl(fmt, *e): return "<Template>" + fmt + "".join(f'<Parameter expression="{x}" />' for x in e) + "</Template>"
linea = f'''    <ComplicationSlot slotId="1" name="@string/slot_linea" displayName="@string/slot_linea" x="90" y="102" width="270" height="22" supportedTypes="LONG_TEXT EMPTY" isCustomizable="FALSE">
      <DefaultProviderPolicy defaultSystemProvider="EMPTY" defaultSystemProviderType="EMPTY" primaryProvider="{PKG}CieloTextoComplicacion" primaryProviderType="LONG_TEXT" />
      <BoundingBox x="0" y="0" width="270" height="22" />
      <Variant mode="AMBIENT" target="alpha" value="0" />
      <Complication type="LONG_TEXT">
{texto("solLuna", 0, 0, 270, 22, 13, "#ffc9d6df", tpl("%s", "[COMPLICATION.TEXT]"), "MEDIUM")}
      </Complication>
      <Complication type="EMPTY" />
    </ComplicationSlot>'''
# Tocar el mapa abre la Brújula de astros (donde el mapa gira con el reloj).
toque = f'''    <Group name="toque" x="0" y="0" width="450" height="450">
      <Launch target="{PKG}BrujulaActivity" />
    </Group>'''
xml = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por wear-os/esfera_cielo.py: no editar a mano. -->
<WatchFace width="450" height="450">
  <Metadata key="CLOCK_TYPE" value="DIGITAL" />
  <Metadata key="PREVIEW_TIME" value="22:00:00" />
  <Scene backgroundColor="#ff000000">
{fondo}
{toque}
{texto("hora", 125, 36, 200, 50, 40, "#fff2f6f8", tpl("%s:%s", "[HOUR_0_23_Z]", "[MINUTE_Z]"), "BLACK")}
{texto("fecha", 140, 82, 170, 20, 13, "#ff7cc4ec", "<Upper>" + tpl("%s %s %s", "[DAY_OF_WEEK_S]", "[DAY]", "[MONTH_S]") + "</Upper>", "BOLD")}
{linea}
  </Scene>
</WatchFace>
'''
open("esfera-cielo/src/main/res/raw/watchface.xml", "w").write(xml)
PRUEBA = {"Sol": sol_pos, "Luna": posicion(*LUNA), **{p[0]: planeta(*p[1:6]) for p in PLANETAS},
          **{e[0]: posicion(*estrella(e[1], e[2])) for e in ESTRELLAS}}
print("ok", len(xml))
