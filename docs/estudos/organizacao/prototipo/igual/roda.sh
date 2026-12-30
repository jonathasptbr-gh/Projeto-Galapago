#!/bin/bash
# roda.sh <trabalhador> <arquivos...>
cd /tmp/claude-0/s/638495105187/scratchpad/mudanca; w=$1; shift
for m in "$@"; do n=$(basename $m .ts); cp $m w$w/web/src/main.ts; (cd w$w/web && npx vite build --outDir dist >/dev/null 2>&1); (cd prova; for R in 0 1; do R2=$R timeout 90 node fita.mjs ../w$w/web/dist m_${n}_$R.json 150 >/dev/null 2>&1; done; echo "$n | r1: $(node compara.mjs a.json m_${n}_0.json 2>&1| head -1 | cut -c1-90) | r2: $(node compara.mjs a2.json m_${n}_1.json 2>&1| head -1| cut -c1-90)" >> ../res.txt); done
