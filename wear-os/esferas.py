# Genera las dos esferas (Watch Face Format v1) de Chaparrón.
import sys
PKG="ar.garuafinito.reloj/ar.garuafinito.reloj."
TEMAS=[("celeste","@string/color_celeste","#ff7cc4ec #ff12324a #ff0e2a3a"),
       ("atardecer","@string/color_atardecer","#ffffb070 #ff3a2412 #ff2e1d10"),
       ("menta","@string/color_menta","#ff7fe0b4 #ff0f3326 #ff0c2a1f"),
       ("lila","@string/color_lila","#ffc9a2ff #ff2a1f45 #ff221a38"),
       ("rosa","@string/color_rosa","#ffff8fa8 #ff3d1824 #ff33141e")]
ACC="[CONFIGURATION.themeColor.0]"; P1="[CONFIGURATION.themeColor.1]"; P2="[CONFIGURATION.themeColor.2]"
INK="#fff2f6f8"; SOFT="#ff9fb4c3"; FAINT="#ff1c2a33"
def config(extra):
    opts="\n".join(f'      <ColorOption id="{i}" displayName="{n}" colors="{c}" />' for i,n,c in TEMAS)
    return f'''  <UserConfigurations>
    <ColorConfiguration id="themeColor" displayName="@string/cfg_color" defaultValue="celeste">
{opts}
    </ColorConfiguration>
{extra}
  </UserConfigurations>'''
def boolcfg(id_,name):
    return f'''    <BooleanConfiguration id="{id_}" displayName="{name}" defaultValue="TRUE" />'''
def slot(sid,name,x,y,w,h,types,prov,ptype,content,fallback=("EMPTY","EMPTY")):
    pp=f'\n          primaryProvider="{PKG}{prov}" primaryProviderType="{ptype}"' if prov else ""
    return f'''    <ComplicationSlot slotId="{sid}" name="{name}" displayName="{name}"
        x="{x}" y="{y}" width="{w}" height="{h}" supportedTypes="{types}">
      <DefaultProviderPolicy defaultSystemProvider="{fallback[0]}" defaultSystemProviderType="{fallback[1]}"{pp} />
      <BoundingRoundBox x="0" y="0" width="{w}" height="{h}" cornerRadius="{min(h//2,24)}" />
      <Variant mode="AMBIENT" target="alpha" value="150" />
{content}
      <Complication type="EMPTY" />
    </ComplicationSlot>'''
def pildora(w,h,bg,big=26,small=15,icon=True,align="CENTER",tx=None):
    tx = tx if tx is not None else (40 if icon else 8)
    ic=f'''        <PartImage name="ico" x="14" y="{(h-24)//2}" width="24" height="24" tintColor="{ACC}">
          <Image resource="[COMPLICATION.MONOCHROMATIC_IMAGE]" />
        </PartImage>
''' if icon else ""
    return f'''      <Complication type="SHORT_TEXT">
        <PartDraw name="fondo" x="0" y="0" width="{w}" height="{h}">
          <RoundRectangle x="0" y="0" width="{w}" height="{h}" cornerRadiusX="{min(h//2,24)}" cornerRadiusY="{min(h//2,24)}">
            <Fill color="{bg}" />
          </RoundRectangle>
        </PartDraw>
{ic}        <PartText name="texto" x="{tx}" y="2" width="{w-tx-6}" height="{h-4}">
          <Text align="{align}" ellipsis="TRUE">
            <Font family="SYNC_TO_DEVICE" size="{big}" weight="BOLD" color="{INK}">
              <Template>%s<Parameter expression="[COMPLICATION.TEXT]" /></Template>
            </Font>
            <Font family="SYNC_TO_DEVICE" size="{small}" weight="NORMAL" color="{SOFT}">
              <Template> %s<Parameter expression="[COMPLICATION.TITLE]" /></Template>
            </Font>
          </Text>
        </PartText>
      </Complication>'''
def linea(w,h,size=19):
    return f'''      <Complication type="LONG_TEXT">
        <PartText name="largo" x="0" y="0" width="{w}" height="{h}">
          <Text align="CENTER" ellipsis="TRUE">
            <Font family="SYNC_TO_DEVICE" size="{size}" weight="MEDIUM" color="{INK}">
              <Template>%s<Parameter expression="[COMPLICATION.TEXT]" /></Template>
            </Font>
          </Text>
        </PartText>
      </Complication>
      <Complication type="SHORT_TEXT">
        <PartText name="corto" x="0" y="0" width="{w}" height="{h}">
          <Text align="CENTER" ellipsis="TRUE">
            <Font family="SYNC_TO_DEVICE" size="{size}" weight="MEDIUM" color="{INK}">
              <Template>%s %s<Parameter expression="[COMPLICATION.TITLE]" /><Parameter expression="[COMPLICATION.TEXT]" /></Template>
            </Font>
          </Text>
        </PartText>
      </Complication>'''
