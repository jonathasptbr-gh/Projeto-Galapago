#!/usr/bin/env bash
# Bench de tempo (L16): os limites de desempenho que não cabem no gate
# paralelo (web/bench/), rodados sozinhos, num worker. O CI roda num passo
# próprio, depois do gate.
set -euo pipefail
cd "$(dirname "$0")/../web"
pnpm bench "$@"
