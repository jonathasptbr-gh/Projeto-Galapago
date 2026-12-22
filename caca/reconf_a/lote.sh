#!/bin/bash
# Reconferência: roda as provas de navegador uma a uma.
cd "$(dirname "$0")"; L=$PWD; W=$L/../..
r(){ id=$1; dir=$2; shift 2; s=$(date +%s); (cd $W/$dir && timeout 170 "$@" > $L/$id.log 2>&1); echo "$id rc=$? $(( $(date +%s)-s ))s" >> $L/lote.log; }
r CRAT-1 . node caca/relevo_fogo/e_arvore_invisivel.mjs
r FOGO-4 . node caca/relevo_fogo/b_fruta_e_flash.mjs
r BUF-3 caca/desenho_buffers node fogo_flora.mjs 42
r VIDA-4a caca/vida node apagada_dedo.mjs
r VIDA-4b caca/vida node lua_pausa.mjs
r NEC-2 . node caca/r2_necessidades_longo/exausta_traco.mjs 7 rel
r FAU-1 . node caca/r2_fauna/ave_vento.mjs 42 100
r FAU-7 . node caca/r2_fauna/ave_agua.mjs
r VIDA-2 caca/vida node morte_off.mjs
r GEST-7 caca/gestos node morte.mjs
r GEST-3 caca/gestos node barra_dedos.mjs
r DESENHO-2 caca/desenho_estado node contexto2.mjs
r GEST-1 caca/gestos node traco_rapido.mjs
r GEST-5 caca/gestos node comida_troca.mjs
r JAN-1 . node caca/janela/t3_toque_comida.mjs 42
r FAU-9 . node caca/r2_fauna/corre_agua.mjs
r AC-1 . node caca/agua_corpo/rastro_hz.mjs 42
r AC-3a . node caca/agua_corpo/altura.mjs 42 1 8
r AC-3b . node caca/agua_corpo/ponte_altura.mjs 42,7
r R2SEQ-2 caca/r2_sequencias node ponte2.mjs 123 'x=48&z=-160'
r CF2 . node caca/r2_controle_fino/camera_auto.mjs barra 1
r CF4 . node caca/r2_controle_fino/duplo.mjs
r CF6 . node caca/r2_controle_fino/teclado.mjs 0
r neve caca/r2_boot_e_volta node neve.mjs
r INT-1 . node caca/interface/f_erro_tres_dedos.mjs
r INT-3 . node caca/interface/e2_offline_abertura.mjs 0
r INT-6 . node caca/interface/a_prefs_vida.mjs
r FAU-5 . node caca/r2_fauna/empurrao.mjs
r AGD6 . node caca/r2_agua_desenho/vau_seco.mjs 1
r AGD3 . node caca/r2_agua_desenho/nublado.mjs
r QUADRO-1 . node caca/quadro/tremor.mjs
r QUADRO-3 . node caca/quadro/planejar.mjs
r CAM-2 . node caca/camera/borda.mjs 780 360 rota 45
r JAN-4 . node caca/janela/t6_chuva.mjs 42 1 0 600 0
r CLIMA-1 caca/clima_tempo node luz_salta.mjs
r BUF-1 caca/desenho_buffers node frutos_derrubar.mjs
echo FIM >> $L/lote.log
