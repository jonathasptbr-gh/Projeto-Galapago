#!/usr/bin/env bash
# Gatilho de autoavaliação: mede se o método está entregando (ver o .mjs).
# Uso: tools/reavaliar.sh [--dias N] [--json]
set -uo pipefail
cd "$(dirname "$0")/.."
exec node tools/reavaliar.mjs "$@"
