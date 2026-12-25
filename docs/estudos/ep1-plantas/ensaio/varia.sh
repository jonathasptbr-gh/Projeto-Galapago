#!/bin/bash
# varia.sh porta dir "args" "args"… : todas as versões e as duas referências no mesmo instante
AQUI=$(cd "$(dirname "$0")" && pwd)
P=$1;D=/tmp/ep1/$2;shift 2;cd "$AQUI";i=0;L=""
for a in "$@";do node --no-warnings assa.mjs --ent $D/ext.json --sai $D/v$i.json $a >$D/v$i.log & i=$((i+1));done;wait
cat > $D/v.js <<X
const fs=await import('node:fs');const fn=fs.readFileSync('$AQUI/poe.fn.js','utf8');await p.evaluate(fs.readFileSync('$AQUI/lib.js','utf8'));
await p.evaluate(()=>{window.VS=[]});for(let i=0;i<$i;i++){await p.evaluate(x=>{window.EP1_S=x},JSON.parse(fs.readFileSync('$D/v'+i+'.json','utf8')));await p.evaluate(fn+'(window.EP1_S).then(()=>{VS.push(EP1);window.EP1=undefined})')}
const f=await p.evaluate(()=>{const o={},q=[];window.EP1=VS[0];const E=EP1;E.ligar(false);E.foto();o.hoje=E.foto();const h=[LIB.passe(),LIB.area()];LIB.cheia(true);E.foto();o.cheia=E.foto();LIB.cheia(false);
 const mm=LIB.mesmas();VS.forEach((e,i)=>{window.EP1=e;e.mesmas=mm;e.junta=300;e.ligar(true);e.foto();o['v'+i]=e.foto();q.push([LIB.passe(),LIB.area()]);e.ligar(false)});return {o,q:[h,...q]}});
for(const k in f.o)fs.writeFileSync('$D/'+k+'.png',Buffer.from(f.o[k].split(',')[1],'base64'));return JSON.stringify(f.q)
X
./r.sh $P $D/v.js > $D/v.out; PYTHONPATH="$AQUI" PYTHONDONTWRITEBYTECODE=1 python3 - $D "$@" <<'Y'
import sys,json;D=sys.argv[1]+'/';sys.argv=['x',D]+sys.argv[2:]
import importlib;c=importlib.import_module('compara');c.d=D
t=open(D+'v.out').read().split('\nLOG')[0]
try:q=json.loads(t)
except Exception:print(t[:900]);raise SystemExit
h=q.pop(0);print('HOJE tri',h[0]['tri'],'vert',h[0]['vert'],'ch',h[0]['ch'],'area',round(h[1]['soma']/1e6,1),h[0]['porCat']);print('regua',c.dif('cheia','hoje'))
for i,a in enumerate(sys.argv[2:]):
    e=[v for k,v in q[i][0]['porCat'].items() if k.startswith('ep1')]
    print('##',a or '(base)','| sombra tri',q[i][0]['tri'],'vert',q[i][0]['vert'],'ch',q[i][0]['ch'],'area',round(q[i][1]['soma']/1e6,1),e);print('  ',c.dif('hoje','v%d'%i));print('  ',c.dif('cheia','v%d'%i))
Y
rm -f $D/v?.json
