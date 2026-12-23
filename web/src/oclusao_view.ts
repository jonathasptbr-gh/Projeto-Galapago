import * as THREE from 'three';
import { glslHash, glslRuido } from './glsl_comum';
import { encadearRemendo, remendar } from './remendo';
import { numero, positivo, registro } from './sim/cfg';

/**
 * OCLUSÃO DA VEGETAÇÃO — UM CONE SÓ, NOS DOIS ZOOMS (revisão de 2026-12-01).
 *
 * O cone do zoom PRÓXIMO está aprovado e é o ÚNICO sistema: ele vale igual no
 * zoom AFASTADO, indo até a CÂMERA nos dois. Nada de máscara, textura, malha,
 * peso de zoom ou comprimento máximo — são só as contas do cone por fragmento.
 *
 * 1. CONE. Nasce no animal, abre por ângulo até um teto que estreita para a câmera
 *    (R29, `uOclusaoFuro`; sem teto no modo de antes) e mede a distância PERPENDICULAR
 *    ao eixo animal→câmera. A força é a beira suave
 *    `1 − smoothstep(0,7·raio; raio; perp)`, descartada por dither. Só copa e
 *    casca do tronco em pé; a casca só acima de `tronco_min_y`.
 * 2. QUEM RECEBE: só a copa, com os frutos dela, e a casca do tronco em pé. Pedra,
 *    tronco caído, sub-bosque, capim, arbustos e a grama NÃO são tocados — o pedido é explícito.
 *
 * HISTÓRICO CURTO: o afastado já passou por disco de chão com máscara de
 * polígonos (deslocado para cima e "pixelado"), cilindro de corte limpo e cone
 * curto com alcance proporcional ao zoom. Agora é o cone do íntimo, inteiro,
 * até a câmera — o mesmo desenho nos dois zooms.
 *
 * O patch encadeia os anteriores (vento, folhagem, neve; `remendo.ts`).
 */

export interface OclusaoCfg {
  /** Abertura CHEIA do cone, em graus (50 = meio-ângulo de 25°). */
  cone_angulo_graus?: number;
  /** Raio mínimo do cone (unidades): protege o corpo do animal. */
  cone_raio_min?: number;
  /** Folga junto ao animal: o cone só abre depois dela. */
  cone_folga?: number;
  /** Altura de mundo acima da qual a casca do tronco em pé participa. */
  tronco_min_y?: number;
  /** R29: abertura cheia (graus) junto dela. */
  furo_angulo_graus?: number;
  /** R29: raio do furo (unidades) perto dela e perto da câmera. */
  furo_raio_perto?: number;
  furo_raio_longe?: number;
  /** R29: até que distância dela (unidades) vale o raio de perto, e de qual em diante o de longe. */
  furo_perto_ate?: number;
  furo_longe_de?: number;
}

export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (`dados/camera3d.json` → `clareira`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_angulo_graus: 50,
  cone_raio_min: 0.35,
  cone_folga: 0.8,
  tronco_min_y: 1.0,
  furo_angulo_graus: 80,
  furo_raio_perto: 2.4,
  furo_raio_longe: 1.3,
  furo_perto_ate: 3,
  furo_longe_de: 12,
};

/**
 * R29 (⚙ › TESTES DA VERSÃO › FURO DAS COPAS): largo junto dela e estreito perto da câmera, para a árvore baixa abrir
 * o bastante e a alta não perder a copa toda. Desligado, o cone de antes, que só abre.
 */
export const FURO_COPAS = { novo: true };
/** Raio (unidades) que nenhum cone alcança: sem teto. */
const SEM_TETO = 1000;

export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  uOclusaoConeFolga: { value: number };
  uOclusaoTroncoMinY: { value: number };
  /** Raio perto, raio longe, e as distâncias entre as quais ele muda. */
  uOclusaoFuro: { value: THREE.Vector4 };
  /** CÂMERA PRÓXIMA: de quanto à frente dela (unidades, no rumo da câmera) copa e casca começam a sumir, e onde já sumiram (`faixaDoSumico`). */
  uOclusaoSome: { value: THREE.Vector2 };
}

/**
 * `fruto` (CAM1): o fruto no galho segue a copa da árvore dele. O cone é o da
 * copa, mas medido no CENTRO do fruto (a instância inteira some por igual,
 * com o mesmo dither das folhas em volta) e multiplicado pelo atributo
 * `aOclusaoFruto` (1 no galho da árvore, 0 no chão e na moita).
 */
export type TipoOclusao = 'folha' | 'casca' | 'fruto';

function angulo(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return n > 0 && n < 90 ? n : padrao;
}

/** A seção `clareira` do cfg, ou ele mesmo (quem já passa só a seção). */
function secaoClareira(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  return registro(raiz.clareira) ?? raiz;
}

/** Resolve o cfg parcial contra a reserva; lixo cai na reserva. */
export function lerOclusao(cfg: unknown): OclusaoResolvida {
  const c = secaoClareira(cfg);
  const p = OCLUSAO_PADRAO;
  const r: OclusaoResolvida = {
    cone_angulo_graus: angulo(c.cone_angulo_graus, p.cone_angulo_graus),
    cone_raio_min: positivo(c.cone_raio_min, p.cone_raio_min),
    cone_folga: positivo(c.cone_folga, p.cone_folga),
    tronco_min_y: positivo(c.tronco_min_y, p.tronco_min_y),
    furo_angulo_graus: angulo(c.furo_angulo_graus, p.furo_angulo_graus),
    furo_raio_perto: positivo(c.furo_raio_perto, p.furo_raio_perto),
    furo_raio_longe: positivo(c.furo_raio_longe, p.furo_raio_longe),
    furo_perto_ate: positivo(c.furo_perto_ate, p.furo_perto_ate),
    furo_longe_de: positivo(c.furo_longe_de, p.furo_longe_de),
  };
  return r;
}