def text(name,x,y,w,h,size,weight,color,tmpl,params,align="CENTER",upper=False,suffix=""):
    if not params:
        return f'''      <PartText name="{name}" x="{x}" y="{y}" width="{w}" height="{h}">
        <Text align="{align}"><Font family="SYNC_TO_DEVICE" size="{size}" weight="{weight}" color="{color}">{tmpl}</Font></Text>
      </PartText>'''
    ps="".join(f'<Parameter expression="{p}" />' for p in params)
    t=f"<Template>{tmpl}{ps}</Template>"
    if upper: t=f"<Upper>{t}</Upper>"
    return f'''      <PartText name="{name}" x="{x}" y="{y}" width="{w}" height="{h}">
        <Text align="{align}">
          <Font family="SYNC_TO_DEVICE" size="{size}" weight="{weight}" color="{color}">{t}{suffix}</Font>
        </Text>
      </PartText>'''
def bateria(x,y):
    return f'''      <PartDraw name="pila" x="0" y="0" width="450" height="450">
        <RoundRectangle x="{x}" y="{y}" width="28" height="14" cornerRadiusX="3" cornerRadiusY="3">
          <Stroke color="{SOFT}" thickness="2" />
        </RoundRectangle>
        <RoundRectangle x="{x+29}" y="{y+4}" width="3" height="6" cornerRadiusX="1" cornerRadiusY="1">
          <Fill color="{SOFT}" />
        </RoundRectangle>
        <RoundRectangle x="{x+3}" y="{y+3}" width="22" height="8" cornerRadiusX="1" cornerRadiusY="1">
          <Transform target="width" value="clamp(22 * [BATTERY_PERCENT] / 100, 1, 22)" />
          <Fill color="#ff4fd18b" />
        </RoundRectangle>
      </PartDraw>
{text("bateriaTexto",x+36,y-8,64,30,18,"SEMI_BOLD",INK,"%s",["[BATTERY_PERCENT]"],"START",suffix="%")}'''
def corazon(x,y,size=18):
    return f'''      <PartImage name="corazon" x="{x}" y="{y}" width="{size}" height="{size}">
        <Image resource="corazon" />
      </PartImage>'''
def pulso(x,y,w,size=18):
    # Sin lectura el reloj da 0: se muestra "--".
    return f'''      <Condition>
        <Expressions>
          <Expression name="sinPulso"><![CDATA[[HEART_RATE] <= 0]]></Expression>
        </Expressions>
        <Compare expression="sinPulso">
{text("pulsoNada",x,y,w,30,size,"SEMI_BOLD",INK,"--",[],"START")}
        </Compare>
        <Default>
{text("pulso",x,y,w,30,size,"SEMI_BOLD",INK,"%s",["[HEART_RATE]"],"START")}
        </Default>
      </Condition>'''
def arco(cx,cy,r,a1,a2,expr,color,th=10):
    return f'''        <Arc centerX="{cx}" centerY="{cy}" width="{2*r}" height="{2*r}" startAngle="{a1}" endAngle="{a2}">
          <Stroke color="{FAINT}" thickness="{th}" cap="ROUND" />
        </Arc>
        <Arc centerX="{cx}" centerY="{cy}" width="{2*r}" height="{2*r}" startAngle="{a1}" endAngle="{a1+0.1}">
          <Transform target="endAngle" value="{a1}+0.1 + {(a2-a1)/100:.4f} * {expr}" />
          <Stroke color="{color}" thickness="{th}" cap="ROUND" />
        </Arc>'''
def doc(body,cfg):
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Generado por wear-os/esferas.py: no editar a mano. -->
<WatchFace width="450" height="450">
  <Metadata key="CLOCK_TYPE" value="DIGITAL" />
  <Metadata key="PREVIEW_TIME" value="19:40:00" />
{cfg}
  <Scene backgroundColor="#ff000000">
{body}
  </Scene>
