#!/usr/bin/env bash
# Troca literal de texto com conferência — no lugar de `python3 - <<'PY'`.
# Uso: tools/patch.sh <arquivo> <antigo> <novo>
#      tools/patch.sh - < edits.json     (--check só simula)
set -uo pipefail
cd "$(dirname "$0")/.."
exec node tools/patch.mjs "$@"
