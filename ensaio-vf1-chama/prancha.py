# Junta as fotos de imagens/ (e as do primeiro ensaio, para comparar) em pranchas. Uso: python3 ensaio-vf1-chama/prancha.py
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
D = Path(__file__).parent; I = D / 'imagens'; V = D.parent / 'ensaio-vf1' / 'imagens'
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def prancha(saida, itens, larg=720):
    alt = larg * 1560 // 720; f = ImageFont.truetype(F, 26 if larg > 600 else 21); m = 10; topo = 46
    p = Image.new('RGB', (len(itens) * (larg + m) + m, alt + topo + m), (24, 26, 28)); d = ImageDraw.Draw(p)
    for k, (arq, leg) in enumerate(itens):
        x = m + k * (larg + m)
        p.paste(Image.open((V if arq.startswith('v:') else I) / f"{arq.removeprefix('v:')}.jpg").resize((larg, alt), Image.LANCZOS), (x, topo)); d.text((x + 4, 9), leg, font=f, fill=(240, 240, 235))
    p.save(D / f'{saida}.jpg', quality=88)
prancha('1-incendio-dia', [('v:4-b', 'ANTES: macia (B)'), ('1-dia', 'AGORA'), ('1-perto-1', 'AGORA, de perto')])
prancha('2-chama-tira', [('1-perto-1', '0 s'), ('1-perto-2', '0,15 s'), ('1-perto-3', '0,30 s')])
prancha('3-incendio-noite', [('v:5-b', 'ANTES: macia (B)'), ('2-noite', 'AGORA'), ('2-noite-perto', 'AGORA, de perto')])
prancha('4-fumaca', [('v:4-b-perto', 'ANTES: nuvens'), ('1-perto-1', 'AGORA'), ('1-fumaca', 'AGORA, pouco depois')])
prancha('4-poeira', [('v:1-perto', 'ANTES'), ('3-poeira-seco', 'AGORA: terra seca'), ('3-poeira-seco-perto', 'terra seca, de perto'), ('3-poeira-umido-perto', 'lugar úmido')], 600)
prancha('5-queimada', [('v:6', 'ANTES'), ('4-queimada-1', 'AGORA: fresca'), ('4-queimada-1-perto', 'fresca, de perto'), ('4-queimada-1-rente', 'fresca, rente')], 600)
prancha('5-queimada-ao-verde', [('4-queimada-1', '1: fresca'), ('4-queimada-2', '2: a cinza some'), ('4-queimada-3', '3: o capim rebrota'), ('4-queimada-4', '4: quase verde')], 600)