/** `tan(meio-ângulo)` do cone. */
export function coneTan(anguloGraus: number): number {
  const a = angulo(anguloGraus, OCLUSAO_PADRAO.cone_angulo_graus);
  return Math.tan(((a * 0.5) * Math.PI) / 180);
}

export function criarOclusao(cfg?: unknown): UniformesOclusao {
  const c = lerOclusao(cfg);
  const u: UniformesOclusao = {
    uOclusaoCam: { value: new THREE.Vector3(0, 60, 0) },
    uOclusaoAlvo: { value: new THREE.Vector3(0, 0, 0) },
    uOclusaoConeTan: { value: 0 },
    uOclusaoConeRaioMin: { value: c.cone_raio_min },
    uOclusaoConeFolga: { value: c.cone_folga },
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
    uOclusaoFuro: { value: new THREE.Vector4() },
    uOclusaoSome: { value: new THREE.Vector2(1e6, 2e6) },
  };
  definirFuro(u, c);
  FURO_APLICADO.set(u, { c, novo: FURO_COPAS.novo });
  return u;
}

/** A configuração de cada conjunto de uniformes e o modo que ele mostra. */
const FURO_APLICADO = new WeakMap<UniformesOclusao, { c: OclusaoResolvida; novo: boolean }>();

/** Os números do furo pelo modo de agora (`FURO_COPAS`): só uniforme, nada recompila. */
function definirFuro(u: UniformesOclusao, c: OclusaoResolvida): void {
  u.uOclusaoConeTan.value = coneTan(FURO_COPAS.novo ? c.furo_angulo_graus : c.cone_angulo_graus);
  if (FURO_COPAS.novo) u.uOclusaoFuro.value.set(c.furo_raio_perto, c.furo_raio_longe, c.furo_perto_ate, c.furo_longe_de);
  else u.uOclusaoFuro.value.set(SEM_TETO, SEM_TETO, c.furo_perto_ate, c.furo_longe_de);
}

/**
 * Atualiza o cone do quadro: a câmera e o animal definem o eixo. O cone vai
 * até a câmera em qualquer zoom, então não há alcance nem peso a calcular.
 * O botão FURO DAS COPAS troca os números aqui.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  const furo = FURO_APLICADO.get(u);
  if (furo && furo.novo !== FURO_COPAS.novo) {
    furo.novo = FURO_COPAS.novo;
    definirFuro(u, furo.c);
  }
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
uniform vec4 uOclusaoFuro;
uniform vec2 uOclusaoSome;
varying vec3 vOclusaoMundo;
${glslHash('hashOclusao')}
${glslRuido('ruidoOclusao', 'hashRuidoOclusao')}
`;

/**
 * Depois do `color_fragment`:
 *
 * - CONE (os dois zooms): projeta no eixo animal→câmera, mede a distância
 *   perpendicular e compara com o raio (largo junto dela, estreito perto da câmera).
 *   A força é a beira suave (`smoothstep` de 0,7 a 1 do raio) e o descarte é
 *   por dither — o cone aprovado do zoom íntimo, inteiro até a câmera.
 * - CASCA: a força é multiplicada por `step(tronco_min_y, y)`, a altitude do
 *   mundo. Copa não tem esse passo.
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
      float oclusaoRaioCone = max(uOclusaoConeRaioMin, min(
        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga),
        mix(uOclusaoFuro.x, uOclusaoFuro.y, smoothstep(uOclusaoFuro.z, uOclusaoFuro.w, oclusaoDist))));
      float oclusaoCone = step(uOclusaoConeRaioMin, oclusaoDist)
        * (1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp));
      float oclusaoForca = oclusaoCone${alta};
      if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;
      // CÂMERA PRÓXIMA: some por pedaços do tamanho de um punhado de folhas, presos ao mundo, e não por pontos da tela.
      float oclusaoSome = smoothstep(uOclusaoSome.x, uOclusaoSome.y, oclusaoDist);
      if (oclusaoSome > 0.0 && (oclusaoSome >= 1.0 || ruidoOclusao(vOclusaoMundo.xz * 3.0 + vOclusaoMundo.y * vec2(2.1, 3.7)) < oclusaoSome * 1.02)) discard;`;
}

export function aplicarOclusao(
  mat: THREE.Material,
  u: UniformesOclusao,
  tipo: TipoOclusao
): void {
  const fruto = tipo === 'fruto';
  encadearRemendo(mat, `oclusao-${tipo}`, (shader) => remendar(shader, {
    uniforms: { ...u },
    verticeDecl: fruto ? VERTICE_DECL_FRUTO : VERTICE_DECL,
    vertice: [['#include <begin_vertex>', fruto ? VERTICE_CODIGO_FRUTO : VERTICE_CODIGO]],
    fragmentoDecl: (fruto ? FRAGMENTO_DECL_FRUTO : '') + FRAGMENTO_DECL,
    fragmento: [['#include <color_fragment>', fragmentoOclusao(tipo)]],
  }));
}
