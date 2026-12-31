# Junta as fotos de imagens/ (e as do ensaio anterior, para comparar) em pranchas. Uso: python3 ensaio-vf1-grao/prancha.py
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
D = Path(__file__).parent; I = D / 'imagens'; V = D.parent / 'ensaio-vf1-chama' / 'imagens'
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def prancha(saida, itens, larg=720):
    alt = larg * 1560 // 720; f = ImageFont.truetype(F, 26 if larg > 600 else 21); m = 10; topo = 46
    p = Image.new('RGB', (len(itens) * (larg + m) + m, alt + topo + m), (24, 26, 28)); d = ImageDraw.Draw(p)
    for k, (arq, leg) in enumerate(itens):
        x = m + k * (larg + m); a = Image.open((V if arq.startswith('v:') else I) / f"{arq.removeprefix('v:')}.jpg")
        p.paste(a if a.width == larg else a.resize((larg, alt), Image.LANCZOS), (x, topo)); d.text((x + 4, 9), leg, font=f, fill=(240, 240, 235))
    p.save(D / f'{saida}.jpg', quality=90)
prancha('1-incendio-dia', [('v:1-dia', 'ANTES: tiras'), ('1-dia', 'AGORA'), ('1-dia-perto', 'AGORA, de perto')])
prancha('2-incendio-noite', [('v:2-noite', 'ANTES: tiras'), ('2-noite', 'AGORA'), ('2-noite-perto', 'AGORA, de perto')])
prancha('3-formas', [('3-foco', 'um foco sozinho'), ('3-cordao', 'um cordão'), ('3-morrendo-1', 'começa a morrer'), ('3-morrendo-2', 'quase apagado')])
prancha('4-fumaca', [('v:1-fumaca', 'ANTES'), ('1-fumaca', 'AGORA'), ('3-cordao', 'AGORA, sobre o cordão')])
prancha('5-queimada', [('v:4-queimada-1', 'ANTES'), ('4-queimada-1', 'AGORA: fresca'), ('4-queimada-1-perto', 'fresca, de perto')])
prancha('5-queimada-ao-verde', [('4-queimada-1', '1: fresca'), ('4-queimada-2', '2: a cinza some'), ('4-queimada-3', '3: rareia, brotos'), ('4-queimada-4', '4: quase verde')])
prancha('6-poeira', [('v:3-poeira-seco', 'ANTES'), ('5-poeira', 'AGORA'), ('5-poeira-perto', 'AGORA, de perto')])
prancha('7-volume', [('7-cima', 'o cordão visto de cima'), ('7-lado', 'de lado, câmera baixa'), ('7-virada', 'câmera virada')])
prancha('9-peso', [('1-dia-perto', 'cheia: 4,8 mil grumos'), ('1-dia-perto-leve', 'leve: 2,7 mil, menos da metade da pintura'), ('1-dia-perto-graudo', 'grumo graúdo: 2,2 mil')])
