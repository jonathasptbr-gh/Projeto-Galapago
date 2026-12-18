import * as THREE from 'three';

/**
 * OCLUSÃO DA VEGETAÇÃO — UM CONE SÓ, NOS DOIS ZOOMS (revisão de 2026-12-01).
 *
 * O cone do zoom PRÓXIMO está aprovado e é o ÚNICO sistema: ele vale igual no
 * zoom AFASTADO, indo até a CÂMERA nos dois. Nada de máscara, textura, malha,
 * peso de zoom ou comprimento máximo — são só as contas do cone por fragmento.
 *
 * 1. CONE. Nasce no animal, abre por ângulo
 *    `max(raio_min, tan(25°)·(dist − folga))` e mede a distância PERPENDICULAR
 *    ao eixo animal→câmera. A força é a beira suave
 *    `1 − smoothstep(0,7·raio; raio; perp)`, descartada por dither. Só copa e
 *    casca; casca só acima de `tronco_min_y` (pedra e tronco caído ficam).
 * 2. QUEM RECEBE: só `leafTree` (copa) e `bark` (tronco). Sub-bosque, capim,
 *    arbustos e a grama NÃO são tocados — o pedido é explícito.
 *
 * HISTÓRICO CURTO: o afastado já passou por disco de chão com máscara de
 * polígonos (deslocado para cima e "pixelado"), cilindro de corte limpo e cone
 * curto com alcance proporcional ao zoom. Agora é o cone do íntimo, inteiro,
 * até a câmera — o mesmo desenho nos dois zooms.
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
  /** Altura de mundo acima da qual a casca participa (pedra fica). */
  tronco_min_y?: number;
}

export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (`dados/camera3d.json` → `clareira`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_angulo_graus: 50,
  cone_raio_min: 0.35,
  cone_folga: 0.8,
  tronco_min_y: 1.0,
};

export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  uOclusaoConeFolga: { value: number };
  uOclusaoTroncoMinY: { value: number };
}

/**
 * `fruto` (CAM1): o fruto no galho segue a copa da árvore dele. O cone é o da
 * copa, mas medido no CENTRO do fruto (a instância inteira some por igual,
 * com o mesmo dither das folhas em volta) e multiplicado pelo atributo
 * `aOclusaoFruto` (1 no galho da árvore, 0 no chão e na moita).
 */
export type TipoOclusao = 'folha' | 'casca' | 'fruto';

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
    tronco_min_y: positivo(c.tronco_min_y, p.tronco_min_y),
  };
  return r;
}

/** `tan(meio-ângulo)` do cone. */
export function coneTan(anguloGraus: number): number {
  const a = angulo(anguloGraus, OCLUSAO_PADRAO.cone_angulo_graus);
  return Math.tan(((a * 0.5) * Math.PI) / 180);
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
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
  };
  CFGS.set(u, c);
  return u;
}

export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return CFGS.get(u) ?? OCLUSAO_PADRAO;
}

/**
 * Atualiza o cone do quadro: a câmera e o animal definem o eixo. O cone vai
 * até a câmera em qualquer zoom, então não há alcance nem peso a calcular.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
}

/**
 * A força do cone (0 = inteiro, 1 = some) num ponto de mundo, a MESMA conta
 * do shader (copa e fruto; a casca multiplica pelo passo de `tronco_min_y`).
 * Serve ao teste e a quem precisa saber na CPU o que o cone apaga.
 */
export function forcaCone(
  u: UniformesOclusao,
  ponto: { x: number; y: number; z: number }
): number {
  const cam = u.uOclusaoCam.value, alvo = u.uOclusaoAlvo.value;
  let ex = cam.x - alvo.x, ey = cam.y - alvo.y, ez = cam.z - alvo.z;
  const l = Math.hypot(ex, ey, ez);
  if (l > 0.0001) { ex /= l; ey /= l; ez /= l; } else { ex = 0; ey = 1; ez = 0; }
  const rx = ponto.x - alvo.x, ry = ponto.y - alvo.y, rz = ponto.z - alvo.z;
  const dist = rx * ex + ry * ey + rz * ez;
  const perp = Math.hypot(rx - ex * dist, ry - ey * dist, rz - ez * dist);
  const raioMin = u.uOclusaoConeRaioMin.value;
  const raio = Math.max(raioMin, u.uOclusaoConeTan.value * Math.max(0, dist - u.uOclusaoConeFolga.value));
  const a = raio * 0.7;
  const t = Math.min(1, Math.max(0, (perp - a) / (raio - a)));
  const suave = t * t * (3 - 2 * t);
  return (dist >= raioMin ? 1 : 0) * (1 - suave);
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

/** CAM1: o fruto mede o cone no centro da instância e traz a marca "segue a copa". */
const VERTICE_DECL_FRUTO = `varying vec3 vOclusaoMundo;
attribute float aOclusaoFruto;
varying float vOclusaoFruto;
`;

const VERTICE_CODIGO_FRUTO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vOclusaoMundo = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        vOclusaoFruto = aOclusaoFruto;
      #else
        vOclusaoMundo = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vOclusaoFruto = 0.0;
      #endif`;

const FRAGMENTO_DECL_FRUTO = `varying float vOclusaoFruto;
`;

const FRAGMENTO_DECL = `uniform vec3 uOclusaoCam;
uniform vec3 uOclusaoAlvo;
uniform float uOclusaoConeTan;
uniform float uOclusaoConeRaioMin;
uniform float uOclusaoConeFolga;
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
 *   por dither — o cone aprovado do zoom íntimo, inteiro até a câmera.
 * - CASCA: a força é multiplicada por `step(tronco_min_y, y)`, para pedra e
 *   tronco caído ficarem. Copa não tem esse passo.
 */
function fragmentoOclusao(tipo: TipoOclusao): string {
  const alta = tipo === 'casca'
    ? ' * step(uOclusaoTroncoMinY, vOclusaoMundo.y)'
    : tipo === 'fruto' ? ' * vOclusaoFruto' : '';
  return `#include <color_fragment>
      // CONE (os dois zooms): eixo animal→câmera, raio angular e beira suave.
      // Vai até a câmera: não há corte de comprimento nem peso de zoom.
      vec3 oclusaoEixo = uOclusaoCam - uOclusaoAlvo;
      float oclusaoL = length(oclusaoEixo);
      vec3 oclusaoDir = oclusaoL > 0.0001 ? oclusaoEixo / oclusaoL : vec3(0.0, 1.0, 0.0);
      vec3 oclusaoRel = vOclusaoMundo - uOclusaoAlvo;
      float oclusaoDist = dot(oclusaoRel, oclusaoDir);
      float oclusaoPerp = length(oclusaoRel - oclusaoDir * oclusaoDist);
      float oclusaoRaioCone = max(uOclusaoConeRaioMin,
        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga));
      float oclusaoCone = step(uOclusaoConeRaioMin, oclusaoDist)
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
    const fruto = tipo === 'fruto';
    shader.vertexShader = (fruto ? VERTICE_DECL_FRUTO : VERTICE_DECL) + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      fruto ? VERTICE_CODIGO_FRUTO : VERTICE_CODIGO
    );
    shader.fragmentShader = (fruto ? FRAGMENTO_DECL_FRUTO : '') + FRAGMENTO_DECL + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      fragmentoOclusao(tipo)
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|oclusao-${tipo}`;
}
