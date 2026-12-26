import sys
from PIL import Image, ImageDraw, ImageFont
F=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',26)
def folha(grade,cols,lins,sai,larg=480,crop=None):
    ims=[[Image.open(f'fotos/{n}.png').convert('RGB') for n in l] for l in grade]
    if crop: ims=[[i.crop(crop) for i in l] for l in ims]
    w,h=ims[0][0].size; H=round(h*larg/w); T=44; E=150
    o=Image.new('RGB',(E+len(cols)*(larg+6),T+len(lins)*(H+6)),(24,26,30)); d=ImageDraw.Draw(o)
    for i,c in enumerate(cols): d.text((E+i*(larg+6)+larg/2,8),c,font=F,fill=(235,235,235),anchor='ma')
    for j,l in enumerate(lins):
        d.text((8,T+j*(H+6)+H/2),l,font=F,fill=(235,235,235),anchor='lm')
        for i in range(len(cols)): o.paste(ims[j][i].resize((larg,H),Image.LANCZOS),(E+i*(larg+6),T+j*(H+6)))
    o.save(sai,quality=90)
if __name__=='__main__':
    l=sys.argv[1]; fs=['cheia','meia','nova']; os=['hoje','A','B','C']
    folha([[f'op_{l}_{f}_{o}' for o in os] for f in fs],['HOJE','A','B','C'],['CHEIA','MEIA','NOVA'],f'fotos/folha_{l}.jpg')
