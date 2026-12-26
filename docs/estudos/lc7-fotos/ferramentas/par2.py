import json
from PIL import Image, ImageDraw
from folha import folha
P=json.load(open('zt2h.json')); P.update(json.load(open('zt2b.json'))); Z={**json.load(open('zmh.json')),**json.load(open('zmb.json')),**json.load(open('zth.json')),**json.load(open('ztb.json'))}
L=[('margem','peixe','luar','cheia',50,Z),('margem','peixe','sombra','cheia',50,Z),('margem','peixe','luar','nova',50,Z),('mata','cigarra','sombra','meia',20,P),('mata','insetos','sombra','meia',30,P),('mata','insetos','luar','nova',30,P),('mata','insetos','sombra','nova',30,P),('mata','buraco','luar','nova',30,Z)]
g=[];lin=[]
for l,e,o,f,R,Q in L:
    r=[]; cx=None
    for v in ['hoje','B']:
        n=f'zoom_{l}_{e}_{o}_{f}_{v}'; x,y=Q[n][:2]
        cx=cx or (x,y); x,y=cx
        Image.open(f'fotos/{n}.png').convert('RGB').crop((x-R,y-R,x+R,y+R)).resize((480,480),Image.LANCZOS).save(f'fotos/c_{n}.png'); r.append('c_'+n)
    g.append(r); lin.append(f'{e}\n{o}\n{f}')
for k in (0,4): folha(g[k:k+4],['HOJE','CORRIGIDO'],lin[k:k+4],f'fotos/fb{k}.jpg',360)
a,b=Image.open('fotos/fb0.jpg'),Image.open('fotos/fb4.jpg')
o=Image.new('RGB',(a.width+b.width,a.height)); o.paste(a,(0,0)); o.paste(b,(a.width,0)); o.save('fotos/folha_bichos.jpg',quality=90)
