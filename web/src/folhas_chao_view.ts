import * as THREE from 'three';
import { compactarGeometria } from './atributos_compactos';
import { malhaDeCartoes } from './cartoes_chao_view';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { GLSL_QUEIMA } from './queima_grama';
import { encadearRemendo, remendar } from './remendo';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';
import { FORMAS_DE_FOLHA, PUNHADOS, atlasDasFolhas } from './sim/folha_cartao';
import { FOLHAGENS } from './sim/folhas_especie';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import { FOLHAS_CHAO, LADO_TRECHO_FOLHAS, TRECHOS_FOLHAS, coresDasFolhas, folhasNoChao, type LoteFolhas } from './sim/mapa/folhas_chao';
import { GLSL_PASSAGEM } from './sim/passagem';
import { GLSL_VENTO_PORTE } from './sim/vento_porte';

/**
 * FOLHAS NO CHÃO NA TELA (R32): os cartões do lote (`sim/mapa/folhas_chao`),
 * deitados por cima da grama no grupo `folhas-chao` dela. Usa os uniforms da
 * grama (o splat com neve, umidade e pegada, o vento, a passagem e a queima) e
 * nasce, some e se refaz com ela. Não projeta sombra.
 */
export interface SistemaFolhas {
  /** As malhas de um lote; `origem` é o canto de mundo do chunk. */
  malhas(lote: LoteFolhas, origem: readonly [number, number]): { grupo: THREE.Group; soltar(): void };
  /** Um cartão de tamanho zero, para compilar o programa no boot. */
  aquecer(): { grupo: THREE.Group; soltar(): void };
}

/** As malhas vivas, com o `quando` de cada cartão, na ordem da queda. */
const vivas = new Map<THREE.InstancedMesh, Float32Array>();
/** x: até que `quando` já caiu; y: quanto apodreceu. */
const uFolhas = { value: new THREE.Vector2() };
let desenhado = -1;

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
  m.count = FOLHAS_CHAO.ligado ? caidos(dados, uFolhas.value.x) : 0;
  m.visible = m.count > 0;
}

/** As folhas na data (fração do ano): quantas estão no chão e quão podres. Chamada a cada quadro; só mexe nas malhas quando muda. */
export function atualizarFolhasDoChao(ano: number): void {
  const { ate, podre } = folhasNoChao(ano);
  const chave = FOLHAS_CHAO.ligado ? Math.round(ate * 4096) : 0;
  uFolhas.value.y = podre;
  if (chave === desenhado) return;
  desenhado = chave;
  uFolhas.value.x = ate;
  for (const [m, dados] of vivas) contar(m, dados);
}

