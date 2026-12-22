#!/usr/bin/env bash
# Prova da correção: roda os testes tocados pelo commit com o src dele e com o
# src do pai. com=0 sem=1 é o certo; sem=0 quer dizer que o teste não prova.
# uso: desfaz.sh <worktree DESCARTÁVEL com node_modules> <commit>
# Troca de commit e descarta mudanças da worktree: nunca no clone de trabalho.
set -uo pipefail
cd "$1" || exit 2
[ -f .git ] || { echo "só em git worktree separada" >&2; exit 2; }
c=$(git rev-parse "$2") || exit 2
mapfile -t S < <(git show --name-only --format= "$c" -- web/src dados)
mapfile -t T < <(git show --name-only --format= "$c" -- 'web/tests/*.test.ts' | sed 's#^web/##')
[ ${#S[@]} -gt 0 ] && [ ${#T[@]} -gt 0 ] || { echo "$2: sem src ou sem teste"; exit 0; }
git checkout -q --detach "$c" || exit 2
roda() { (cd web && timeout 240 npx vitest run --maxWorkers 1 "${T[@]}" > /dev/null 2>&1); echo $?; }
com=$(roda)
for f in "${S[@]}"; do
  if git cat-file -e "$c^:$f" 2>/dev/null; then git checkout -q "$c^" -- "$f"; else rm -f "$f"; fi
done
sem=$(roda)
git reset -q --hard "$c"
echo "$(git log -1 --format=%h) com=$com sem=$sem $(git log -1 --format=%s)"
