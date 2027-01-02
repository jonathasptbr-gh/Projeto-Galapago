import * as THREE from 'three';
import { compactarGeometria } from './atributos_compactos';
import { malhaDeCartoes } from './cartoes_chao_view';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { glslCor } from './glsl_comum';
import { GLSL_QUEIMA } from './queima_grama';
import { encadearRemendo, remendar } from './remendo';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';
import { COR_PODRE, FOLHA_MOLHADA } from './sim/cor_do_chao';
import { FolhasSoltas, type MundoDasFolhas, type PassoDasFolhas } from './sim/folhas_soltas';
import { FORMAS_DE_FOLHA, PUNHADOS, atlasDasFolhas } from './sim/folha_cartao';
import { FOLHAGENS } from './sim/folhas_especie';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import { LADO_TRECHO_FOLHAS, TRECHOS_FOLHAS, coresDasFolhas, folhasNoChao, type LoteFolhas } from './sim/mapa/folhas_chao';
import { GLSL_VENTO_PORTE } from './sim/vento_porte';

/**
 * FOLHAS NO CHÃO NA TELA (R32): as peças do lote (`sim/mapa/folhas_chao`),
 * deitadas entre a grama no grupo `folhas-chao` dela. Usa os uniforms da grama
 * (o splat com neve e umidade, o vento e a queima) e nasce, some e se refaz com
 * ela. As que o corpo ou o vento levantam (`sim/folhas_soltas`) são desenhadas
 * numa malha só, enquanto voam. Não projeta sombra.
 */
export interface SistemaFolhas {
  /** As malhas de um lote; `origem` é o canto de mundo do chunk. */
  malhas(lote: LoteFolhas, origem: readonly [number, number]): { grupo: THREE.Group; soltar(): void };
  /** A malha das que estão no ar: uma para a cena toda. */
  readonly noAr: THREE.InstancedMesh;
  /** Um cartão de tamanho zero, para compilar o programa no boot. */
  aquecer(): { grupo: THREE.Group; soltar(): void };
}

/** As malhas vivas, com o `quando` de cada cartão, na ordem da queda. */
const vivas = new Map<THREE.InstancedMesh, Float32Array>();
/** x: até que `quando` já caiu; y: quanto apodreceu. */
const uFolhas = { value: new THREE.Vector2() };
let desenhado = -1;
/** As folhas que se levantam, de todos os lotes na tela. */
export const folhasSoltas = new FolhasSoltas();
let malhaNoAr: THREE.InstancedMesh | null = null;

const _ponto = new THREE.Vector3();

/** Quantos cartões do trecho já caíram. */
function caidos(dados: Float32Array, ate: number): number {
  let a = 0, b = dados.length / 3;
  while (a < b) {
    const m = (a + b) >> 1;
    if (dados[m * 3 + 1] < ate) a = m + 1; else b = m;
  }
  return a;
}

function contar(m: THREE.InstancedMesh, dados: Float32Array): void {
  m.count = caidos(dados, uFolhas.value.x);
  m.visible = m.count > 0;
}

/** As folhas na data (fração do ano): quantas estão no chão e quão podres. Chamada a cada quadro; só mexe nas malhas quando muda. */
export function atualizarFolhasDoChao(ano: number): void {
  const { ate, podre } = folhasNoChao(ano);
  const chave = Math.round(ate * 4096);
  uFolhas.value.y = podre;
  if (chave === desenhado) return;
  desenhado = chave;
  uFolhas.value.x = ate;
  for (const [m, dados] of vivas) contar(m, dados);
}

/** Até que data já caíram as folhas do chão (0: nenhuma) e quanto apodreceram. */
export function folhasDoChaoAgora(): { ate: number; podre: number } {
  return { ate: uFolhas.value.x, podre: uFolhas.value.y };
}

