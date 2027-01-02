# Genera las imágenes y animaciones (WebP animado) de la esfera Pluviómetro.
# Uso: python3 recursos_pluvio.py  (desde wear-os/)
import math, random
from PIL import Image, ImageDraw, ImageFilter
S = 450
OUT = "esfera-pluviometro/src/main/res/drawable-nodpi/"
def nuevo(w=S, h=S): return Image.new("RGBA", (w, h), (0, 0, 0, 0))
def guardar_anim(nombre, frames, ms=70, lossless=True):
    frames[0].save(OUT + nombre + ".webp", save_all=True, append_images=frames[1:], duration=ms,
                   loop=0, lossless=lossless, quality=70, method=6)
def degradado(c1, c2, w=S, h=S, radial=None):
    im = Image.new("RGBA", (w, h)); px = im.load()
    for y in range(h):
        for x in range(w):
            if radial:
                cx, cy, r = radial; t = min(math.hypot(x - cx, y - cy) / r, 1)
            else:
                t = y / (h - 1)
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(4))
    return im
def multi(stops, w=S, h=S, abajo_arriba=False):
    im = Image.new("RGBA", (w, h)); d = ImageDraw.Draw(im)
    for y in range(h):
        t = 1 - y / (h - 1) if abajo_arriba else y / (h - 1)
        for i in range(len(stops) - 1):
            (t0, c0), (t1, c1) = stops[i], stops[i + 1]
            if t0 <= t <= t1:
                f = (t - t0) / (t1 - t0 or 1)
                d.line([(0, y), (w, y)], fill=tuple(int(c0[k] + (c1[k] - c0[k]) * f) for k in range(4)))
                break
    return im
N = 16
# ---------- lluvia
def gotas(n, seed, dx=-5, largo=16, col=(124, 196, 236, 150)):
    random.seed(seed); g = [(random.randint(20, 470), random.randint(0, S)) for _ in range(n)]
    fr = []
    for f in range(N):
        im = nuevo(); d = ImageDraw.Draw(im)
        for x, y in g:
            yy = (y + f * S / N) % S; xx = x + dx * (yy / largo) * 0.6 - (0 if dx > -6 else 60)
            d.line([(xx, yy), (xx + dx, yy + largo)], fill=col, width=2)
        fr.append(im)
    return fr
guardar_anim("lluvia", gotas(46, 1))
# ---------- viento
def viento_frames(n_lineas=8, hojas=True, alfa=110, seed=3):
    random.seed(seed)
    lin = [(random.randint(0, S), random.randint(60, 400), random.randint(110, 200)) for _ in range(n_lineas)]
    hj = [(random.randint(0, S), random.randint(80, 380), random.randint(0, 180)) for _ in range(6)]
    fr = []
    for f in range(N):
        im = nuevo(); d = ImageDraw.Draw(im); off = f * (S + 200) / N
        for x, y, l in lin:
            xx = (x + off) % (S + 200) - 200
            pts = [(xx + t, y - 10 * math.sin(t / l * math.pi * 1.5)) for t in range(0, l, 6)]
            d.line(pts, fill=(221, 239, 255, alfa), width=3)
        if hojas:
            for x, y, a in hj:
                xx = (x + off * 1.3) % (S + 40) - 20; yy = y + 14 * math.sin((f / N) * 2 * math.pi + a)
                hoja = nuevo(20, 10); ImageDraw.Draw(hoja).ellipse([0, 0, 19, 9], fill=(127, 191, 90, 200))
                hoja = hoja.rotate(a + f * 22, expand=True); im.alpha_composite(hoja, (int(xx), int(yy)))
        fr.append(im)
    return fr
guardar_anim("viento", viento_frames())
lv = [a.copy() for a in gotas(40, 2, dx=-16, largo=14)]
for a, b in zip(lv, viento_frames(4, False, 80, 7)): a.alpha_composite(b)
guardar_anim("lluvia_viento", lv)
# ---------- calor
multi([(0, (0, 0, 0, 255)), (0.45, (0, 0, 0, 255)), (0.75, (110, 25, 6, 255)), (1, (255, 90, 31, 255))]).save(OUT + "fondo_calor.png")
fr = []
for f in range(N):
    im = nuevo(); d = ImageDraw.Draw(im)
    for i, x in enumerate(range(40, 430, 44)):
        pts = [(x + 9 * math.sin((y + f * 20 + i * 30) / 26), y) for y in range(450, 200, -6)]
        d.line(pts, fill=(255, 176, 112, 70), width=3)
    fr.append(im)