/** Recorte do cartão. */
const ALFA = 0.42;
/** Em quanto tempo (fração do ano) o cartão chega ao tamanho dele: não aparece de estalo. */
const POUSA = 0.006;
/** Quanto (u) a passagem do animal afasta a folha, e quanto a pegada a segura afastada. */
const AFASTA = [0.42, 0.2] as const;
/** Passo (u) do gradiente da pegada, o da grama. */
const PASSO_PEGADA = 0.35;
/** Quanto (u) o vento arrasta o cartão e levanta a ponta dele. */
const VENTO = [0.1, 0.09] as const;
/** Quanto (u) a caixa do trecho passa das posições: o cartão, a inclinação e o que o vento e a passagem deslocam. */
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
${GLSL_QUEIMA}${GLSL_VENTO_PORTE}${GLSL_PASSAGEM}`;
const VERTICE = `#include <begin_vertex>
      vFolhaUv = vec2(0.0); vFolhaA = vec3(0.0); vFolhaB = vec3(0.0); vFolhaSolo = vec4(0.0);
      #if defined(USE_INSTANCING) && defined(USE_INSTANCING_COLOR)
      {
        vec3 flPonto = instanceMatrix[3].xyz;
        vec3 flMundo = (modelMatrix * vec4(flPonto, 1.0)).xyz;
        int flQual = int(instanceColor.x + 0.5);
        float flSorte = fract(sin(dot(flPonto.xz, vec2(12.9898, 78.233))) * 43758.5453);
        vFolhaA = uFolhaSeca[flQual * 2];
        vFolhaB = uFolhaSeca[flQual * 2 + 1];
        vFolhaUv = vec2((floor(flSorte * ${PUNHADOS.toFixed(1)}) + uv.x) / ${PUNHADOS.toFixed(1)}, (uFolhaForma[flQual] + uv.y) / ${FORMAS_DE_FOLHA.length.toFixed(1)});
        vec2 flUv = (flMundo.xz - uChaoOrigem) / max(uChaoTam, vec2(0.001));
        vFolhaSolo = texture2D(tSplat, flUv);
        float flPegada = smoothstep(0.08, 0.4, vFolhaSolo.a);
        // Pousa crescendo, e o que o fogo queimou some com o capim.
        transformed *= smoothstep(0.0, ${POUSA.toFixed(4)}, uFolhas.x - instanceColor.y) * smoothstep(0.45, 0.8, sobraDaQueima(flMundo.xz));
        // Do espaço da peça ao do mundo: o desenho e o empurrão são somados lá.
        vec3 flVertice = mat3(instanceMatrix) * transformed;
        vec2 flAnda = passagemEm(flMundo.xz) * ${AFASTA[0].toFixed(2)};
        flVertice.y += length(flAnda) * 0.25 * uv.x;
        if (flPegada > 0.0) {
          vec2 flPasso = vec2(${PASSO_PEGADA.toFixed(2)}) / max(uChaoTam, vec2(0.001));
          vec2 flBorda = vec2(texture2D(tSplat, flUv - vec2(flPasso.x, 0.0)).a, texture2D(tSplat, flUv - vec2(0.0, flPasso.y)).a) - vFolhaSolo.a;
          flAnda += normalize(flBorda + (vec2(flSorte, fract(flSorte * 7.0)) - 0.5) * 0.1) * ${AFASTA[1].toFixed(2)} * flPegada;
        }
        // O vento arrasta e levanta uma ponta; molhada, podre ou com neve, a folha pesa e fica.
        float flSolta = (1.0 - 0.8 * vFolhaSolo.g) * (1.0 - uFolhas.y) * (1.0 - smoothstep(0.05, 0.3, vFolhaSolo.r));
        float flVento = clamp(ventoPorte(flMundo.xz, flSorte * 6.28, 3.1, 0.3), -1.0, 1.0) * flSolta;
        flAnda += uVentoDir * flVento * ${VENTO[0].toFixed(2)};
        flVertice.y += abs(flVento) * ${VENTO[1].toFixed(2)} * uv.x * uv.y;
        // A neve, a chuva e a pata assentam a folha com a grama embaixo.
        flVertice.y -= instanceColor.z * max(0.75 * flPegada, max(0.7 * smoothstep(0.2, 0.6, vFolhaSolo.r), 0.35 * max(vFolhaSolo.g, uFolhas.y)));
        flVertice.xz += flAnda;
        // O \`project_vertex\` ainda aplica a matriz da peça (eixos ortogonais).
        mat3 flR = mat3(instanceMatrix);
        transformed = vec3(dot(flR[0], flVertice) / dot(flR[0], flR[0]), dot(flR[1], flVertice) / dot(flR[1], flR[1]), dot(flR[2], flVertice) / dot(flR[2], flR[2]));
      }
      #endif`;

const FRAGMENTO_DECL = `uniform sampler2D tFolhas;
uniform vec2 uFolhas;
varying vec2 vFolhaUv;
varying vec3 vFolhaA;
varying vec3 vFolhaB;
varying vec4 vFolhaSolo;
`;
const FRAGMENTO = `vec4 flTexel = texture2D(tFolhas, vFolhaUv, -0.5);
      if (flTexel.a < ${ALFA.toFixed(2)}) discard;
      vec3 flCor = mix(vFolhaA, vFolhaB, flTexel.g);
      // Podre: o marrom escuro da terra, umas folhas antes das outras.
      flCor = mix(flCor, vec3(0.075, 0.043, 0.022), uFolhas.y * (0.72 + 0.24 * flTexel.g));
      flCor *= 0.12 + 1.25 * flTexel.r;
      flCor *= 1.0 - 0.4 * vFolhaSolo.g;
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

  const malhas: SistemaFolhas['malhas'] = (lote, [x0, z0]) => {
    const grupo = new THREE.Group();
    grupo.name = 'folhas-chao';
    grupo.matrixAutoUpdate = false;
    const todas: THREE.InstancedMesh[] = [];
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
    }
    if (todas.length) grupo.add(...todas);
    return { grupo, soltar: () => { for (const m of todas) { vivas.delete(m); m.dispose(); } } };
  };
  return {
    malhas,
    aquecer: () => {
      const a = malhas({ matrizes: new Float32Array(16), dados: new Float32Array(3), cortes: Uint32Array.of(0, 1, 1), alturas: new Float32Array(TRECHOS_FOLHAS * 2) }, [0, 0]);
      // Desenha onde quer que a câmera esteja, em qualquer estação e com o botão desligado.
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
