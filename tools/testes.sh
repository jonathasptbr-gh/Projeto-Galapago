#!/usr/bin/env bash
# Gate do commit: guardiões dos docs e do código + testes das ferramentas e
# da simulação + build. Sem argumento, tudo, com a suíte inteira.
#   tools/testes.sh enxuto                 o que segura a publicação: tudo, com o grupo rápido da suíte
# O CI roda em jobs separados:
#   tools/testes.sh base                   tudo menos a suíte do Vitest
#   tools/testes.sh rapidos [--shard=1/2]  só o grupo rápido (web/tests/apoio/partes.ts)
#   tools/testes.sh suite [--shard=1/6]    só a suíte, inteira (as opções vão ao Vitest)
set -euo pipefail
cd "$(dirname "$0")/.."
# Node do CI (.nvmrc): o último bit do Float64 das funções `Math.*` muda
# entre versões maiores do V8, e um hash gravado num Node pode falhar no
# outro. Com outra versão maior no PATH, usa a certa se a máquina a tiver
# (/opt/node<N> da nuvem, nvm); senão avisa e segue.
quer=$(tr -dc 0-9 < .nvmrc 2>/dev/null || true)
tem=$(node -p "process.versions.node.split(\".\")[0]")
if [ -n "$quer" ] && [ "$tem" != "$quer" ]; then
  alt=""
  for d in "/opt/node$quer/bin" "${NVM_DIR:-$HOME/.nvm}"/versions/node/v"$quer".*/bin; do
    if [ -x "$d/node" ]; then alt=$d; fi
  done
  if [ -n "$alt" ]; then
    export PATH="$alt:$PATH"
    echo "testes.sh: Node $tem no PATH; usando o Node $quer do CI ($alt)." >&2
  else
    echo "testes.sh: AVISO — Node $tem, mas o CI roda o Node $quer (.nvmrc); hashes podem divergir." >&2
  fi
fi
parte=${1:-tudo}
case $parte in
  tudo|enxuto|base) ;;
  rapidos) shift; cd web; GALAPAGO_SUITE=rapidos exec pnpm test "$@" ;;
  suite) shift; cd web; exec pnpm test "$@" ;;
  *) echo "uso: tools/testes.sh [enxuto | base | rapidos [opções do Vitest] | suite [opções do Vitest]]" >&2; exit 2 ;;
esac
tools/docs.sh
node tools/codigo.mjs
# O docs.test.mjs já rodou no docs.sh.
ferramentas=()
for f in tools/*.test.mjs; do
  if [ "$f" != tools/docs.test.mjs ]; then ferramentas+=("$f"); fi
done
node --test "${ferramentas[@]}" tools/flora/*.test.mjs
cd web
if [ "$parte" = tudo ]; then pnpm test; fi
if [ "$parte" = enxuto ]; then GALAPAGO_SUITE=rapidos pnpm test; fi
pnpm build
# Os pesados não seguram o site: quem fecha o lote roda os do assunto. Só informa.
if [ "$parte" = enxuto ]; then node ../tools/pesados.mjs || true; fi
