#!/bin/bash
# Repete as 4 corridas t4 a 8,76 (a 1ª passada pegou o host disputado por vitest de outra sessão)
# e roda os extras do corrida3 (sol baixo à frente, marcas da fase dados). Espera carga < 2,5.
cd /tmp/claude-0/s/402062612561/scratchpad/corrida
espera() { for i in $(seq 1 240); do l=$(cut -d' ' -f1 /proc/loadavg); awk "BEGIN{exit !($l < 2.5)}" && return; sleep 15; done; }
for A in 0 45; do for H in 18.75 25; do
  tag="t4-v8.76-a${A}-h${H}"; [ -f out2/corrida-$tag.json ] && continue; espera
  echo "carga $(cat /proc/loadavg) $tag" >> rodar2.log
  OUT=/tmp/claude-0/s/402062612561/scratchpad/corrida/out2 THROTTLE=4 FATOR=4 V=8.76 ANG=$A H=$H timeout 3000 node corrida2.cjs $tag >> rodar2.log 2>&1 || echo "FALHOU $tag" >> rodar2.log
done; done
for cfg in "1 5.84" "1 8.76" "4 5.84"; do set -- $cfg; tag="hora7-t$1-v$2-a0-h25"; [ -f extra/corrida-$tag.json ] && continue; espera
  echo "carga $(cat /proc/loadavg) $tag" >> rodar2.log
  OUT=/tmp/claude-0/s/402062612561/scratchpad/corrida/extra HORA=7 THROTTLE=$1 FATOR=$1 V=$2 ANG=0 H=25 timeout 3000 node corrida3.cjs $tag >> rodar2.log 2>&1 || echo "FALHOU $tag" >> rodar2.log
done
echo FIM >> rodar2.log