/** Um quadro das folhas que se movem: `p.solta` e `p.ate` completam-se aqui com o calendário. */
export function moverFolhasDoChao(dt: number, p: Omit<PassoDasFolhas, 'ate'>, mundo: MundoDasFolhas): void {
  const malha = malhaNoAr, [ate, podre] = uFolhas.value.toArray();
  if (!malha) return;
  folhasSoltas.passo(dt, { ...p, ate, solta: p.solta * (1 - 0.7 * podre) }, mundo);
  malha.count = folhasSoltas.voando;
  malha.visible = malha.count > 0;
  if (!malha.visible) return;
  for (const [a, n] of [[malha.instanceMatrix, 16], [malha.instanceColor!, 3]] as const) {
    a.clearUpdateRanges();
    a.addUpdateRange(0, malha.count * n);
    a.needsUpdate = true;
  }
}

/** Recorte do cartão. */
const ALFA = 0.42;
/** Em quanto tempo (fração do ano) o cartão chega ao tamanho dele: não aparece de estalo. */
const POUSA = 0.006;
/** Quanto (u) o vento arrasta a folha pousada e levanta a ponta dela. */
const VENTO = [0.02, 0.05] as const;
/** Quanto (u) a caixa do trecho passa das posições: a peça, a inclinação e o vento. A folha que pousa fora dela a estica. */
const FOLGA = 1.2;

