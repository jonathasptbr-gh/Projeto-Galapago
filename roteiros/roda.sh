#!/bin/bash
# roda.sh <arvore> <rotulo> <roteiros...>: cada roteiro num processo de trabalho do vitest
S=$(cd "$(dirname "$0")" && pwd); W=$1; L=$2; shift 2
declare -A N=([a]=reto [b]=copa [c]=parede [d]=rota [e]=joy [f]=obst [g]=levando [h]=traco [k1]=copaL [k2]=copaL [n]=ularga [o]=pedraR [v]=ver)
mkdir -p $S/out/$L; for r in "$@"; do rm -f $S/out/$L/${N[$r]}.jsonl; done
cp $S/zz_* $W/web/tests/; cd $W/web
ZZ_OUT=$S/out/$L pnpm exec vitest run --maxWorkers=${WK:-4} $(printf 'tests/zz_%s.test.ts ' "$@") > $S/out/$L/log.txt 2>&1
grep -v "got none" $S/out/$L/log.txt | grep -A3 "Error:" | head -20; grep Duration $S/out/$L/log.txt; rm -f $W/web/tests/zz_*
