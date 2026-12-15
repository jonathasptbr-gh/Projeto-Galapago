#!/bin/bash
# Uma rodada por configuração, em série (tempos de JS não disputam CPU).
cd /tmp/claude-0/s/402062612561/scratchpad/corrida
for T in 1 4; do for V in 5.84 8.76; do for A in 0 45; do for H in 18.75 25; do
  tag="t${T}-v${V}-a${A}-h${H}"
  [ -f out/corrida-$tag.json ] && continue
  THROTTLE=$T FATOR=$T V=$V ANG=$A H=$H timeout 3000 node corrida2.cjs $tag >> rodar.log 2>&1 || echo "FALHOU $tag" >> rodar.log
done; done; done; done
echo FIM >> rodar.log
