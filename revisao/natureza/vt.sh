#!/usr/bin/env bash
# vt.sh <copia> <arquivos de teste...>: vitest numa vaga, saída em log/<copia>/vt_<1º>.txt
S=/tmp/claude-0/s/314014564716/scratchpad; C=$1; shift
export PATH=/opt/node24/bin:$PATH; cd $S/$C/web
$S/pesado.sh timeout 400 pnpm exec vitest run --maxWorkers=1 --testTimeout=120000 "$@" > $S/revisao/revisao/natureza/log/$C/vt_$(basename $1 .test.ts).txt 2>&1; echo "saida=$?" >> $S/revisao/revisao/natureza/log/$C/vt_$(basename $1 .test.ts).txt
