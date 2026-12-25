#!/bin/bash
# prova.sh porta dir instantes : hoje, ensaio B e "sem" (tronco/moita/pedra fora da sombra), com o jogo andando entre os instantes
AQUI=$(cd "$(dirname "$0")" && pwd)
D=/tmp/ep1/$2/mov; mkdir -p $D; cat > $D/p.js <<X
const fs=await import('node:fs');const fn=fs.readFileSync('$AQUI/poe.fn.js','utf8');await p.evaluate(fs.readFileSync('$AQUI/lib.js','utf8'));
await p.evaluate(x=>{window.EP1_S=x},JSON.parse(fs.readFileSync('/tmp/ep1/$2/B.json','utf8')));await p.evaluate(fn+'(window.EP1_S)');
const out=[];for(let k=0;k<$3;k++){const f=await p.evaluate(()=>{const o={},E=EP1,L=LIB,G=__GALAPAGO__;E.mesmas=null;const m=L.mesmas();E.ligar(false);E.foto();o.h=E.foto();E.mesmas=m;E.junta=300;E.ligar(true);E.foto();o.e=E.foto();const n=E.conta.inst;E.mesmas=new Set();E.foto();o.s=E.foto();E.ligar(false);E.mesmas=null;E.quadro();return {o,n,z:G.rig.zoom??G.rig.size}});
for(const q in f.o)fs.writeFileSync('$D/'+q+k+'.png',Buffer.from(f.o[q].split(',')[1],'base64'));out.push(f.n+' '+f.z);await new Promise(r=>setTimeout(r,2500))}
return out.join(' | ')
X
cd "$AQUI";./r.sh $1 $D/p.js; echo; PYTHONPATH="$AQUI" PYTHONDONTWRITEBYTECODE=1 python3 - $D/ $3 <<'Y'
import sys;D=sys.argv[1];n=int(sys.argv[2]);import compara as c;c.d=D
for k in range(n):print('ENSAIO',c.dif('h%d'%k,'e%d'%k));print('  SEM ',c.dif('h%d'%k,'s%d'%k))
for k in range(n-1):print('anda',c.dif('h%d'%k,'h%d'%(k+1)));print('    ',c.dif('e%d'%k,'e%d'%(k+1)))
Y