guardar_anim("calor", fr, 90)
# ---------- frío
fondo = multi([(0, (159, 219, 255, 255)), (0.35, (20, 69, 110, 255)), (0.7, (0, 0, 0, 255)), (1, (0, 0, 0, 255))])
d = ImageDraw.Draw(fondo)
d.polygon([(0, 0), (450, 0), (450, 34)] + [(x, 34 + (0 if i % 2 else 18)) for i, x in enumerate(range(450, -1, -25))] + [(0, 34)], fill=(223, 243, 255, 220))
fondo.save(OUT + "fondo_frio.png")
random.seed(9); cop = [(random.randint(20, 430), random.randint(0, S), random.choice([3, 4, 6])) for _ in range(30)]
fr = []
for f in range(20):
    im = nuevo(); d = ImageDraw.Draw(im)
    for x, y, r in cop:
        yy = (y + f * S / 20) % S; xx = x + 6 * math.sin((yy + x) / 40)
        for a in range(0, 360, 60):
            d.line([(xx, yy), (xx + r * math.cos(math.radians(a)), yy + r * math.sin(math.radians(a)))], fill=(230, 246, 255, 190), width=2)
    fr.append(im)
guardar_anim("frio", fr, 110)
# ---------- niebla
fr = []
for f in range(20):
    im = nuevo(); d = ImageDraw.Draw(im)
    for i, y in enumerate([80, 160, 240, 320, 400]):
        cx = (i * 90 + f * (S / 20) * (1 if i % 2 else -1)) % (S + 300) - 150
        for k in (-1, 0, 1):
            d.ellipse([cx + k * (S + 300) - 260, y - 34, cx + k * (S + 300) + 260, y + 34], fill=(201, 211, 218, 60))
    fr.append(im.filter(ImageFilter.GaussianBlur(14)))
guardar_anim("niebla", fr, 150, lossless=False)
# ---------- tormenta
fondo = multi([(0, (43, 47, 69, 255)), (0.6, (10, 11, 20, 255)), (1, (0, 0, 0, 255))])
d = ImageDraw.Draw(fondo)
for cx, cy, rx, ry, c in [(150, 40, 150, 55, (58, 63, 88, 255)), (330, 30, 160, 48, (69, 75, 102, 255)), (230, 70, 130, 36, (52, 56, 80, 255))]:
    d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=c)
fondo.save(OUT + "fondo_tormenta.png")
fr = []
rayo = [(392, 40), (366, 110), (386, 110), (360, 180), (412, 92), (390, 92), (410, 40)]
for f in range(24):
    im = nuevo(); d = ImageDraw.Draw(im)
    if f in (3, 4, 7):
        d.rectangle([0, 0, S, S], fill=(201, 216, 255, 40 if f != 4 else 70))
        d.polygon(rayo, fill=(255, 246, 200, 235))
    fr.append(im)
guardar_anim("rayo", fr, 90)
# ---------- atardecer
fondo = multi([(0, (0, 0, 0, 255)), (0.3, (59, 42, 110, 255)), (0.65, (194, 65, 122, 255)), (1, (255, 138, 61, 255))])
d = ImageDraw.Draw(fondo); d.ellipse([165, 380, 285, 500], fill=(255, 195, 92, 255))
d.polygon([(0, 410), (70, 380), (130, 400), (200, 370), (270, 395), (340, 372), (450, 400), (450, 450), (0, 450)], fill=(20, 10, 30, 255))
fondo.save(OUT + "fondo_atardecer.png")
# ---------- noche: estrellas que titilan
random.seed(5); est = [(random.randint(20, 430), random.randint(20, 430), random.choice([1, 1, 1.5, 2]), random.random() * 6.28) for _ in range(80)]
def estrellas(f, n):
    im = nuevo(); d = ImageDraw.Draw(im)
    for x, y, r, ph in est:
        a = int(110 + 120 * (0.5 + 0.5 * math.sin(ph + f / n * 6.28)))
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 255, 255, a))
    return im