</WatchFace>
'''
PASOS="clamp([STEP_PERCENT], 0, 100)"
HORA=("%s:%s",["[HOUR_0_23_Z]","[MINUTE_Z]"])
FECHA=("%s %s %s",["[DAY_OF_WEEK_S]","[DAY]","[MONTH_S]"])
# ---------- Diseño clásico
a_cfg=config(boolcfg("arcoPasos","@string/cfg_pasos")+"\n"+boolcfg("pulsaciones","@string/cfg_pulso"))
a_body=f'''    <BooleanConfiguration id="arcoPasos">
      <BooleanOption id="TRUE">
        <Group name="pasos" x="0" y="0" width="450" height="450">
          <Variant mode="AMBIENT" target="alpha" value="0" />
          <PartDraw name="arco" x="0" y="0" width="450" height="450">
{arco(225,225,206,-65,65,PASOS,ACC)}
          </PartDraw>
{text("pasosTexto",95,38,260,30,18,"BOLD",INK,"%s / %s",["[STEP_COUNT]","[STEP_GOAL]"])}
        </Group>
      </BooleanOption>
    </BooleanConfiguration>
{text("fecha",75,88,300,32,22,"SEMI_BOLD",ACC,*FECHA,upper=True)}
{text("hora",10,116,430,142,128,"BLACK",INK,*HORA)}
{slot(0,"@string/slot_izq",39,262,180,48,"SHORT_TEXT EMPTY","TempComplicacion","SHORT_TEXT",pildora(180,48,P1))}
{slot(1,"@string/slot_der",231,262,180,48,"SHORT_TEXT EMPTY","LluviaOMaxMinComplicacion","SHORT_TEXT",pildora(180,48,P2))}
{slot(2,"@string/slot_linea",45,322,360,34,"LONG_TEXT SHORT_TEXT EMPTY","ExtraComplicacion","LONG_TEXT",linea(360,34))}
    <Group name="abajo" x="0" y="0" width="450" height="450">
      <Variant mode="AMBIENT" target="alpha" value="0" />
      <BooleanConfiguration id="pulsaciones">
        <BooleanOption id="TRUE">
          <Group name="conPulso" x="0" y="0" width="450" height="450">
      {corazon(146,388)}
      {pulso(168,382,50)}
      {bateria(222,390)}
          </Group>
        </BooleanOption>
        <BooleanOption id="FALSE">
          <Group name="sinPulsoGrupo" x="0" y="0" width="450" height="450">
      {bateria(186,390)}
          </Group>
        </BooleanOption>
      </BooleanConfiguration>
    </Group>'''
# ---------- Diseño columna
b_cfg=config(boolcfg("pulsaciones","@string/cfg_pulso"))
rows=[(0,"@string/slot_fila1","TempComplicacion",None),
      (1,"@string/slot_fila2","LluviaOMaxMinComplicacion",None),
      (2,"@string/slot_fila4",None,("STEP_COUNT","SHORT_TEXT"))]
ys={0:122,1:170,2:266}
b_slots="\n".join(slot(i,n,226,ys[i],136,42,"SHORT_TEXT EMPTY",p,"SHORT_TEXT",pildora(136,42,"#ff0c1820",big=21,small=13,align="START",tx=44),fb or ("EMPTY","EMPTY")) for i,n,p,fb in rows)
b_body=f'''    <Group name="arcos" x="0" y="0" width="450" height="450">
      <Variant mode="AMBIENT" target="alpha" value="0" />
      <PartDraw name="arcosBorde" x="0" y="0" width="450" height="450">
{arco(225,225,212,200,340,PASOS,ACC,8)}
{arco(225,225,212,20,160,"[BATTERY_PERCENT]","#ff4fd18b",8)}
      </PartDraw>
    </Group>
{text("horas",60,104,170,104,104,"BLACK",INK,"%s",["[HOUR_0_23_Z]"],"START")}
{text("minutos",60,200,170,104,104,"BLACK",ACC,"%s",["[MINUTE_Z]"],"START")}
{text("fecha",66,312,170,30,19,"SEMI_BOLD",SOFT,*FECHA,align="START",upper=True)}
{b_slots}
    <BooleanConfiguration id="pulsaciones">
      <BooleanOption id="TRUE">
        <Group name="filaPulso" x="226" y="218" width="136" height="42">
          <Variant mode="AMBIENT" target="alpha" value="150" />
          <PartDraw name="fondoPulso" x="0" y="0" width="136" height="42">
            <RoundRectangle x="0" y="0" width="136" height="42" cornerRadiusX="21" cornerRadiusY="21">
              <Fill color="#ff0c1820" />
            </RoundRectangle>
          </PartDraw>
          <PartImage name="corazon" x="14" y="12" width="20" height="18">
            <Image resource="corazon" />
          </PartImage>
          <Condition>
            <Expressions>
              <Expression name="sinPulso"><![CDATA[[HEART_RATE] <= 0]]></Expression>
            </Expressions>
            <Compare expression="sinPulso">
              <PartText name="pulsoNada" x="44" y="2" width="86" height="38">
                <Text align="START"><Font family="SYNC_TO_DEVICE" size="21" weight="BOLD" color="{INK}">--</Font></Text>
              </PartText>
            </Compare>
            <Default>
              <PartText name="pulso" x="44" y="2" width="86" height="38">
                <Text align="START">
                  <Font family="SYNC_TO_DEVICE" size="21" weight="BOLD" color="{INK}"><Template>%s<Parameter expression="[HEART_RATE]" /></Template></Font>
                  <Font family="SYNC_TO_DEVICE" size="13" weight="NORMAL" color="{SOFT}"> ppm</Font>
                </Text>
              </PartText>
            </Default>
          </Condition>
        </Group>
      </BooleanOption>
    </BooleanConfiguration>
{slot(3,"@string/slot_linea",222,318,150,28,"LONG_TEXT SHORT_TEXT EMPTY","ExtraCortaComplicacion","LONG_TEXT",linea(150,28,15))}'''
out=sys.argv[1]
open(out+"/esfera-clasica/src/main/res/raw/watchface.xml","w").write(doc(a_body,a_cfg))
open(out+"/esfera-columna/src/main/res/raw/watchface.xml","w").write(doc(b_body,b_cfg))
