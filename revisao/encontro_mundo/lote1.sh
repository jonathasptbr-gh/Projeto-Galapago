#!/usr/bin/env bash
# numa vaga só: node/vitest em sequência
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/encontro_mundo; export NO_COLOR=1
v() { (cd $S/atual/web; timeout $3 pnpm exec vitest run --maxWorkers=1 --testTimeout=600000 tests/revisao_encontro_mundo_$1.test.ts > /tmp/claude-0/$2.log 2>&1); }
v junco junco 400
DIR=/tmp/claude-0/dif MODO=c v dif dif 200
MONT=1 v vizinha viz1 200
MONT=0 v vizinha viz0 200
cd $R; for i in 1 2 3; do ALVO=$S/atual timeout 400 node teleporte_bichos.mjs > /tmp/claude-0/tb.log 2>&1; grep -q TELEPORTADO /tmp/claude-0/tb.log && break; done
echo fim > /tmp/claude-0/lote1.fim
