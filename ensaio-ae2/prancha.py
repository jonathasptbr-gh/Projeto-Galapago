# Junta imagens lado a lado com legenda. Uso: python3 -I prancha.py saida.jpg LARGURA "título" rot1=arq1 rot2=arq2 / "título 2" ...
import sys
from PIL import Image, ImageDraw, ImageFont
saida, larg = sys.argv[1], int(sys.argv[2])
FONTE = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
linhas, atual = [], None
for a in sys.argv[3:]:
    if a == '/': atual = None; continue
    if atual is None: atual = [a, []]; linhas.append(atual)
    else: atual[1].append(a.split('=', 1))
fb, fs = ImageFont.truetype(FONTE, larg // 27), ImageFont.truetype(FONTE, larg // 36)
blocos = []
for titulo, ims in linhas:
    g = 8; w = (larg - g * (len(ims) + 1)) // len(ims)
    im = [Image.open(f).convert('RGB') for _, f in ims]
    im = [i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in im]
    ht = fb.size + 22 if titulo else 0; h = max(i.height for i in im)
    b = Image.new('RGB', (larg, ht + h + g), '#14201a'); d = ImageDraw.Draw(b)
    if titulo: d.text((g + 6, 8), titulo, font=fb, fill='#f3efdc')
    for k, (rot, _) in enumerate(ims):
        x = g + k * (w + g); b.paste(im[k], (x, ht))
        if rot:
            l, t, r, bt = d.textbbox((0, 0), rot, font=fs)
            d.rounded_rectangle((x + 10, ht + 10, x + 30 + r - l, ht + 24 + bt), 10, fill='#14201a'); d.text((x + 20, ht + 14), rot, font=fs, fill='#ffd86b' if k else '#ffffff')
    blocos.append(b)
t = Image.new('RGB', (larg, sum(b.height for b in blocos)), '#14201a'); y = 0
for b in blocos: t.paste(b, (0, y)); y += b.height
t.save(saida, quality=88)
