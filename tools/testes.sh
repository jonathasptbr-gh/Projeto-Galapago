#!/usr/bin/env bash
# Gate do commit: guardião documental + testes da simulação + build.
set -euo pipefail
cd "$(dirname "$0")/.."
tools/docs.sh
node --test tools/patch.test.mjs tools/reavaliar.test.mjs
cd web
pnpm test
pnpm build
