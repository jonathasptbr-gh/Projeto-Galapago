#!/usr/bin/env bash
# Empacota e roda beira_acima.ts por semente, em paralelo.
set -eu
cd "$(dirname "$0")/../.."; D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
F=tools/bancada/beira_acima.ts; T=tools/bancada/.beira_tmp.ts; OPC=""
[ -f web/src/sim/mapa/relevo_opcao.ts ] && OPC="import { MARGEM_NO_CHAO, RELEVO_NOVO } from '../../web/src/sim/mapa/relevo_opcao'; RELEVO_NOVO.ligada = (process.argv[3] ?? '').includes('r'); MARGEM_NO_CHAO.ligada = (process.argv[3] ?? '').includes('m');"
awk -v o="$OPC" '$0 == "//OPCAO" { print o; next } { print }' "$F" > "$T"
E=$(ls -d web/node_modules/.pnpm/esbuild@*/node_modules/esbuild/bin/esbuild | head -1)
"$E" "$T" --bundle --platform=node --format=esm --outfile="$D/b.mjs" --log-level=error --alias:three="$PWD/web/node_modules/three" --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"
rm -f "$T"
for s in ${1:-42 7 2 6}; do node --no-deprecation "$D/b.mjs" "$s" "${2:-}" > "$D/$s.txt" 2>&1 & done; wait
cat "$D"/*.txt
