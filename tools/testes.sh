#!/usr/bin/env bash
# Gate do commit: guardião documental + testes das ferramentas e da
# simulação + build.
set -euo pipefail
cd "$(dirname "$0")/.."
tools/docs.sh
node --test tools/*.test.mjs tools/flora/*.test.mjs
cd web
pnpm test
pnpm build
