#!/bin/bash
# tudo.sh <dist> <prefixo>: grava os roteiros, VAGAS ao mesmo tempo (padrão 2), em <prefixo>_<roteiro>_<semente>.json
export AQUI=$(cd "$(dirname "$0")" && pwd) CHROMIUM=${CHROMIUM:-/opt/pw-browsers/chromium}
um() { local H=fogo,cratera,agua,vento; [ "$4" = 0 ] && H=; HAB=$H ROT=$3 SEM=$4 timeout 280 node "$AQUI/fita.mjs" "$1" "$2_$3_$4.json" "$5" 2>&1 | grep -v ^boot | sed "s/^/$3 $4: /"; }
export -f um
printf '%s\n' "gestos 1 900" "gestos 0 600" "troca 1 400" "teclado 1 650" "acaso 1 550" "acaso 2 550" "acaso 3 550" "solta 4 550" | xargs -P "${VAGAS:-2}" -I{} bash -c "um $1 $2 {}"
