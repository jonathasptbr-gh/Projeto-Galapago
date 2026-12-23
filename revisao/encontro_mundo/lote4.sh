#!/usr/bin/env bash
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/encontro_mundo
cd $R; ALVO=$S/atual timeout 560 node botao_bichos.mjs 42 208 -112 > /tmp/claude-0/bot42.log 2>&1
echo fim > /tmp/claude-0/lote4.fim
