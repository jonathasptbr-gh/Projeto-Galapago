import subprocess,sys
import numpy as np
S='/tmp/claude-0/s/657608367827/scratchpad/vid/'
for c in ('L-arvore','L-noite','L-capim'):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',S+c+'/q-%03d.jpg','-vf','scale=180:-1','-f','rawvideo','-pix_fmt','rgb24','-'],capture_output=True).stdout
    a=np.frombuffer(r,np.uint8).reshape(150,-1,180,3).astype(float); f=(a[...,0]-a[...,2]>110)
    d=[np.abs(a[i+1]-a[i]).mean(-1)[f[i]|f[i+1]].mean() for i in range(149)]
    print(c,'mediana %.1f min %.1f max %.1f parados %d'%(np.median(d),min(d),max(d),sum(x<0.3*np.median(d) for x in d)))
