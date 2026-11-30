import * as THREE from 'three';

/**
 * OCLUSÃO DA VEGETAÇÃO — dois sistemas, cada um no seu zoom (revisão de 2026-12-01).
 *
 * O cone do zoom PRÓXIMO está aprovado e NÃO muda; o zoom AFASTADO deixou de
 * ser um disco de chão e virou um cilindro no eixo da câmera.
 *
 * 1. CONE (só no íntimo). Nasce no animal, abre por ângulo
 *    `max(raio_min, tan(25°)·(dist − folga))`, com força
 *    `smoothstep(0,55; 0,95; t)` (t = 0 no afastado, 1 no íntimo). Descarta por
 *    dither — o mesmo de antes. Só copa e casca; casca só acima de
 *    `tronco_min_y` (pedra e tronco caído ficam).
 * 2. CLAREIRA (só no afastado). Um CILINDRO no eixo da câmera que passa pelo
 *    animal — o MESMO eixo `uOclusaoCam` → `uOclusaoAlvo` do cone. A distância
 *    relevante é a PERPENDICULAR do fragmento a esse eixo (`oclusaoPerp`), então
 *    o buraco fica centrado na posição do ANIMAL na tela para qualquer yaw ou
 *    pitch (o defeito do modelo antigo era o disco preso ao chão aparecer
 *    deslocado para cima do bicho na câmera inclinada). Dentro do raio a
 *    transparência é TOTAL: `discard` em todos os fragmentos, sem dither, sem
 *    máscara, sem textura e sem gradiente espacial — a borda é um corte limpo
 *    (círculo). O raio efetivo é `raioClareira(altura) · pesoClareira(altura)`;
 *    como a altura do zoom varia continuamente, o buraco abre e fecha suave no
 *    tempo sem nenhum upload.
 * 3. TRANSIÇÃO. O cone vale de t=0,55 a 0,95; a clareira vai de 1 a 0 entre
 *    0,35 e 0,70. Elas se SOBREPÕEM de 0,55 a 0,70: a clareira já está fraca
 *    quando o cone começa, e não existe altura do zoom sem transparência.
 *
 * HISTÓRICO CURTO: até esta revisão o afastado era um DISCO preso ao CHÃO em
 * volta do animal, guardado numa máscara RGBA8 512×512 rasterizada de uma malha
 * de polígonos (≈1,25 unidade por célula) com a força caminhando até o alvo e a
 * borda em dither. Com a câmera inclinada o disco aparecia deslocado para cima
 * do animal, e os blocos de polígono + dither eram o "pixelado" — os dois
 * defeitos medidos pelo operador. O modelo de máscara saiu inteiro, junto com
 * `sim/malha.ts` e `sim/clareira.ts`.
 *
 * QUEM RECEBE: só `leafTree` (copa) e `bark` (tronco). Sub-bosque, capim,
 * arbustos e a grama NÃO são tocados — o pedido é explícito.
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
  /** Raio da clareira na vista afastada (altura 25). */
  raio_far?: number;
  /** Raio da clareira na vista íntima (só referência; lá a clareira some). */
  raio_perto?: number;
  /** Altura de mundo acima da qual a casca participa (pedra fica). */
  tronco_min_y?: number;
}

export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (`dados/camera3d.json` → `clareira`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_angulo_graus: 50,
  cone_raio_min: 0.35,
  cone_folga: 0.8,
  raio_far: 2.4,
  raio_perto: 4.0,
  tronco_min_y: 1.0,
};

export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  uOclusaoConeFolga: { value: number };
  uOclusaoForcaCone: { value: number };
  /** Raio EFETIVO do cilindro, em unidades (raio do zoom × peso da clareira). */
  uClareiraRaio: { value: number };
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
    raio_far: positivo(c.raio_far, p.raio_far),
    raio_perto: positivo(c.raio_perto, p.raio_perto),
    tronco_min_y: positivo(c.tronco_min_y, p.tronco_min_y),
  };
  if (!(r.raio_far <= r.raio_perto)) {
    r.raio_far = p.raio_far;
    r.raio_perto = p.raio_perto;
  }
  return r;
}

export const ALTURA_ZOOM_FAR = 25;
export const ALTURA_ZOOM_PERTO = 8;
export const FAIXA_ZOOM = ALTURA_ZOOM_FAR - ALTURA_ZOOM_PERTO;

