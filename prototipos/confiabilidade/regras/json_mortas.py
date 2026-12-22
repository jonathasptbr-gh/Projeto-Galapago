import json,re,os,sys
r=sys.argv[1]; cod=''
for d in('web/src','tools'):
    for p,_,fs in os.walk(f'{r}/{d}'):
        for f in fs:
            if f.endswith(('.ts','.mjs')): 
                t=open(f'{p}/{f}').read(); t=re.sub(r'/\*[\s\S]*?\*/|(?m:^\s*//.*$)','',t); cod+=t+'\n'
W=set(re.split(r'[^\w$]+',cod)); out=[]; tot=0
def anda(o,c,f,pai):
    global tot
    if isinstance(o,dict):
        for k,v in o.items():
            if k.startswith('_'): continue
            tot+=1
            if k not in W and re.fullmatch(r'[A-Za-z]\w+',k): out.append((f,c+'.'+k,k))
            anda(v,c+'.'+k,f,k)
    elif isinstance(o,list):
        for v in o: anda(v,c+'[]',f,pai)
for f in sorted(os.listdir(f'{r}/dados')):
    if f.endswith('.json'): anda(json.load(open(f'{r}/dados/{f}')),'',f,'')
import collections
u=list(dict.fromkeys(out)); print(r,'chaves',tot,'sem leitor',len(u)); c=collections.defaultdict(list)
for f,p,k in u: c[f].append(p)
for f,v in c.items(): print('  ',f,len(v),', '.join(v[:14]))
