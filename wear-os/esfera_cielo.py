# Genera la esfera Cielo (Watch Face Format v1). Uso: python3 esfera_cielo.py  (desde wear-os/)
# El mapa lo dibuja la app Chaparrón del reloj (CieloComplicacion) y llega como PHOTO_IMAGE.
PKG = "ar.garuafinito.reloj/ar.garuafinito.reloj."
def texto(name, x, y, w, h, size, color, cont, weight="SEMI_BOLD"):
    return f'''    <PartText name="{name}" x="{x}" y="{y}" width="{w}" height="{h}">
      <Text align="CENTER" ellipsis="TRUE"><Font family="SYNC_TO_DEVICE" size="{size}" weight="{weight}" color="{color}">{cont}</Font></Text>
    </PartText>'''
def tpl(fmt, *e): return "<Template>" + fmt + "".join(f'<Parameter expression="{x}" />' for x in e) + "</Template>"
def slot(sid, name, x, y, w, h, tipo, prov, cont, amb, extra_tipos="", extra=""):
    return f'''    <ComplicationSlot slotId="{sid}" name="{name}" displayName="{name}" x="{x}" y="{y}" width="{w}" height="{h}" supportedTypes="{tipo}{extra_tipos} EMPTY" isCustomizable="FALSE">
      <DefaultProviderPolicy defaultSystemProvider="EMPTY" defaultSystemProviderType="EMPTY" primaryProvider="{PKG}{prov}" primaryProviderType="{tipo}" />
      <BoundingBox x="0" y="0" width="{w}" height="{h}" />
      <Variant mode="AMBIENT" target="alpha" value="{amb}" />
      <Complication type="{tipo}">
{cont}
      </Complication>{extra}
      <Complication type="EMPTY" />
    </ComplicationSlot>'''
mapa = slot(0, "@string/slot_mapa", 0, 0, 450, 450, "PHOTO_IMAGE", "CieloComplicacion",
            '        <PartImage name="mapa" x="0" y="0" width="450" height="450"><Image resource="[COMPLICATION.PHOTO_IMAGE]" /></PartImage>', 70,
            " SMALL_IMAGE", '\n      <Complication type="SMALL_IMAGE">\n        <PartImage name="mapaChico" x="0" y="0" width="450" height="450"><Image resource="[COMPLICATION.SMALL_IMAGE]" /></PartImage>\n      </Complication>')
linea = slot(1, "@string/slot_linea", 60, 266, 330, 28, "LONG_TEXT", "CieloTextoComplicacion",
             texto("solLuna", 0, 0, 330, 28, 15, "#ffc9d6df", tpl("%s", "[COMPLICATION.TEXT]"), "MEDIUM"), 0)
xml = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por wear-os/esfera_cielo.py: no editar a mano. -->
<WatchFace width="450" height="450">
  <Metadata key="CLOCK_TYPE" value="DIGITAL" />
  <Metadata key="PREVIEW_TIME" value="19:40:00" />
  <Scene backgroundColor="#ff000000">
{mapa}
{texto("fecha", 100, 156, 250, 26, 17, "#ff7cc4ec", "<Upper>" + tpl("%s %s %s", "[DAY_OF_WEEK_S]", "[DAY]", "[MONTH_S]") + "</Upper>", "BOLD")}
{texto("hora", 40, 178, 370, 90, 80, "#fff2f6f8", tpl("%s:%s", "[HOUR_0_23_Z]", "[MINUTE_Z]"), "BLACK")}
{linea}
  </Scene>
</WatchFace>
'''
open("esfera-cielo/src/main/res/raw/watchface.xml", "w").write(xml)
print("ok")
