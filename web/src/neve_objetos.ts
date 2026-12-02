import * as THREE from 'three';
import { ALTURA, LARGURA, X0, Z0 } from './sim/natureza';

/**
 * NEVE NOS OBJETOS — a neve do chão pousando em pedras, troncos e troncos
 * caídos (ajuste de 2026-11-30, ponto 4 do pedido do operador).
 *
 * Até aqui a neve só existia no chão (`chao_view.ts`) e na casca de relevo
 * (`relevo_view.ts`): pedra e tronco ficavam pretos no meio de um mundo branco.
 * Este patch amostra o MESMO splat da `sim/superficie.ts` na posição de MUNDO
 * do objeto e mistura um branco-azulado onde a face aponta para cima e o chão
 * em volta já tem neve. Nada de material novo, textura nova ou malha nova: é um
 * `onBeforeCompile` num Lambert que já existe.
 *
 * Detalhes que importam:
 *
 * - **Encadeia o patch anterior**: a casca do `makeBarkMaterial` (`world.ts`) já tem o patch de
 *   vento (`casca-vento`). O `onBeforeCompile` de antes roda primeiro e a
 *   assinatura de programa é preservada como prefixo — sem isso os dois
 *   materiais dividiriam o mesmo programa em cache.
 * - **A âncora é o primeiro `#include <begin_vertex>`**: como o patch de vento
 *   substitui esse include por um bloco que começa com ele, o nosso código cai
 *   ANTES do deslocamento do vento. É o que se quer: a neve fica presa ao
 *   repouso do tronco e não escorrega a cada rajada.
 * - **Cobertura no fragmento**: amostrar o splat no vértice daria a borda reta
 *   dos triângulos (é o defeito que a casca de relevo acabou de perder). O
 *   `varying` leva só a posição e a normal; quem decide é o fragmento, com o
 *   limiar empurrado pelo ruído da textura de detalhe do chão.
 * - **Normal de MUNDO**: com `#ifdef USE_INSTANCING`, como no `chao_view.ts` —
 *   pedras, troncos e troncos caídos são os três `InstancedMesh`/`Mesh` da
 *   cena, e a normal de objeto não serve quando a matriz roda a instância.
 *
 * Números: `NEVE_PADRAO` abaixo. O `cfg` aceita tanto a seção solta
 * (`{ limiar_neve: 0.3 }`) quanto um JSON inteiro com `neve_objetos` na raiz ou
 * em `visual.neve_objetos` — então o `main` pode passar o `superficie.json` sem
 * saber de nada. Ausente ou inválido cai na reserva.
 */

/** Configuração lida do JSON; TUDO opcional, com reserva no `NEVE_PADRAO`. */
export interface NeveObjetosConfig {
  /** `normal.y` de mundo a partir do qual a face recebe neve (~0,35). */
  limiar_normal?: number;
  /** R do splat a partir do qual o chão em volta já tem neve (~0,12). */
  limiar_neve?: number;
  /** Cor do branco-azulado (linear). */
  cor?: [number, number, number];
  /** Quanto da cor da neve entra onde a cobertura é cheia (0–1). */
  forca?: number;
  /** Escala do detalhe na amostra do grão (amostras por unidade). */
  grao?: number;
  /** Amplitude (±) do ruído no limiar, em unidade de R do splat. */
  borda?: number;
}

/** A reserva (não há seção no JSON hoje: os números moram aqui). */
export const NEVE_PADRAO: Readonly<NeveObjetosConfig> = {
  limiar_normal: 0.35,
  limiar_neve: 0.12,
  cor: [0.9, 0.94, 1.0],
  forca: 1,
  grao: 2.6,
  borda: 0.12,
};

/** A configuração já validada (todos os campos presentes). */
interface Resolvido {
  limiar_normal: number;
  limiar_neve: number;
  cor: [number, number, number];
  forca: number;
  grao: number;
  borda: number;
}

/** Largura do `smoothstep` da neve em R (constante de shader, como o resto). */
const RAMPA = 0.22;

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Fração 0..1; lixo cai na reserva. */
function fracao(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return Math.min(1, Math.max(0, n));
}

/** Número positivo (grão); zero/negativo cai na reserva. */
function positivo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 ? n : padrao;
}

