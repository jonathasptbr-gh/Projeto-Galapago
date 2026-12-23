#!/usr/bin/env bash
# Roda em série as provas de navegador da caça. Uso: lote.sh <cópia> <log> "<script args>"...
S=$(cd "$(dirname "$0")/../../.." && pwd); A=$S/$1; L=$2; shift 2
export PATH=/opt/node24/bin:$PATH
for c in "$@"; do n=$(echo "$c" | tr '/ ' '__')
 cd "$A/caca/$(dirname ${c%% *})"; r=$(basename ${c%% *}); a=""; [[ "$c" == *" "* ]] && a=${c#* }
 $S/pesado.sh timeout 240 node $r $a > $L/$n.txt 2>&1; echo "saida=$?" >> $L/$n.txt; done
