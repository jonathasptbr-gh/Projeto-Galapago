#!/usr/bin/env bash
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/encontro_mundo; cd $R; : > /tmp/claude-0/rep.log
for k in 1 2; do for c in atual base; do ALVO=$S/$c timeout 280 node repete.mjs >> /tmp/claude-0/rep.log 2>&1; done; done
echo fim > /tmp/claude-0/lote5.fim
