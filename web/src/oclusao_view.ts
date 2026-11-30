import * as THREE from 'three';

/**
 * OCLUSÃO DA VEGETAÇÃO — UM CONE SÓ, NOS DOIS ZOOMS (revisão de 2026-12-01).
 *
 * O cone do zoom PRÓXIMO está aprovado e continua o mesmo; esta revisão levou o
 * MESMO cone para o zoom AFASTADO, com uma diferença só: o COMPRIMENTO. Perto,
 * o cone vai até a câmera (é o de sempre); longe, ele para bem antes, e o
 * alcance cresce com o zoom — quanto mais perto, mais longe o cone chega, até
 * encostar na câmera.
 *
 * 1. CONE (todos os zooms). Nasce no animal, abre por ângulo
 *    `max(raio_min, tan(25°)·(dist − folga))` e mede a distância PERPENDICULAR
 *    ao eixo animal→câmera. A força é a beira suave
 *    `1 − smoothstep(0,7·raio; raio; perp)`, descartada por dither. Só copa e
 *    casca; casca só acima de `tronco_min_y` (pedra e tronco caído ficam).
 * 2. COMPRIMENTO. `alcance = alcance_far + (distância da câmera − alcance_far)·t`,
 *    com t = (25 − altura)/17. No afastado (altura 25) o cone para em
 *    `alcance_far` (**6,0** unidades): com a abertura de 50°, a ponta fica com
 *    ~2,4 unidades de raio — o buraco em volta do animal tem o tamanho de antes,
 *    agora em forma de cone e com a beira suave. No íntimo (altura 8) o alcance
 *    é a própria distância da câmera, então o cone é exatamente o aprovado.
 *    Fragmentos mais longe que o alcance não entram. Nada de máscara, textura,
 *    malha ou upload: o alcance é um uniform por quadro.
 * 3. QUEM RECEBE: só `leafTree` (copa) e `bark` (tronco). Sub-bosque, capim,
 *    arbustos e a grama NÃO são tocados — o pedido é explícito.
 *
 * HISTÓRICO CURTO: até a revisão anterior o afastado era um DISCO preso ao CHÃO
 * guardado numa máscara de polígonos (aparecia deslocado para cima do animal na
 * câmera inclinada e "pixelava"); depois virou cilindro no eixo da câmera com
 * corte limpo. Agora é o cone do íntimo, só mais curto.
 *
 * O patch encadeia o `onBeforeCompile` anterior (vento, folhagem, neve) e
 * sufixa a assinatura de programa.
 */

export interface OclusaoCfg {
  /** Abertura CHEIA do cone, em graus (50 = meio-ângulo de 25°). */
  cone_angulo_graus?: number;
  /** Raio mínimo do cone (unidades): protege o corpo do animal. */
  cone_raio_min?: number;
  /** Folga junto ao animal: o cone só abre depois dela. */
  cone_folga?: number;
  /** Comprimento do cone na vista afastada (altura 25), em unidades. */
  alcance_far?: number;
  /** Altura de mundo acima da qual a casca participa (pedra fica). */
  tronco_min_y?: number;
}

export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (`dados/camera3d.json` → `clareira`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_angulo_graus: 50,
  cone_raio_min: 0.35,
  cone_folga: 0.8,
  alcance_far: 6.0,
  tronco_min_y: 1.0,
};

export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  uOclusaoConeFolga: { value: number };
  /** Comprimento do cone, em unidades (cresce com o zoom até a câmera). */
  uOclusaoConeAlcance: { value: number };
  uOclusaoTroncoMinY: { value: number };
}

export type TipoOclusao = 'folha' | 'casca';

function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function positivo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 ? n : padrao;
}

function angulo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 && n < 90 ? n : padrao;
}

function secao(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  return registro(raiz.clareira) ?? registro(raiz.oclusao) ?? raiz;
}

/** Resolve o cfg parcial contra a reserva; lixo cai na reserva. */
export function lerOclusao(cfg: unknown): OclusaoResolvida {
  const c = secao(cfg);
  const p = OCLUSAO_PADRAO;
  const r: OclusaoResolvida = {
    cone_angulo_graus: angulo(c.cone_angulo_graus, p.cone_angulo_graus),
    cone_raio_min: positivo(c.cone_raio_min, p.cone_raio_min),
    cone_folga: positivo(c.cone_folga, p.cone_folga),
    alcance_far: positivo(c.alcance_far, p.alcance_far),
    tronco_min_y: positivo(c.tronco_min_y, p.tronco_min_y),
  };
  return r;
}

export const ALTURA_ZOOM_FAR = 25;
export const ALTURA_ZOOM_PERTO = 8;
export const FAIXA_ZOOM = ALTURA_ZOOM_FAR - ALTURA_ZOOM_PERTO;

export function tZoom(altura: number): number {
  const h = Number.isFinite(altura) ? altura : ALTURA_ZOOM_FAR;
  return Math.min(1, Math.max(0, (ALTURA_ZOOM_FAR - h) / FAIXA_ZOOM));
}

