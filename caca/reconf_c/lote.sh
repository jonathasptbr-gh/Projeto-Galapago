#!/bin/bash
# reconferência em HEAD: roda cada prova em série e guarda a saída
cd "$(dirname "$0")/../.."
R=$PWD
r(){ n=$1; d=$2; shift 2; ( cd "$R/$d" && echo "\$ node $*" && timeout 170 node "$@" 2>&1; echo "saida=$?" ) | cut -c1-900 > "$R/caca/reconf_c/$n.log"; echo "$n $(date +%T) $(tail -1 "$R/caca/reconf_c/$n.log")" >> "$R/caca/reconf_c/lote.log"; }
r AC4 . caca/agua_corpo/bote_dentro.mjs 7 1500
r R4C4 . caca/r4_chegar/bote.mjs 42
r R2SEQ1 caca/r2_sequencias dedo_parado.mjs 42 0
r R2SEQ2 caca/r2_sequencias ponte2.mjs 123 'x=48&z=-160'
r AC3a . caca/agua_corpo/altura.mjs 42 1 8
r AC3b . caca/agua_corpo/ponte_altura.mjs 42,7
r D3 caca r3_deslocamento/volta.mjs 42
r D4 caca r3_deslocamento/hesita.mjs 42
r D4b caca r3_deslocamento/carga.mjs
r C3 . caca/r3_combate/tiro_cancelado.mjs
r C5 . caca/r3_combate/fantasma.mjs 7
r AF2 . caca/r4_agua_funda/bote_na_agua.mjs
r AF3 . caca/r4_agua_funda/parede_submersa.mjs
r VIDA1 caca/vida off_volta.mjs
r INT2 . caca/interface/a_prefs_vida.mjs
r VIDA2 caca/vida morte_off.mjs
r INT8 . caca/interface/d_morte_erro.mjs
r ABAS caca/r2_boot_e_volta abas.mjs
r MORTA caca/r2_boot_e_volta morta.mjs
r COPA . caca/r4_fogo_raio/copa_e_chao.mjs
r BUF23 caca/desenho_buffers fogo_flora.mjs 42
r FOGO4 . caca/relevo_fogo/b_fruta_e_flash.mjs
r CRAT1 . caca/relevo_fogo/e_arvore_invisivel.mjs
r IMG1 . caca/r4_imagem/giro_cheia.mjs 42 25 240 480 60 4 167 -76
r JAN4 . caca/janela/t6_chuva.mjs 42 1 0 600 0
r DES1 caca/desenho_estado contexto.mjs
r DES1b caca/desenho_estado ida_volta.mjs
r INT3 . caca/interface/e2_offline_abertura.mjs 0
echo FIM >> caca/reconf_c/lote.log
