#!/bin/bash
# cena.sh porta dir '{"cena":{"clima":"ensolarado","mes":2,"dia":20,"hora":10}}' : leva o navegador à cena e extrai as plantas dela
AQUI=$(cd "$(dirname "$0")" && pwd); D=/tmp/ep1/$2; mkdir -p "$D"; cd "$AQUI"
echo "return p.evaluate(async x=>{const m=__GALAPAGO__.mapaTestes(),e=structuredClone(m.cfg.estacoes.find(s=>s.id===(x.est??'outono')));Object.assign(e,x.pos??{});e.cena=x.cena;const v=await m.visitar(e);window.EP1=undefined;return JSON.stringify(v.cena)},$3)" > "$D/c.js"
./r.sh $1 "$D/c.js"; echo; ./r.sh $1 extrai.js > "$D/ext.json"; ls -la "$D/ext.json"
