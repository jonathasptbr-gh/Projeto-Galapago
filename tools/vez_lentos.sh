#!/usr/bin/env bash
# A rodada dos e2e lentos deste commit corre? Imprime roda, docs ou cede.
# Uso: tools/vez_lentos.sh <antes> <commit> <ponta do ramo>
#   docs  o push só mudou documentação (so_docs.sh)
#   cede  o ramo já tem código mais novo, e a rodada dele cobre este commit
# Na dúvida — commit ausente, histórico reescrito — responde roda.
set -uo pipefail
cd "$(dirname "$0")/.."
antes=${1:-}; commit=${2:-}; ponta=${3:-}
if [ "$(tools/so_docs.sh "$antes" "$commit")" = true ]; then echo docs; exit 0; fi
g() { git -c safe.directory='*' "$@"; }
if g merge-base --is-ancestor "$commit" "$ponta" 2>/dev/null \
  && [ "$(g rev-parse "$commit^{commit}")" != "$(g rev-parse "$ponta^{commit}")" ] \
  && [ "$(tools/so_docs.sh "$commit" "$ponta")" != true ]; then echo cede; exit 0; fi
echo roda
# ensaio a
# ensaio b
