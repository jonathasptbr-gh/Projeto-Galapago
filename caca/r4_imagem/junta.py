import sys
from PIL import Image
o=sys.argv[1]; ims=[Image.open(f) for f in sys.argv[2:]]
W=int(1500/len(ims)); W=min(W,720)
ims=[m.resize((W,int(m.height*W/m.width)),Image.LANCZOS) for m in ims]
r=Image.new('RGB',(W*len(ims),ims[0].height))
for i,m in enumerate(ims):r.paste(m,(W*i,0))
r.save(o)
