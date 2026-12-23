#!/usr/bin/env bash
# SO="abas morta" roda só essas. Provas da caça dadas como corrigidas no CB2, na cópia ALVO. Uso: ALVO=<cópia> provas_cb2.sh <pasta de saída>
A=${ALVO:?}; O=${1:?}; P=${PESADO:-}
idx=$(basename "$(ls "$A"/web/dist/assets/index-*.js | head -1)" .js)
r() { local n=$1; shift; [ -n "${SO:-}" ] && [[ " $SO " != *" $n "* ]] && return; (cd "$A" && timeout 170 $P node "$@") > "$O/$n.txt" 2>&1; echo "$n saiu $?"; }
r abas caca/r2_boot_e_volta/abas.mjs
r off_volta caca/vida/off_volta.mjs
r prefs caca/interface/a_prefs_vida.mjs
r lixo_link caca/interface/g_lixo_link.mjs
r morte_off caca/vida/morte_off.mjs
r lua_pausa caca/vida/lua_pausa.mjs
r tres_dedos caca/interface/f_erro_tres_dedos.mjs
r rede_index caca/r4_celular/rede.mjs "$idx"
r rede_three caca/r4_celular/rede.mjs assets/three
r rede_lobo caca/r4_celular/rede.mjs models/Lobo
r rede_t3 caca/r4_celular/rede.mjs flora_t3
r sinal caca/r4_celular/sinal_fraco.mjs
r off_abertura caca/interface/e2_offline_abertura.mjs 0
r off_link caca/interface/e_offline.mjs
r som caca/interface/c_som.mjs rede
r morta caca/r2_boot_e_volta/morta.mjs
r contexto caca/desenho_estado/contexto.mjs
r contexto2 caca/desenho_estado/contexto2.mjs
