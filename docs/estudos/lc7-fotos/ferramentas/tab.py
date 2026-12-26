import json,sys
for l in sys.argv[2:]:
    try: d=json.load(open(f'med{sys.argv[1]}_{l}.json'))
    except Exception as e: print(l,e); continue
    print('==',l,list(d)); ks=[]
    for s in d.values():
        for k in s:
            if k not in ks and k!='_': ks.append(k)
    f=lambda v: '-' if v is None else (f"{v['L']:.0f}/{v['max']:.0f}|{v['volta']:.0f}" if isinstance(v,dict) else f'{v:.0f}')
    for k in ks:
        r=[]
        for e,s in d.items():
            v=s.get(k)
            if v is None: r.append('-'); continue
            r.append(f(v) if 'L' in v else f"{f(v.get('luz'))} ~ {f(v.get('sombra'))}")
        print(f'{k:12}',' ; '.join(f'{x:19}' for x in r))