/** `tan(meio-ângulo)` do cone. */
export function coneTan(anguloGraus: number): number {
  const a = angulo(anguloGraus, OCLUSAO_PADRAO.cone_angulo_graus);
  return Math.tan(((a * 0.5) * Math.PI) / 180);
}

/**
 * Comprimento do cone, em unidades: `alcance_far` no zoom afastado e a própria
 * distância da câmera no íntimo. Interpola com o zoom (t = 0 no afastado, 1 no
 * íntimo): quanto mais perto, mais longo, até encostar na câmera.
 */
export function alcanceClareira(altura: number, distCam: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  const d = Number.isFinite(distCam) && distCam > c.alcance_far ? distCam : c.alcance_far;
  return c.alcance_far + (d - c.alcance_far) * tZoom(altura);
}

const CFGS = new WeakMap<UniformesOclusao, OclusaoResolvida>();

export function criarOclusao(cfg?: unknown): UniformesOclusao {
  const c = lerOclusao(cfg);
  const u: UniformesOclusao = {
    uOclusaoCam: { value: new THREE.Vector3(0, 60, 0) },
    uOclusaoAlvo: { value: new THREE.Vector3(0, 0, 0) },
    uOclusaoConeTan: { value: coneTan(c.cone_angulo_graus) },
    uOclusaoConeRaioMin: { value: c.cone_raio_min },
    uOclusaoConeFolga: { value: c.cone_folga },
    uOclusaoConeAlcance: { value: c.alcance_far },
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
  };
  CFGS.set(u, c);
  return u;
}

export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return CFGS.get(u) ?? OCLUSAO_PADRAO;
}

/**
 * Atualiza o cone do quadro. A câmera e o animal definem o eixo; o alcance sai
 * da altura do zoom e da distância da câmera (na vista íntima é a própria
 * distância — o cone chega até ela).
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  const c = CFGS.get(u) ?? OCLUSAO_PADRAO;
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  u.uOclusaoConeAlcance.value = alcanceClareira(altura, cam.distanceTo(alvo), c);
}

// --- shader ----------------------------------------------------------------

const VERTICE_DECL = `varying vec3 vOclusaoMundo;
`;

const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vOclusaoMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vOclusaoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`;

const FRAGMENTO_DECL = `uniform vec3 uOclusaoCam;
uniform vec3 uOclusaoAlvo;
uniform float uOclusaoConeTan;
uniform float uOclusaoConeRaioMin;
uniform float uOclusaoConeFolga;
uniform float uOclusaoConeAlcance;
uniform float uOclusaoTroncoMinY;
varying vec3 vOclusaoMundo;
float hashOclusao(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
`;

/**
 * Depois do `color_fragment`:
 *
 * - CONE (os dois zooms): projeta no eixo animal→câmera, mede a distância
 *   perpendicular e compara com o raio angular `max(min, tan·(dist−folga))`.
 *   A força é a beira suave (`smoothstep` de 0,7 a 1 do raio) e o descarte é
 *   por dither — o cone aprovado do zoom íntimo.
 * - COMPRIMENTO: `uOclusaoConeAlcance` corta o cone antes da câmera; no
 *   afastado ele é curto e cresce com o zoom até a distância da câmera.
 * - CASCA: a força é multiplicada por `step(tronco_min_y, y)`, para pedra e
 *   tronco caído ficarem. Copa não tem esse passo.
 */
function fragmentoOclusao(tipo: TipoOclusao): string {
  const alta = tipo === 'casca' ? ' * step(uOclusaoTroncoMinY, vOclusaoMundo.y)' : '';
  return `#include <color_fragment>
      // CONE (os dois zooms): eixo animal→câmera, raio angular e beira suave.
      vec3 oclusaoEixo = uOclusaoCam - uOclusaoAlvo;
      float oclusaoL = length(oclusaoEixo);
      vec3 oclusaoDir = oclusaoL > 0.0001 ? oclusaoEixo / oclusaoL : vec3(0.0, 1.0, 0.0);
      vec3 oclusaoRel = vOclusaoMundo - uOclusaoAlvo;
      float oclusaoDist = dot(oclusaoRel, oclusaoDir);
      float oclusaoPerp = length(oclusaoRel - oclusaoDir * oclusaoDist);
      float oclusaoRaioCone = max(uOclusaoConeRaioMin,
        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga));
      // O COMPRIMENTO corta o cone antes da câmera no zoom afastado; no íntimo
      // o alcance é a distância da câmera e o corte não tira nada.
      float oclusaoCone = step(uOclusaoConeRaioMin, oclusaoDist)
        * step(oclusaoDist, uOclusaoConeAlcance)
        * (1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp));
      float oclusaoForca = oclusaoCone${alta};
      if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;`;
}

export function aplicarOclusao(
  mat: THREE.Material,
  u: UniformesOclusao,
  tipo: TipoOclusao
): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(u) as (keyof UniformesOclusao)[]) {
      shader.uniforms[nome] = u[nome];
    }
    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);
    shader.fragmentShader = FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      fragmentoOclusao(tipo)
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|oclusao-${tipo}`;
}