/** Cor 0..1 de três componentes. */
function triplo(v: unknown, padrao: [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [padrao[0], padrao[1], padrao[2]];
  return [
    fracao(v[0], padrao[0]),
    fracao(v[1], padrao[1]),
    fracao(v[2], padrao[2]),
  ];
}

/** Acha a seção do cfg: solta, `neve_objetos` na raiz ou `visual.neve_objetos`. */
function secao(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  const visual = registro(raiz.visual) ?? {};
  return registro(raiz.neve_objetos) ?? registro(visual.neve_objetos) ?? raiz;
}

/** Resolve o cfg parcial contra o `NEVE_PADRAO` (nada quebra com lixo). */
export function lerNeveObjetos(cfg: unknown): Resolvido {
  const c = secao(cfg);
  const p = NEVE_PADRAO;
  return {
    limiar_normal: fracao(c.limiar_normal, p.limiar_normal!),
    limiar_neve: fracao(c.limiar_neve, p.limiar_neve!),
    cor: triplo(c.cor, p.cor!),
    forca: fracao(c.forca, p.forca!),
    grao: positivo(c.grao, p.grao!),
    // O ruído nunca pode virar a rampa: com borda > RAMPA o par do smoothstep
    // sairia em ordem trocada (metade da neve sumiria).
    borda: Math.min(fracao(c.borda, p.borda!), RAMPA * 0.9),
  };
}

// --- shader ----------------------------------------------------------------

const VERTICE_DECL = `varying vec2 vNeveXZ;
varying float vNeveUp;
`;

/**
 * Depois do `begin_vertex`: posição e normal de MUNDO do objeto. O
 * `#ifdef USE_INSTANCING` é o do chão: pedras e troncos são instanciados, o
 * tronco caído não.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      mat4 neveMatriz = modelMatrix;
      vec3 neveNormal = objectNormal;
      #ifdef USE_INSTANCING
        neveMatriz = modelMatrix * instanceMatrix;
        neveNormal = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;
      #endif
      vNeveXZ = (neveMatriz * vec4(transformed, 1.0)).xz;
      vNeveUp = normalize(neveNormal).y;`;

const FRAGMENTO_DECL = `uniform sampler2D tSplat;
uniform sampler2D tDetalhe;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
uniform float uNeveLimiar;
uniform float uNeveNormal;
uniform float uNeveForca;
uniform float uNeveGrao;
uniform float uNeveBorda;
uniform vec3 uNeveCor;
varying vec2 vNeveXZ;
varying float vNeveUp;
`;

/**
 * No `color_fragment` (a cor do material e a do vértice já entraram): o splat
 * é amostrado na posição de mundo do objeto; a neve entra só na face virada
 * para cima e onde o chão em volta já tem neve. A borda é o ruído do detalhe
 * empurrando o limiar — o mesmo truque do chão e da casca.
 */
const FRAGMENTO_CODIGO = `#include <color_fragment>
      vec2 neveUv = (vNeveXZ - uChaoOrigem) / max(uChaoTam, vec2(0.001));
      vec4 neveSp = texture2D(tSplat, neveUv);
      float neveGrao = texture2D(tDetalhe, vNeveXZ * uNeveGrao).r;
      float neveRuido = (neveGrao - 0.5) * 2.0 * uNeveBorda;
      float neveAcima = smoothstep(uNeveNormal - 0.15, uNeveNormal + 0.25, vNeveUp);
      float neveCobre = smoothstep(uNeveLimiar + neveRuido, uNeveLimiar + ${RAMPA.toFixed(2)} + neveRuido, neveSp.r) * neveAcima;
      vec3 neveCor = uNeveCor * (0.92 + 0.16 * neveGrao);
      diffuseColor.rgb = mix(diffuseColor.rgb, neveCor, clamp(neveCobre * uNeveForca, 0.0, 1.0));`;

/**
 * Aplica a neve num `MeshLambertMaterial` que já pode ter outro patch (o vento
 * do `barkMat`): o `onBeforeCompile` de antes roda primeiro e não é alterado.
 *
 * `chao` são os uniforms VIVOS do `chao_view.ts` — splat, detalhe, canto e
 * tamanho entram por REFERÊNCIA, então o upload do splat continua sendo um só.
 * Devolve os uniforms criados (útil para prova e para ajuste em tempo real).
 */
export function aplicarNeveNoObjeto(
  mat: THREE.Material,
  chao: Record<string, THREE.IUniform>,
  cfg?: unknown
): Record<string, THREE.IUniform> {
  const c = lerNeveObjetos(cfg);

  const uniforms: Record<string, THREE.IUniform> = {
    tSplat: chao.tSplat ?? { value: null },
    tDetalhe: chao.tDetalhe ?? { value: null },
    uChaoOrigem: chao.uChaoOrigem ?? { value: new THREE.Vector2(X0, Z0) },
    uChaoTam: chao.uChaoTam ?? { value: new THREE.Vector2(LARGURA, ALTURA) },
    uNeveLimiar: { value: c.limiar_neve },
    uNeveNormal: { value: c.limiar_normal },
    uNeveForca: { value: c.forca },
    uNeveGrao: { value: c.grao },
    uNeveBorda: { value: c.borda },
    uNeveCor: { value: new THREE.Vector3(c.cor[0], c.cor[1], c.cor[2]) },
  };

  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(uniforms)) shader.uniforms[nome] = uniforms[nome];

    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);
    shader.fragmentShader = FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', FRAGMENTO_CODIGO);
  };

  // Programa próprio sem perder a chave do patch anterior (o vento do tronco).
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|neve-obj`;

  return uniforms;
}
