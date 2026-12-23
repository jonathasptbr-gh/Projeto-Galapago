#!/usr/bin/env bash
# build sem minificar (nomes legíveis no perfil), fora do dist das cópias. uso: constroi.sh <S>
for v in base atual; do mkdir -p $1/wt-custo/$v/web; (cd $1/$v/web && pnpm exec vite build --minify false --outDir $1/wt-custo/$v/web/dist --emptyOutDir | tail -2); ln -sfn $1/$v/web/node_modules $1/wt-custo/$v/web/node_modules; ln -sfn $1/$v/web/package.json $1/wt-custo/$v/web/package.json; done
