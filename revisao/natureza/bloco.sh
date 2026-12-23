#!/usr/bin/env bash
# bloco.sh <cópia> <log> <provas...>: várias provas seguidas (já dentro de uma vaga). Pula a que já tem saída completa.
S=/tmp/claude-0/s/314014564716/scratchpad; A=$S/$1; L=$2; shift 2
for c in "$@"; do n=$(echo "$c" | tr '/ ' '__'); grep -q '^saida=' $L/$n.txt 2>/dev/null && continue
 cd "$A/caca/$(dirname ${c%% *})"; r=$(basename ${c%% *}); a=""; [[ "$c" == *" "* ]] && a=${c#* }
 timeout 150 node $r $a > $L/$n.txt 2>&1; echo "saida=$?" >> $L/$n.txt; done