export function tZoom(altura: number): number {
  const h = Number.isFinite(altura) ? altura : ALTURA_ZOOM_FAR;
  return Math.min(1, Math.max(0, (ALTURA_ZOOM_FAR - h) / FAIXA_ZOOM));
}

/** Smoothstep ascendente, grampeado (exposto para a prova). */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** `tan(meio-ângulo)` do cone. */
export function coneTan(anguloGraus: number): number {
  const a = angulo(anguloGraus, OCLUSAO_PADRAO.cone_angulo_graus);
  return Math.tan(((a * 0.5) * Math.PI) / 180);
}

/** Força do cone (íntimo) e da clareira (afastado); sobrepostas no meio. */
export function forcasOclusao(altura: number): { cone: number; clareira: number } {
  const t = tZoom(altura);
  return {
    cone: smoothstep(0.55, 0.95, t),
    // A clareira começa a sair em t=0,35 e só zera em 0,70: ela e o cone se
    // sobrepõem de 0,55 a 0,70, então não há altura sem nenhuma transparência.
    clareira: 1 - smoothstep(0.35, 0.7, t),
  };
}

/** Raio do cilindro da clareira (interpola afastado→íntimo). */
export function raioClareira(altura: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  return c.raio_far + (c.raio_perto - c.raio_far) * tZoom(altura);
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
    uOclusaoForcaCone: { value: 0 },
    uClareiraRaio: { value: 0 },
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
  };
  CFGS.set(u, c);
  return u;
}

export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return CFGS.get(u) ?? OCLUSAO_PADRAO;
}

/**
 * Atualiza as forças do quadro. A câmera alimenta os DOIS sistemas: o cone e o
 * eixo do cilindro da clareira. O raio efetivo é o raio do zoom multiplicado
 * pelo peso da clareira — no íntimo ele zera, sem máscara e sem upload.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  const c = CFGS.get(u) ?? OCLUSAO_PADRAO;
  const f = forcasOclusao(altura);
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  u.uOclusaoForcaCone.value = f.cone;
  u.uClareiraRaio.value = raioClareira(altura, c) * f.clareira;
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
uniform float uOclusaoForcaCone;
uniform float uClareiraRaio;
uniform float uOclusaoTroncoMinY;
varying vec3 vOclusaoMundo;
float hashOclusao(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
`;

/**
 * Depois do `color_fragment`:
 *
 * - CONE (íntimo): projeta no eixo animal→câmera, mede a distância perpendicular
 *   e compara com o raio angular `max(min, tan·(dist−folga))`. Força
 *   `uOclusaoForcaCone` (0 no afastado).
 * - CLAREIRA (afastado): o MESMO eixo, agora um cilindro. `oclusaoPerp` é a
 *   distância do fragmento ao eixo; dentro de `uClareiraRaio` a clareira vale 1
 *   e o dither final descarta TODOS os fragmentos (transparência total). Fora,
 *   vale 0. O raio efetivo já carrega o peso do zoom, então o buraco abre e
 *   fecha com a altura sem nenhum upload.
 * - CASCA: a clareira é multiplicada por `step(tronco_min_y, y)`, para pedra e
 *   tronco caído ficarem. Copa não tem esse passo.
 */
function fragmentoOclusao(tipo: TipoOclusao): string {
  const alta = tipo === 'casca' ? ' * step(uOclusaoTroncoMinY, vOclusaoMundo.y)' : '';
  return `#include <color_fragment>
      // CONE (só no zoom íntimo)
      vec3 oclusaoEixo = uOclusaoCam - uOclusaoAlvo;
      float oclusaoL = length(oclusaoEixo);
      vec3 oclusaoDir = oclusaoL > 0.0001 ? oclusaoEixo / oclusaoL : vec3(0.0, 1.0, 0.0);
      vec3 oclusaoRel = vOclusaoMundo - uOclusaoAlvo;
      float oclusaoDist = dot(oclusaoRel, oclusaoDir);
      float oclusaoPerp = length(oclusaoRel - oclusaoDir * oclusaoDist);
      float oclusaoRaioCone = max(uOclusaoConeRaioMin,
        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga));
      float oclusaoCone = step(uOclusaoConeRaioMin, oclusaoDist)
        * (1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp))
        * uOclusaoForcaCone;
      // CLAREIRA (só no zoom afastado): cilindro no eixo câmera→animal. Dentro
      // do raio, 1 — o dither descarta tudo; fora, 0.
      float clareira = 1.0 - step(uClareiraRaio, oclusaoPerp);
      float oclusaoForca = max(oclusaoCone, clareira${alta});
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
