#!/bin/bash
# Fotos, giro e conta de uma versão: S=<pasta de trabalho> web/bench/chama_job.sh <porta> <volume|atual|aperfeicoada|gotas> <chao|arvore>
# Antes: cd web && pnpm exec vite build. Dois por vez, em portas diferentes, levam ~3 min. Saem em $S/fotos e $S/conta_*.json.
: "${S:?pasta}"; cd "$(dirname "$0")/../.."; mkdir -p $S/fotos; rm -f $S/b$1.log
D=web/dist
ONDE=160,-112 node web/bench/chama_bancada.mjs $(realpath $D) $1 > $S/b$1.log 2>&1 & P=$!
for i in $(seq 120); do grep -qs pronto $S/b$1.log && break; kill -0 $P || exit 1; sleep 1; done
node web/bench/chama_fotos.mjs $1 $2 $3 $S/fotos web/bench/chama_cena.js > $S/conta_$2_$3.json 2> $S/erro_$2_$3.txt
kill $P
