#!/usr/bin/env bash
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/encontro_mundo; export NO_COLOR=1
(cd $S/atual/web; timeout 200 pnpm exec vitest run --maxWorkers=1 --testTimeout=600000 tests/revisao_encontro_mundo_bichos.test.ts > /tmp/claude-0/bichos.log 2>&1)
cd $R; for i in 1 2 3; do ALVO=$S/base timeout 450 node teleporte_bichos.mjs > /tmp/claude-0/tb_base.log 2>&1; grep -q "ANDANDO" /tmp/claude-0/tb_base.log && break; done
ALVO=$S/atual timeout 450 node teleporte_bichos.mjs -300 200 7 > /tmp/claude-0/tb7.log 2>&1
echo fim > /tmp/claude-0/lote2.fim
