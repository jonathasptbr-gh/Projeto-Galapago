#!/usr/bin/env bash
# matriz.mjs de cada versão, uma por vez. Uso: matriz.sh <pasta de saída>
cd "$(dirname "$0")"; for v in 0.1.342 0.1.368 0.1.375 0.1.378 0.1.390 0.1.397; do timeout 300 node matriz.mjs $v > "$1/matriz_$v.txt" 2>&1; echo "$v $?"; done
