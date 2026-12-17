import * as THREE from 'three';

/**
 * D-L5: a leitura da sombra do sol com UMA amostra (o `texture` de um
 * `sampler2DShadow` já compara 2×2 texels com filtro), não as 5 do disco de
 * Vogel do PCF do three; a borda da sombra fica 1 texel mais dura. A grama a
 * usa sempre (`grama_view`); a copa T3 só no TESTE DE GPU (AC14,
 * `flora_sombra_medicao`). Sem a âncora (outra versão do three), fica o
 * trecho original.
 */
const SOMBRA_5_AMOSTRAS = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \) \* radius, shadowCoord\.z \) \) \+[\s\S]*?\) \* 0\.2;/;
export const SOMBRA_UMA_AMOSTRA = SOMBRA_5_AMOSTRAS.test(THREE.ShaderChunk.shadowmap_pars_fragment)
  ? THREE.ShaderChunk.shadowmap_pars_fragment.replace(SOMBRA_5_AMOSTRAS, 'shadow = texture( shadowMap, shadowCoord.xyz );')
  : '#include <shadowmap_pars_fragment>';