const VERTICE_DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uVentoTime;
uniform vec2 uVentoDir;
uniform vec2 uFolhas;
uniform vec3 uFolhaSeca[${FOLHAGENS.length * 2}];
uniform float uFolhaForma[${FOLHAGENS.length}];
varying vec2 vFolhaUv;
varying vec3 vFolhaA;
varying vec3 vFolhaB;
varying vec4 vFolhaSolo;
varying float vFolhaVelha;
${GLSL_QUEIMA}${GLSL_VENTO_PORTE}`;
const VERTICE = `#include <begin_vertex>
      vFolhaUv = vec2(0.0); vFolhaA = vec3(0.0); vFolhaB = vec3(0.0); vFolhaSolo = vec4(0.0); vFolhaVelha = 0.0;
      #if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
      {
        vec3 flPonto = instanceMatrix[3].xyz;
        vec3 flMundo = (modelMatrix * vec4(flPonto, 1.0)).xyz;
        int flDesenho = int(instanceColor.x + 0.5);
        int flQual = flDesenho / ${PUNHADOS};
        // O sorteio é dos dados da peça, não do lugar: não muda enquanto ela voa.
        float flSorte = fract(sin(instanceColor.y * 912.9898 + instanceColor.z * 78.233) * 43758.5453);
        float flTom = 0.72 + 0.5 * fract(flSorte * 13.0);
        vFolhaA = uFolhaSeca[flQual * 2] * flTom;
        vFolhaB = uFolhaSeca[flQual * 2 + 1] * flTom;
        // LC5b: a que fica na terra o ano todo (SEMPRE_NO_CHAO) é velha: umas ainda claras, as outras já pardas.
        vFolhaVelha = step(instanceColor.y, -0.5) * (0.68 + 0.32 * fract(flSorte * 29.0));
        vFolhaUv = vec2((float(flDesenho - flQual * ${PUNHADOS}) + uv.x) / ${PUNHADOS.toFixed(1)}, (uFolhaForma[flQual] + uv.y) / ${FORMAS_DE_FOLHA.length.toFixed(1)});
        vec2 flUv = (flMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
        vFolhaSolo = texture2D(tSplat, flUv);
        // Pousa crescendo, e o que o fogo queimou some com o capim.
        // A que está no ar tem tamanho zero aqui (\`sim/folhas_soltas\`).
        transformed *= smoothstep(0.0, ${POUSA.toFixed(4)}, uFolhas.x - instanceColor.y) * smoothstep(0.45, 0.8, sobraDaQueima(flMundo.xz));
        // Do espaço da peça ao do mundo: o vento é somado lá.
        vec3 flVertice = mat3(instanceMatrix) * transformed;
        // O vento arrasta e levanta uma ponta; molhada, podre ou com neve, a folha pesa e fica.
        float flSolta = (1.0 - 0.8 * vFolhaSolo.g) * (1.0 - uFolhas.y) * (1.0 - smoothstep(0.05, 0.3, vFolhaSolo.r));
        float flVento = clamp(ventoPorte(flMundo.xz, flSorte * 6.28, 3.1, 0.3), -1.0, 1.0) * flSolta;
        vec2 flAnda = uVentoDir * flVento * ${VENTO[0].toFixed(2)};
        flVertice.y += abs(flVento) * ${VENTO[1].toFixed(2)} * uv.x * uv.y;
        // A neve e a chuva assentam a folha com a grama embaixo.
        flVertice.y -= instanceColor.z * max(0.7 * smoothstep(0.2, 0.6, vFolhaSolo.r), 0.35 * max(vFolhaSolo.g, uFolhas.y));
        flVertice.xz += flAnda;
        // O \`project_vertex\` ainda aplica a matriz da peça (eixos ortogonais).
        mat3 flR = mat3(instanceMatrix);
        transformed = vec3(dot(flR[0], flVertice) / max(dot(flR[0], flR[0]), 1e-9), dot(flR[1], flVertice) / max(dot(flR[1], flR[1]), 1e-9), dot(flR[2], flVertice) / max(dot(flR[2], flR[2]), 1e-9));
      }
      #endif`;

/**
 * A cor da folha seca: as duas da espécie pelo veio, o marrom de podre, o claro
 * do desenho e o molhado. Também pinta a folha que o vento do pulo levanta
 * (`ar_vento_view`).
 */
export const GLSL_COR_FOLHA_CHAO = `vec3 corFolhaNoChao(vec3 a, vec3 b, float veio, float claro, float podre, float umido) {
  vec3 cor = mix(a, b, veio);
  // Podre: o marrom escuro da terra, umas folhas antes das outras.
  cor = mix(cor, ${glslCor(COR_PODRE)}, podre * (0.72 + 0.24 * veio));
  return cor * (0.12 + 1.25 * claro) * (1.0 - ${FOLHA_MOLHADA.toFixed(1)} * umido);
}
`;

const FRAGMENTO_DECL = `uniform sampler2D tFolhas;
uniform vec2 uFolhas;
varying vec2 vFolhaUv;
varying vec3 vFolhaA;
varying vec3 vFolhaB;
varying vec4 vFolhaSolo;
varying float vFolhaVelha;
${GLSL_COR_FOLHA_CHAO}`;
const FRAGMENTO = `vec4 flTexel = texture2D(tFolhas, vFolhaUv, -0.5);
      if (flTexel.a < ${ALFA.toFixed(2)}) discard;
      vec3 flCor = corFolhaNoChao(vFolhaA, vFolhaB, flTexel.g, flTexel.r, max(uFolhas.y, vFolhaVelha), vFolhaSolo.g);
      diffuseColor.rgb = mix(flCor, vec3(0.9, 0.94, 1.0), 0.92 * smoothstep(0.12, 0.45, vFolhaSolo.r));`;
/** A luz do chão, igual nas duas faces: a mesma da grama. */
const NORMAL = `vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      vec3 nonPerturbedNormal = normal;`;

function texturaDasFolhas(): THREE.DataTexture {
  const a = atlasDasFolhas();
  const tex = new THREE.DataTexture(a.dados, a.largura, a.altura, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** O quadrado deitado, de lado 1. */
function geometriaDaFolha(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return compactarGeometria(g);
}

/** O sistema: um material e uma geometria para todos os chunks. */
export function criarSistemaFolhas(daGrama: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms): SistemaFolhas {
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  mat.name = 'folhas-chao';
  if (nuvens) comSombraDeNuvens(mat, nuvens);
  let atlas: THREE.DataTexture | null = null;
  const cores = coresDasFolhas();
  const proprios: Record<string, THREE.IUniform> = {
    uFolhas,
    uFolhaSeca: { value: Array.from({ length: cores.length / 3 }, (_, i) => new THREE.Vector3(...cores.slice(i * 3, i * 3 + 3))) },
    uFolhaForma: { value: FOLHAGENS.map((f) => FORMAS_DE_FOLHA.indexOf(f.forma)) },
  };
  encadearRemendo(mat, 'folhas-chao', (shader) => remendar(shader, {
    uniforms: { ...daGrama, ...proprios, tFolhas: { value: (atlas ??= texturaDasFolhas()) } },
    verticeDecl: VERTICE_DECL,
    vertice: [['#include <begin_vertex>', VERTICE]],
    fragmentoDecl: FRAGMENTO_DECL,
    fragmento: [
      ['#include <color_fragment>', FRAGMENTO],
      ['#include <normal_fragment_begin>', NORMAL],
      ['#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA],
    ],
  }));
  const geo = geometriaDaFolha();

  const montar = (lote: LoteFolhas, [x0, z0]: readonly [number, number], reage: boolean): ReturnType<SistemaFolhas['malhas']> => {
    const grupo = new THREE.Group();
    grupo.name = 'folhas-chao';
    grupo.matrixAutoUpdate = false;
    const todas: THREE.InstancedMesh[] = [], trechos: { m: THREE.InstancedMesh; de: number; ate: number; caixa: THREE.Box3 }[] = [];
    for (let t = 0; t < TRECHOS_FOLHAS; t++) {
      const de = lote.cortes[t], ate = lote.cortes[t + 1];
      if (ate <= de) continue;
      const tx = x0 + t * LADO_TRECHO_FOLHAS;
      const caixa = new THREE.Box3(
        new THREE.Vector3(tx - FOLGA, lote.alturas[t * 2] - FOLGA, z0 - FOLGA),
        new THREE.Vector3(tx + LADO_TRECHO_FOLHAS + FOLGA, lote.alturas[t * 2 + 1] + FOLGA, z0 + TAMANHO_CHUNK + FOLGA),
      );
      const m = malhaDeCartoes(`folhas-chao:${t}`, geo, mat, lote.matrizes, lote.dados, de, ate, caixa);
      const dados = lote.dados.subarray(de * 3, ate * 3);
      contar(m, dados);
      vivas.set(m, dados);
      todas.push(m);
      trechos.push({ m, de, ate, caixa });
    }
    if (todas.length) grupo.add(...todas);
    // A folha que saiu do lugar ou pousou: só a matriz dela sobe de novo.
    const mudou = (i: number): void => {
      const t = trechos.find((c) => i >= c.de && i < c.ate);
      if (!t) return;
      const o = i * 16;
      if (lote.matrizes[o] || lote.matrizes[o + 2]) t.caixa.expandByPoint(_ponto.set(lote.matrizes[o + 12], lote.matrizes[o + 13], lote.matrizes[o + 14]));
      t.m.instanceMatrix.addUpdateRange((i - t.de) * 16, 16);
      t.m.instanceMatrix.needsUpdate = true;
    };
    if (reage) folhasSoltas.entrar(lote, x0, z0, mudou);
    return { grupo, soltar: () => { if (reage) folhasSoltas.sair(lote, x0, z0); for (const m of todas) { vivas.delete(m); m.dispose(); } } };
  };
  const noAr = (malhaNoAr = new THREE.InstancedMesh(geo, mat, 0));
  noAr.name = 'folhas-chao:no-ar';
  noAr.instanceMatrix = new THREE.InstancedBufferAttribute(folhasSoltas.matrizes, 16).setUsage(THREE.DynamicDrawUsage);
  noAr.instanceColor = new THREE.InstancedBufferAttribute(folhasSoltas.dados, 3).setUsage(THREE.DynamicDrawUsage);
  noAr.receiveShadow = true;
  noAr.frustumCulled = false;
  noAr.visible = false;
  return {
    malhas: (lote, origem) => montar(lote, origem, true),
    noAr,
    aquecer: () => {
      const a = montar({ matrizes: new Float32Array(16), dados: new Float32Array(3), cortes: Uint32Array.of(0, 1, 1), alturas: new Float32Array(TRECHOS_FOLHAS * 2) }, [0, 0], false);
      // Desenha onde quer que a câmera esteja, em qualquer estação.
      for (const m of a.grupo.children as THREE.InstancedMesh[]) {
        vivas.delete(m);
        m.count = 1;
        m.visible = true;
        m.frustumCulled = false;
      }
      return a;
    },
  };
}
