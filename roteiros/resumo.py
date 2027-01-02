import json,sys,os
S=os.path.dirname(os.path.abspath(__file__))
CH={'parede':('s','dist','g'),'obst':('s','tipo','g'),'rota':('parte','s','forma','g'),'ularga':('s','R','forma','g'),'copaL':('tr','s','parte','g'),'copa':('tr','s','parte','g'),'reto':('parte','s','g'),'joy':('s','modo','g'),'levando':('s','q','g'),'pedraR':('s','forma','g')}
def ler(l,n):
    f=f'{S}/out/{l}/{n}.jsonl'
    return {tuple(d[k] for k in CH[n] ):d for d in map(json.loads,open(f)) if 'nao' not in d} if os.path.exists(f) else {}
if __name__=='__main__':
    ls=sys.argv[1].split(',')
    for n in CH:
        D={l:ler(l,n) for l in ls}
        com=set.intersection(*[set(d) for d in D.values() if d]) if any(D.values()) else set()
        print(f'== {n} (comuns {len(com)})')
        for l in ls:
            d=D[l]
            if not d: continue
            v=[d[k] for k in com]
            rota=n in('rota','ularga','pedraR')
            print(f"  {l:8} n={len(d)} treme(tfim>10)={sum(x['tfim']>10 for x in v)} tc>20={sum(x['tc']>20 for x in v)} larga={sum(x['larga'] for x in v)} torto>30={sum(x['ang']>30 and not x['larga'] for x in v)} giromed={sum(x['girou'] for x in v)/max(1,len(v)):.0f} anda={sum(x['anda'] for x in v)/max(1,len(v)):.2f} "+(f"naochega={sum(x['falta']>0.3 for x in v)} longe>1={sum(x['falta']>1 for x in v)} f900={sum(x["fim"]>=900 for x in v)} fim={sum(x['fim'] for x in v)/len(v):.0f}" if rota else f"poucoanda<1.5={sum(x['anda']<1.5 for x in v)}"))
