#!/bin/bash
# montar.sh <commit> <pasta>: a árvore do commit em <pasta> (git worktree) e o build dele em <pasta>/web/dist
set -euo pipefail
raiz=$(cd "$(dirname "$0")/.." && pwd); mkdir -p "$(dirname "$2")"; pasta=$(cd "$(dirname "$2")" && pwd)/$(basename "$2")
git -C "$raiz" worktree add --detach "$pasta" "$1"
# As mesmas dependências nos dois lados; se o lockfile mudou entre os commits, rode `pnpm install` na pasta.
[ -d "$raiz/web/node_modules" ] || (cd "$raiz/web" && pnpm install --frozen-lockfile)
ln -s "$(readlink -f "$raiz/web/node_modules")" "$pasta/web/node_modules"
cd "$pasta/web" && pnpm build
