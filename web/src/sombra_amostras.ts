import * as THREE from 'three';
import { GLSL_UNIFORMS_MISTURA } from './sombra_mistura';

/**
 * QUANTAS AMOSTRAS CADA MATERIAL LÊ DA SOMBRA DO SOL, e de qual dos dois mapas
 * (`sombra_mistura`). As leituras são as mesmas de um mapa só, repartidas:
 *
 * - com as 5 do disco de Vogel (o PCF do three), as primeiras vêm do mapa de
 *   antes e o resto do novo. O ruído por pixel arredonda quantas, e a ordem
 *   intercala centro e borda do disco. Dois laços, e não um desvio por amostra:
 *   assim o driver não tem como ler os dois mapas e jogar um fora. Eles têm
 *   limite fixo e saem no `break`: o Chrome do Windows (D3D) não compila leitura
 *   de sombra em laço de voltas variáveis;
 * - D-L5: com UMA (o `texture` de um `sampler2DShadow` já compara 2×2 texels com
 *   filtro; a borda fica 1 texel mais dura), o ruído escolhe o mapa. Leem assim
 *   a grama, as folhas e as pedras do chão.
 *
 * As âncoras são o texto do three; sem elas (outra versão), fica o trecho dele.
 */
const ASSINATURA = /float getShadow\(\s*sampler2DShadow/;
const AS_5 = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \) \* radius, shadowCoord\.z \) \) \+[\s\S]*?\) \* 0\.2;/;

const RUIDO = 'interleavedGradientNoise( gl_FragCoord.yx + 17.0 )';
const NO_ANTES = '( uSombraAntes[ 0 ] * vec4( shadowCoord.xyz, 1.0 ) ).xyz';
const CINCO = `
        int doAntes = int( 5.0 * uPesoAntes[ 0 ] + ${RUIDO} );
        shadow = 0.0;
        if ( doAntes > 0 ) {
          highp vec3 antes = ${NO_ANTES};
          for ( int j = 0; j < 5; j ++ ) {
            if ( j >= doAntes ) break;
            shadow += texture( tSombraAntes[ 0 ], vec3( antes.xy + vogelDiskSample( ( j * 3 ) % 5, 5, phi ) * radius, antes.z ) );
          }
        }
        for ( int j = 4; j >= 0; j -- ) {
          if ( j < doAntes ) break;
          shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ( j * 3 ) % 5, 5, phi ) * radius, shadowCoord.z ) );
        }
        shadow *= 0.2;`;
const UMA = `
        if ( ${RUIDO} < uPesoAntes[ 0 ] ) shadow = texture( tSombraAntes[ 0 ], ${NO_ANTES} );
        else shadow = texture( shadowMap, shadowCoord.xyz );`;

const DO_THREE = THREE.ShaderChunk.shadowmap_pars_fragment;
const TEM_ANCORA = ASSINATURA.test(DO_THREE) && AS_5.test(DO_THREE);
const trocar = (leitura: string): string => DO_THREE
  .replace(AS_5, () => leitura)
  .replace(ASSINATURA, (f) => `${GLSL_UNIFORMS_MISTURA}\n\t\t${f}`);

/** O trecho da sombra para quem lê uma amostra só. */
export const SOMBRA_UMA_AMOSTRA = TEM_ANCORA ? trocar(UMA) : '#include <shadowmap_pars_fragment>';
/** A leitura dos dois mapas está de pé (sem as âncoras, a sombra segue com um mapa só). */
export const LE_OS_DOIS_MAPAS = TEM_ANCORA;
// As duas trocas saem do texto original: a de 5 no lugar do trecho do three, para todo material, só depois da de 1.
if (TEM_ANCORA) THREE.ShaderChunk.shadowmap_pars_fragment = trocar(CINCO);