guardar_anim("noche", [estrellas(f, 12) for f in range(12)], 160)
Image.new("RGBA", (S, S), (2, 6, 21, 255)).save(OUT + "fondo_noche.png")
# luna: 8 fases, vista desde el hemisferio sur (creciente iluminada a la izquierda)
for k in range(8):
    R = 22; im = nuevo(60, 60); px = im.load(); fase = k / 8.0  # 0 nueva, .5 llena
    for y in range(60):
        for x in range(60):
            dx, dy = (x - 30) / R, (y - 30) / R
            if dx * dx + dy * dy > 1: continue
            w = math.sqrt(1 - dy * dy); c = math.cos(fase * 2 * math.pi) * w
            luz = dx < -c if fase <= 0.5 else dx > c
            px[x, y] = (232, 238, 245, 255) if luz else (40, 46, 60, 255)
    im.save(OUT + f"luna_{k}.png")
# ---------- estrellas fugaces
fr = []
fug = [(330, 20, 0), (420, 90, 9), (200, 40, 16)]
for f in range(28):
    im = nuevo(); d = ImageDraw.Draw(im)
    for x0, y0, t0 in fug:
        t = f - t0
        if 0 <= t < 8:
            x, y = x0 - t * 26, y0 + t * 15
            for k in range(10):
                a = int(230 * (1 - k / 10))
                d.line([(x + k * 9, y - k * 5.2), (x + (k + 1) * 9, y - (k + 1) * 5.2)], fill=(255, 255, 255, a), width=3)
            d.ellipse([x - 3, y - 3, x + 3, y + 3], fill=(255, 255, 255, 255))
    fr.append(im)
guardar_anim("fugaces", fr, 80)
# ---------- agua
multi([(0, (79, 179, 240, 255)), (1, (11, 61, 110, 255))], S, S).save(OUT + "agua.png")
fr = []
for f in range(N):
    im = nuevo(S, 40); d = ImageDraw.Draw(im); ph = f / N * 2 * math.pi
    pts = [(x, 22 + 7 * math.sin(x / 450 * 4 * math.pi + ph)) for x in range(0, S + 6, 6)]
    d.polygon(pts + [(S, 40), (0, 40)], fill=(79, 179, 240, 255))
    d.line([(x, y + 9) for x, y in pts], fill=(159, 219, 255, 110), width=2)
    fr.append(im)
guardar_anim("ola", fr, 90)
# brillo del récord
random.seed(11); br = [(random.randint(60, 390), random.randint(200, 420), random.random() * 6.28) for _ in range(9)]
def chispa(d, x, y, r, a, col=(232, 248, 255)):
    d.polygon([(x, y - r), (x + r * .25, y - r * .25), (x + r, y), (x + r * .25, y + r * .25), (x, y + r), (x - r * .25, y + r * .25), (x - r, y), (x - r * .25, y - r * .25)], fill=col + (a,))
fr = []
for f in range(12):
    im = nuevo(); d = ImageDraw.Draw(im)
    for x, y, ph in br:
        s = 0.5 + 0.5 * math.sin(ph + f / 12 * 6.28); chispa(d, x, y, 4 + 6 * s, int(255 * s))
    fr.append(im)
guardar_anim("brillo", fr, 100)
# meta de pasos: chispas sobre el arco izquierdo
fr = []
for f in range(14):
    im = nuevo(); d = ImageDraw.Draw(im)
    for i, a in enumerate(range(212, 330, 14)):
        s = max(0, math.sin((f / 14) * 6.28 - i * 0.7))
        x = 225 + 212 * math.sin(math.radians(a)); y = 225 - 212 * math.cos(math.radians(a))
        chispa(d, x + 18 * math.sin(math.radians(a + 90)) * 0, y, 3 + 8 * s, int(255 * s), (255, 208, 138))
    fr.append(im)
guardar_anim("meta", fr, 80)
print("listo")
