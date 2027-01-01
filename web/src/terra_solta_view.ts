import * as THREE from 'three';
import { compactarGeometria } from './atributos_compactos';
import { malhaDeCartoes } from './cartoes_chao_view';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { GLSL_COR_DA_PEDRA, GLSL_SOLO_DA_PECA, LER_SOLO, uniformsDasPedras } from './pedra_cor_view';
import { encadearRemendo, remendar } from './remendo';
import { malhaSolta } from './sim/terra_solta_malha';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import type { LoteTerra } from './sim/mapa/terra_solta';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';

/**
 * AS PEÇAS SOLTAS DA TERRA NA TELA (LC5b): o cascalho, a pedra pequena e o graveto do lote (`sim/mapa/terra_solta`), no
 * grupo `terra-solta` dentro da grama do chunk. Uma malha por chunk: a instância diz se é pedra ou graveto. Não projetam
 * sombra: a saia escura no pé as assenta na terra.
 */
export interface SistemaTerra {
  malhas(lote: LoteTerra, origem: readonly [number, number]): { malha: THREE.InstancedMesh; soltar(): void };
  /** Uma peça de tamanho zero, para compilar o programa no boot. */
  aquecer(): { malha: THREE.InstancedMesh; soltar(): void };
}

/** Quanto (u) a caixa do chunk passa das posições: o meio comprimento do maior graveto. */
const FOLGA = 0.5;
/** Quanto a saia vem à frente do chão na profundidade: a encosta não a fura. */
const SAIA_A_FRENTE = 0.00025;

const VERTICE_DECL = `${GLSL_SOLO_DA_PECA}attribute vec3 aGraveto;
attribute vec3 aGravetoN;
attribute float aParte;
varying float vParte;
varying float vGraveto;
varying float vAlto;
varying float vFofa;
`;
/** Quanto (0..1) da terra fofa a pedra leva na cor: com ela inteira, na mata a pedra sumia no chão. */
const SUJA = 0.3;
const NORMAL = `#include <beginnormal_vertex>
      #ifdef USE_INSTANCING_COLOR
        objectNormal = mix(objectNormal, aGravetoN, step(0.5, instanceColor.x));
      #endif`;
const VERTICE = `#include <begin_vertex>
      vPedra = vec3(0.0); vGraveto = 0.0; vFofa = 0.0; vParte = aParte;
      #ifdef USE_INSTANCING_COLOR
        vGraveto = step(0.5, instanceColor.x);
        transformed = mix(transformed, aGraveto, vGraveto);
        vFofa = instanceColor.z;
        vPedra = vec3(0.0, instanceColor.y, ${SUJA} * vFofa);
      #endif
      vAlto = transformed.y;
      #ifdef USE_INSTANCING
        ${LER_SOLO}
      #endif`;
const PROFUNDIDADE = `#include <project_vertex>
      gl_Position.z -= step(1.5, aParte) * ${SAIA_A_FRENTE} * gl_Position.w;`;
const FRAGMENTO_DECL = `varying float vParte;
varying float vGraveto;
varying float vAlto;
varying float vFofa;
${GLSL_COR_DA_PEDRA}`;
/** A casca do galho, a madeira da ponta quebrada e a terra escura no pé. */
const FRAGMENTO = `float tsCima = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      float tsMolha = 1.0 - 0.38 * vPedraSolo.g;
      vec3 tsPedra = corDaPedra(mix(0.5, 1.0, smoothstep(-0.5, 0.5, vAlto)) * 0.95, tsCima) * (1.0 + 0.45 * vFofa);
      vec3 tsMadeira = mix(vec3(0.23, 0.15, 0.09), vec3(0.46, 0.35, 0.235), vPedra.y);
      tsMadeira = mix(tsMadeira, vec3(0.52, 0.37, 0.21), step(0.5, vParte)) * mix(0.6, 1.0, smoothstep(-0.6, 0.8, vAlto)) * tsMolha * (1.0 + 0.6 * vFofa);
      tsMadeira = mix(tsMadeira, vec3(0.9, 0.94, 1.0), smoothstep(0.12, 0.4, vPedraSolo.r) * smoothstep(0.2, 0.6, tsCima));
      vec3 tsPe = mix(vec3(0.115, 0.075, 0.042), vec3(0.03, 0.019, 0.011), vFofa) * tsMolha;
      tsPe = mix(tsPe, vec3(0.62, 0.68, 0.78), smoothstep(0.12, 0.4, vPedraSolo.r));
      diffuseColor.rgb = mix(mix(tsPedra, tsMadeira, step(0.5, vGraveto)), tsPe, step(1.5, vParte));`;

/** O sistema: um material e uma geometria para todos os chunks. */
export function criarSistemaTerra(daGrama: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms): SistemaTerra {
  const mat = new THREE.MeshLambertMaterial(), m = malhaSolta(), geo = new THREE.BufferGeometry();
  mat.name = 'terra-solta';
  if (nuvens) comSombraDeNuvens(mat, nuvens);
  encadearRemendo(mat, 'terra-solta', (shader) => remendar(shader, {
    uniforms: uniformsDasPedras(daGrama),
    verticeDecl: VERTICE_DECL,
    vertice: [['#include <beginnormal_vertex>', NORMAL], ['#include <begin_vertex>', VERTICE], ['#include <project_vertex>', PROFUNDIDADE]],
    fragmentoDecl: FRAGMENTO_DECL,
    fragmento: [['#include <color_fragment>', FRAGMENTO], ['#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA]],
  }));
  for (const [nome, dados, n] of [['position', m.pedra, 3], ['normal', m.pedraN, 3], ['aGraveto', m.graveto, 3], ['aGravetoN', m.gravetoN, 3], ['aParte', m.parte, 1]] as const)
    geo.setAttribute(nome, new THREE.Float32BufferAttribute(dados, n));
  compactarGeometria(geo);
  const sistema: SistemaTerra = {
    malhas(lote, [x0, z0]) {
      const caixa = new THREE.Box3(new THREE.Vector3(x0 - FOLGA, lote.baixo - FOLGA, z0 - FOLGA), new THREE.Vector3(x0 + TAMANHO_CHUNK + FOLGA, lote.alto + FOLGA, z0 + TAMANHO_CHUNK + FOLGA));
      const malha = malhaDeCartoes('terra-solta', geo, mat, lote.matrizes, lote.dados, 0, lote.dados.length / 3, caixa);
      return { malha, soltar: () => malha.dispose() };
    },
    aquecer() {
      const a = sistema.malhas({ matrizes: new Float32Array(16), dados: new Float32Array(3), gravetos: [0, 0], baixo: 0, alto: 0 }, [0, 0]);
      // Desenha onde quer que a câmera esteja.
      a.malha.frustumCulled = false;
      return a;
    },
  };
  return sistema;
}
