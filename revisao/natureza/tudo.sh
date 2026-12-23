#!/usr/bin/env bash
# tudo.sh <cópia> <lista>: blocos de 5 provas por vaga.
S=/tmp/claude-0/s/314014564716/scratchpad; R=$S/revisao/revisao/natureza; mapfile -t P < $2
for ((i=0;i<${#P[@]};i+=5)); do $S/pesado.sh $R/bloco.sh $1 $R/log/$1 "${P[@]:i:5}"; done; echo fim > $R/log/$1/FIM
