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

/** A amostra `i` do disco do three (a de `SOMBRA_5_AMOSTRAS`). */
const amostra = (i: number): string => `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, 5, phi ) * radius, shadowCoord.z ) )`;
/**
 * DS1 [medição]: duas amostras do mesmo disco, as mais de fora; se as duas dizem
 * tudo aceso ou tudo na sombra, bastam. Senão é borda: entram as outras três, e
 * a conta é a de hoje. Só a etapa `copas-sombra-so-na-borda` a usa.
 */
export const SOMBRA_SO_NA_BORDA = SOMBRA_5_AMOSTRAS.test(THREE.ShaderChunk.shadowmap_pars_fragment)
  ? THREE.ShaderChunk.shadowmap_pars_fragment.replace(SOMBRA_5_AMOSTRAS, `shadow = ${amostra(3)} + ${amostra(4)};
				if ( shadow > 0.0 && shadow < 2.0 ) shadow = ( shadow + ${amostra(0)} + ${amostra(1)} + ${amostra(2)} ) * 0.2;
				else shadow *= 0.5;`)
  : '#include <shadowmap_pars_fragment>';
