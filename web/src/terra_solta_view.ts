import * as THREE from 'three';
import { compactarGeometria } from './atributos_compactos';
import { malhaDeCartoes } from './cartoes_chao_view';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { GLSL_COR_DA_PEDRA, GLSL_SOLO_DA_PECA, LER_SOLO, uniformsDasPedras } from './pedra_cor_view';
import { GLSL_QUEIMA, UNIFORMES_QUEIMA } from './queima_grama';
import { encadearRemendo, remendar } from './remendo';
import { malhaSolta, type FeitioDaPeca } from './sim/terra_solta_malha';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import { DADOS_DA_PECA, GALHO_NO_CAPIM, type LoteTerra } from './sim/mapa/terra_solta';
import { TerraSolta } from './sim/terra_solta_mov';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';

/**
 * AS PEÇAS DA TERRA NA TELA (LC5b): a pedra e o graveto, presos e soltos, e o galho pousado no capim do lote
 * (`sim/mapa/terra_solta`), no grupo `terra-solta` dentro da grama do chunk. Uma malha por chunk: a instância diz qual é.
 * Não projetam sombra: o pé, mais escuro, assenta a que está na terra.
 */
export interface SistemaTerra {
  malhas(lote: LoteTerra, origem: readonly [number, number]): { malha: THREE.InstancedMesh; soltar(): void };
  /** As que se movem, de todos os lotes na tela, e a malha delas: uma para a cena toda. */
  readonly soltas: TerraSolta;
  readonly movendo: THREE.InstancedMesh;
  /** A altura da câmera: de longe, a peça parada é desenhada mais simples. */
  verDe(altura: number): void;
  /** Um quadro delas. */
  mover(...passo: Parameters<TerraSolta['passo']>): void;
  /** Uma peça de tamanho zero, para compilar o programa no boot. */
  aquecer(): { malha: THREE.InstancedMesh; soltar(): void };
}

/** Quanto (u) a caixa do chunk passa das posições: o meio comprimento do maior graveto. */
const FOLGA = 0.5;
/** Com a câmera mais alta que isto (`CameraRig.height`) a maior pedra tem menos de um dedo na tela, e o cascalho 3 px: a malha simples não se distingue. */
const DE_LONGE = 12;

