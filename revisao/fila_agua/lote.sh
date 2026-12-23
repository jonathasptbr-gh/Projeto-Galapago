#!/usr/bin/env bash
# lote.sh <raiz> <etiqueta> <<< "nome|dir|comando" por linha; saída em .out_<etiqueta>_<nome>
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/fila_agua; r=$1; e=$2
while IFS='|' read -r n d c; do [ -z "$n" ] && continue
 ( cd "$r/$d" && $S/pesado.sh timeout 280 bash -c "$c" >$R/.out_${e}_$n 2>&1; echo "exit $?" >>$R/.out_${e}_$n ) </dev/null
done
