#!/usr/bin/env bash
# Entre dois commits só mudou documentação? Imprime true ou false.
# Uso: tools/so_docs.sh <antes> <depois>
# Documentação é o .md e tudo de docs/, menos o que vai ao ar em web/public/.
# É a regra do workflow (o que testar e publicar) e do estado.sh (o site serve
# o jogo do HEAD?). Na dúvida — commit ausente, nada mudou — responde false.
set -uo pipefail
cd "$(dirname "$0")/.."
g() { git -c safe.directory='*' -c core.quotePath=false "$@"; }
antes=${1:-}; depois=${2:-}
if [ -n "$antes" ] && [ -n "$depois" ] \
  && g cat-file -e "$antes^{commit}" 2>/dev/null && g cat-file -e "$depois^{commit}" 2>/dev/null; then
  # Sem renomeação: código que virou .md aparece também pelo nome antigo.
  mudados=$(g diff --name-only --no-renames "$antes" "$depois") || mudados=''
  if [ -n "$mudados" ] && ! grep -E '^web/public/' <<<"$mudados" >/dev/null \
    && ! grep -vE '(^docs/|\.md$)' <<<"$mudados" >/dev/null; then
    echo true; exit 0
  fi
fi
echo false