const VERTICE_DECL = `${GLSL_SOLO_DA_PECA}attribute vec3 aGraveto;
attribute vec3 aGravetoN;
attribute float aParte;
varying float vParte;
varying float vGraveto;
varying float vAlto;
varying float vFofa;
${GLSL_QUEIMA}`;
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
        #ifdef USE_INSTANCING_COLOR
          // O galho pousado no capim desce com ele: o que o fogo ou o corte levou, e a neve e a chuva deitam.
          if (instanceColor.x >= ${GALHO_NO_CAPIM.toFixed(1)}) {
            float tsDeita = max(1.0 - sobraDaQueima((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz), max(0.7 * smoothstep(0.2, 0.6, vPedraSolo.r), 0.35 * vPedraSolo.g));
            transformed.y -= (instanceColor.x - ${GALHO_NO_CAPIM.toFixed(1)}) * tsDeita / max(length(instanceMatrix[1].xyz), 1e-4);
          }
        #endif
      #endif`;
const FRAGMENTO_DECL = `varying float vParte;
varying float vGraveto;
varying float vAlto;
varying float vFofa;
${GLSL_COR_DA_PEDRA}`;
/** A casca do galho e a madeira da ponta quebrada. */
const FRAGMENTO = `float tsCima = dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      float tsMolha = 1.0 - 0.38 * vPedraSolo.g;
      vec3 tsPedra = corDaPedra(mix(0.5, 1.0, smoothstep(-0.5, 0.5, vAlto)) * 0.95, tsCima) * (1.0 + 1.1 * vFofa);
      vec3 tsMadeira = mix(vec3(0.19, 0.11, 0.06), vec3(0.34, 0.215, 0.12), vPedra.y);
      tsMadeira = mix(tsMadeira, vec3(0.44, 0.29, 0.16), step(0.5, vParte)) * mix(0.6, 1.0, smoothstep(-0.6, 0.8, vAlto)) * tsMolha * (1.0 + 0.9 * vFofa);
      tsMadeira = mix(tsMadeira, vec3(0.9, 0.94, 1.0), smoothstep(0.12, 0.4, vPedraSolo.r) * smoothstep(0.2, 0.6, tsCima));
      diffuseColor.rgb = mix(tsPedra, tsMadeira, step(0.5, vGraveto));`;

const _ponto = new THREE.Vector3();

function geometriaDaPeca(feitio: FeitioDaPeca): THREE.BufferGeometry {
  const m = malhaSolta(feitio), geo = new THREE.BufferGeometry();
  for (const [nome, dados, n] of [['position', m.pedra, 3], ['normal', m.pedraN, 3], ['aGraveto', m.graveto, 3], ['aGravetoN', m.gravetoN, 3], ['aParte', m.parte, 1]] as const)
    geo.setAttribute(nome, new THREE.Float32BufferAttribute(dados, n));
  return compactarGeometria(geo);
}

/** O sistema: um material e as geometrias, comuns a todos os chunks: de perto, de longe e a das que se movem. */
export function criarSistemaTerra(daGrama: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms): SistemaTerra {
  const mat = new THREE.MeshLambertMaterial(), perto = geometriaDaPeca('parada'), distante = geometriaDaPeca('longe'), soltas = new TerraSolta(), movendo = new THREE.InstancedMesh(geometriaDaPeca('rola'), mat, 0);
  const naTela = new Set<THREE.InstancedMesh>();
  let geo = perto;
  mat.name = 'terra-solta';
  if (nuvens) comSombraDeNuvens(mat, nuvens);
  encadearRemendo(mat, 'terra-solta', (shader) => remendar(shader, {
    uniforms: { ...uniformsDasPedras(daGrama), ...UNIFORMES_QUEIMA },
    verticeDecl: VERTICE_DECL,
    vertice: [['#include <beginnormal_vertex>', NORMAL], ['#include <begin_vertex>', VERTICE]],
    fragmentoDecl: FRAGMENTO_DECL,
    fragmento: [['#include <color_fragment>', FRAGMENTO], ['#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA]],
  }));
  movendo.name = 'terra-solta:movendo';
  movendo.instanceMatrix = new THREE.InstancedBufferAttribute(soltas.matrizes, 16).setUsage(THREE.DynamicDrawUsage);
  movendo.instanceColor = new THREE.InstancedBufferAttribute(soltas.dados, DADOS_DA_PECA).setUsage(THREE.DynamicDrawUsage);
  movendo.receiveShadow = true;
  movendo.frustumCulled = false;
  movendo.visible = false;
  const montar = (lote: LoteTerra, x0: number, z0: number): { malha: THREE.InstancedMesh; caixa: THREE.Box3 } => {
    const caixa = new THREE.Box3(new THREE.Vector3(x0 - FOLGA, lote.baixo - FOLGA, z0 - FOLGA), new THREE.Vector3(x0 + TAMANHO_CHUNK + FOLGA, lote.alto + FOLGA, z0 + TAMANHO_CHUNK + FOLGA));
    return { malha: malhaDeCartoes('terra-solta', geo, mat, lote.matrizes, lote.dados, 0, lote.dados.length / DADOS_DA_PECA, caixa), caixa };
  };
  return {
    soltas,
    movendo,
    malhas(lote, [x0, z0]) {
      const { malha, caixa } = montar(lote, x0, z0), m = lote.matrizes;
      // A que saiu do lugar ou parou: só ela sobe de novo.
      soltas.entrar(lote, x0, z0, (i) => {
        const o = i * 16;
        if (m[o] || m[o + 2]) caixa.expandByPoint(_ponto.set(m[o + 12], m[o + 13], m[o + 14]));
        malha.instanceMatrix.addUpdateRange(o, 16);
        malha.instanceMatrix.needsUpdate = true;
        // O galho que foi parar na terra nua fica mais baixo, e o número dele diz isso.
        if (lote.dados[i * DADOS_DA_PECA] < GALHO_NO_CAPIM) return;
        malha.instanceColor!.addUpdateRange(i * DADOS_DA_PECA, DADOS_DA_PECA);
        malha.instanceColor!.needsUpdate = true;
      });
      naTela.add(malha);
      return { malha, soltar: () => { soltas.sair(lote, x0, z0); naTela.delete(malha); malha.dispose(); } };
    },
    verDe(altura) {
      const certa = altura > DE_LONGE ? distante : perto;
      if (certa === geo) return;
      geo = certa;
      for (const m of naTela) m.geometry = geo;
    },
    mover(...passo) {
      soltas.passo(...passo);
      movendo.count = soltas.movendo;
      movendo.visible = movendo.count > 0;
      if (!movendo.visible) return;
      for (const [a, n] of [[movendo.instanceMatrix, 16], [movendo.instanceColor!, DADOS_DA_PECA]] as const) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, movendo.count * n);
        a.needsUpdate = true;
      }
    },
    aquecer() {
      const { malha } = montar({ matrizes: new Float32Array(16), dados: new Float32Array(DADOS_DA_PECA), gravetos: [0, 0], baixo: 0, alto: 0 }, 0, 0);
      // Desenha onde quer que a câmera esteja.
      malha.frustumCulled = false;
      return { malha, soltar: () => malha.dispose() };
    },
  };
}
