# Junta as fotos de imagens/ em pranchas com legenda. Uso: python3 ensaio-vf1/prancha.py
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
D = Path(__file__).parent; I = D / 'imagens'
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def prancha(saida, itens, larg=720, corte=(0, 0, 720, 1560)):
    alt = larg * (corte[3] - corte[1]) // (corte[2] - corte[0]); f = ImageFont.truetype(F, 26); m = 10; topo = 46
    p = Image.new('RGB', (len(itens) * (larg + m) + m, alt + topo + m), (24, 26, 28)); d = ImageDraw.Draw(p)
    for k, (arq, leg) in enumerate(itens):
        x = m + k * (larg + m)
        p.paste(Image.open(I / f'{arq}.jpg').crop(corte).resize((larg, alt), Image.LANCZOS), (x, topo)); d.text((x + 4, 9), leg, font=f, fill=(240, 240, 235))
    p.save(D / f'{saida}.jpg', quality=88)
prancha('1-vento-forte', [('1-hoje', 'HOJE'), ('1-fio-2', 'ENSAIO: fio de névoa'), ('1-sem-3', 'ENSAIO: sem névoa'), ('1-perto', 'sem névoa, de perto')])
prancha('1-vento-forte-tira', [(f'1-sem-{k}', f'sem névoa, {2.4 + 0.7 * k:.1f} s') for k in (1, 2, 3, 4)], 540)
prancha('2-pulo-em-anel', [('2-hoje', 'HOJE'), ('2-fio-2', 'ENSAIO: fio de névoa'), ('2-sem-2', 'ENSAIO: sem névoa')])
prancha('2-pulo-em-anel-tira', [(f'2-sem-{k}', f'sem névoa, {0.13 * k:.2f} s') for k in (1, 2, 3, 4)], 540)
prancha('3-lamina-tira', [('3-antes', 'antes'), ('3-1', '0,2 s'), ('3-2', '0,5 s'), ('3-3', '0,85 s'), ('3-4', '1,45 s')], 540)
prancha('4-incendio-dia', [('4-hoje', 'HOJE'), ('4-a', 'ENSAIO A: facetada'), ('4-b', 'ENSAIO B: macia')])
prancha('4-incendio-dia-perto', [('4-a-perto', 'A: facetada, de perto'), ('4-b-perto', 'B: macia, de perto')])
prancha('5-incendio-noite', [('5-a', 'ENSAIO A: facetada'), ('5-b', 'ENSAIO B: macia')])
prancha('6-queimada', [('6', 'fresca (esq.) e rebrotando (dir.)'), ('6-perto', 'de perto')])
prancha('3-lamina-perto', [('3-antes', 'antes'), ('3-2', '0,5 s'), ('3-3', '0,85 s'), ('3-4', '1,45 s: o galho cai')], 540, (200, 440, 620, 900))
