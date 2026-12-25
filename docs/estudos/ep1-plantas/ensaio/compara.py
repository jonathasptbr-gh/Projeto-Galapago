import sys,numpy as np
from PIL import Image
d='/tmp/ep1/'
L=lambda n:np.asarray(Image.open(d+n+'.png').convert('RGB')).astype(int)
def dif(a,b):
    D=np.abs(L(a)-L(b)).max(2); A=np.asarray(Image.open(d+a+'.png').convert('L').resize((90,200),Image.BOX)).astype(int);B=np.asarray(Image.open(d+b+'.png').convert('L').resize((90,200),Image.BOX)).astype(int)
    return f"{a} x {b}: media {D.mean():.3f}  >8 {100*(D>8).mean():.2f}%  >24 {100*(D>24).mean():.2f}%  luz {L(b).mean()-L(a).mean():+.2f}  borrada(8px) {np.abs(A-B).mean():.3f} max {np.abs(A-B).max()}"
if __name__=='__main__':
    d=sys.argv[1]
    for x in sys.argv[2:]: print(dif(*x.split(',')))
