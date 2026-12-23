#!/usr/bin/env bash
export PATH=/opt/node24/bin:$PATH
ALVO=/tmp/claude-0/s/314014564716/scratchpad/atual timeout 120 node /tmp/claude-0/s/314014564716/scratchpad/revisao/revisao/natureza/copa_altura.mjs > /tmp/claude-0/s/314014564716/scratchpad/revisao/revisao/natureza/log/atual/copa_altura.txt 2>&1
for c in atual base; do ALVO=/tmp/claude-0/s/314014564716/scratchpad/$c ROT=$c timeout 170 node /tmp/claude-0/s/314014564716/scratchpad/revisao/revisao/natureza/fogo_aterro.mjs 42 > /tmp/claude-0/s/314014564716/scratchpad/revisao/revisao/natureza/log/$c/fogo_aterro.txt 2>&1; echo saida=$? >> /tmp/claude-0/s/314014564716/scratchpad/revisao/revisao/natureza/log/$c/fogo_aterro.txt; done
