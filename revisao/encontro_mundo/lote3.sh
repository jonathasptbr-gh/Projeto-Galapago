#!/usr/bin/env bash
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/encontro_mundo
cd $R; for i in 1 2; do ALVO=$S/atual timeout 450 node teleporte_bichos.mjs > /tmp/claude-0/tb.log 2>&1; grep -q ANDANDO /tmp/claude-0/tb.log && break; done
echo fim > /tmp/claude-0/lote3.fim
