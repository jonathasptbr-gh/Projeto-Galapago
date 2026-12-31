#!/bin/bash
# par.sh <prefixo A> <prefixo B>: compara as gravações dos dois, roteiro a roteiro
for f in "$2"_*.json; do r=${f#"$2"_}; echo "== $r"; node "$(dirname "$0")/compara.mjs" "$1_$r" "$f" | grep "quadros;\|pedidos"; done
