#!/usr/bin/env bash
# Print REAL do jogo (render por software), para quando uma imagem poupar etapa
# manual. Opcional: nada no gate depende disto. Uso:
#   tools/captura.sh [--local] [--semente N] [--saida arq.png] [--espera ms]
#                    [--largura px] [--altura px] [--url URL] [--qualidade alta|media|baixa]
#                    [--lobo X,Z]             (o lobo vai a esse ponto do mundo)
#                    [--na-agua] [--zoom F]   (lobo no lago mais próximo; F<1 aproxima a câmera)
#                    [--cheia F]              (cheia A7e em F, 0..1: rios e lagos F × 15 cm acima)
#                    [--estacao N]            (0 primavera … 3 inverno: dia 14 da estação, 11 h)
#                    [--dia D]                (dia D do ano, 11 h; 56 = 1º do outono: virada de estação)
#                    [--pegadas] [--galope]   (P1/L14: trilha de pegadas na lama mais perto do lobo, ao passo ou a galope)
#                    [--onda N] [--passo S]   (R7: N quadros da ondulação da margem, S s entre eles, saida_k.png)
#   (sem opção)  captura o jogo PUBLICADO (GitHub Pages), semente 42
#   --local      captura web/dist via `vite preview` (rode `pnpm build` antes)
# Saída: uma linha JSON (ok, quadros, draws, triângulos, perdas, crashes da GPU)
# e o PNG; sai com 1 se a captura não for confiável. Lento: ~2-5 s por quadro.
# No proot/Android o JIT do SwiftShader só funciona com o shim tools/captura/jitfix.c
# (LD_PRELOAD), compilado sob demanda em ~/.cache/galapago-captura; veja o guia web.
set -euo pipefail
cd "$(dirname "$0")/.."

case " $* " in *" -h "*|*" --help "*) sed -n '2,18p' "$0"; exit 0 ;; esac

fonte=tools/captura/jitfix.c
cache="${XDG_CACHE_HOME:-$HOME/.cache}/galapago-captura"
alvo="$cache/jitfix.so"
if [ "${GALAPAGO_SEM_SHIM:-0}" != 1 ] && [ "$(uname -s)" = Linux ] && command -v gcc >/dev/null; then
  if [ ! -f "$alvo" ] || [ "$fonte" -nt "$alvo" ]; then
    mkdir -p "$cache"
    gcc -shared -fPIC -O2 -o "$alvo" "$fonte" -ldl
  fi
  export GALAPAGO_JITFIX="$alvo"
fi
exec node tools/captura/captura.mjs "$@"
