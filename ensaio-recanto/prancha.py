"""As fotos em JPG e as três tocas lado a lado: python3 ensaio-recanto/prancha.py PASTA_DO_VALE PASTA_DAS_RAIZES PASTA_DA_LAJE PASTA_DO_BARRANCO [PASTA_DE_HOJE]"""
import os, sys
from PIL import Image, ImageDraw, ImageFont
vale, raizes, laje, barranco, *hoje = sys.argv[1:]
aqui = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'imagens')
fonte = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 30)

def lado_a_lado(nome, partes, corte=None):
    ims = [(t, Image.open(f).convert('RGB').crop(corte) if corte else Image.open(f).convert('RGB')) for t, f in partes]
    l, a, vao = ims[0][1].width, ims[0][1].height, 12
    folha = Image.new('RGB', (len(ims) * (l + vao) - vao, a + 60), '#1c211a')
    for k, (t, im) in enumerate(ims):
        folha.paste(im, (k * (l + vao), 60))
        ImageDraw.Draw(folha).text((k * (l + vao) + 16, 10), t, font=fonte, fill='#f2efe4')
    folha.save(os.path.join(aqui, nome), quality=88)

for nome, pasta in {'vale_chegada': vale, 'vale_perto': vale, 'vale_tarde': vale, 'clareira_chegada': raizes, 'clareira_perto': raizes}.items():
    Image.open(f'{pasta}/{nome}.png').convert('RGB').save(os.path.join(aqui, f'{nome}.jpg'), quality=88)
lado_a_lado('tres_tocas.jpg', [(t, f'{p}/clareira_boca.png') for t, p in (('A. entre raízes', raizes), ('B. sob a laje', laje), ('C. no barranco', barranco))], (0, 300, 824, 1080))
if hoje:
    for lugar, pasta in (('vale', vale), ('clareira', raizes)):
        lado_a_lado(f'{lugar}_hoje_e_ensaio.jpg', [('hoje', f'{hoje[0]}/{lugar}_chegada.png'), ('com o recanto', f'{pasta}/{lugar}_chegada.png')])
