import * as THREE from 'three';
import { criarTexturaFolhas } from './oclusao_folhas';

/**
 * OCLUSÃO DA VEGETAÇÃO — o que fica entre a câmera e o animal sai da frente
 * (terceira revisão, 2026-12-01, depois do pedido do operador no aparelho).
 *
 * Tudo por DESCARTE no fragmento (`discard`): nada de `transparent`, nada de
 * ordenar objetos. A árvore continua no mesmo draw call, com o mesmo material
 * e a mesma sombra projetada; só os fragmentos marcados somem.
 *
 * O EIXO É A LINHA CÂMERA→ANIMAL, e não um círculo em volta do animal:
 * a clareira é um cilindro em volta do SEGMENTO entre os dois. O operador
 * desconfiou que o zoom afastado não usava essa linha; a conta abaixo usa
 * (`s` grampeado no segmento), e agora a intensidade chega a 1 no afastado.
 *
 * Há UMA intensidade que cresce com o zoom — sem vazio no meio da faixa:
 *
 * - `t = clamp((25 − altura) / 17, 0, 1)` (0 na vista alta, 1 na íntima).
 * - **Corredor da câmera (toda a faixa)**: um cilindro em volta do SEGMENTO
 *   câmera→animal. O raio interpola de `clareira_raio_far` (2,4) a
 *   `clareira_raio_perto` (4,0) e a força de `clareira_forca_far` (1,0) a 1,0
 *   conforme o zoom se aproxima. O afastado é o caso principal: o miolo do
 *   corredor é **100% transparente** — não é véu nem dither.
 * - **Contorno irregular (não é círculo)**: o raio do corredor é modulado no
 *   plano perpendicular ao eixo por lóbulos (`sin(3θ)`, `sin(5θ)`, `sin(8θ)`)
 *   mais um ruído de valor de baixa frequência. O resultado é um polígono de
 *   bordas irregulares, ancorado no animal, em vez de um disco perfeito.
 * - **Cone do animal (só no íntimo)**: nasce no animal e abre por ÂNGULO,
 *   `raio = max(cone_raio_min, tan(25°) · max(0, dist − cone_folga))`. O
 *   `cone_folga` (0,8) faz o cone demorar a abrir junto ao corpo: a 1 unidade
 *   a parte angular é ~0 e só resta o raio mínimo (0,35), que protege o
 *   próprio animal; longe (a 10 unidades, raio ~4,3; a 30, ~13,6) abre normal.
 *   A força é `smoothstep(0,55; 0,95; t)`: some no afastado e complementa a
 *   limpeza no íntimo, onde o corredor já está cheio — a mescla é contínua.
 * - **Núcleo 100%**: onde a máscara combinada passa de 0,995 o fragmento cai
 *   sem dither e sem textura. É a garantia do pedido: no zoom afastado a copa
 *   na linha de visão não fica "quase transparente", ela sai inteira.
 * - **Orla recortada pelas folhas**: só na BORDA da clareira a máscara de
 *   folhas de `oclusao_folhas.ts` decide. O limiar é
 *   `m · folhas_densidade · 1,9` (com 0,55 chega a 1,045 e apaga até a última
 *   folha no núcleo). Como a textura é quase binária (folha cheia × vazio), o
 *   limiar que sobe apaga FOLHAS INTEIRAS, uma a uma: o contorno lê como
 *   recortes de folhas abrindo a clareira, não como um dither fino. Com
 *   `m = 0` o limiar é 0 e nada cai (o piso de 8% da textura supera o dither
 *   de 5%, que só amacia o serrilhado do limiar).
 * - **Casca alta**: troncos e casca obedecem ao cone (todas as alturas) e ao
 *   corredor por dither, mas o corredor só ACIMA de `tronco_min_y` (1,0
 *   unidade): pedra e tronco caído, rentes ao chão, ficam. O núcleo também é
 *   100% na casca, para o tronco na linha de visão sumir por inteiro.
 * - **Sub-bosque fora**: samambaias, arbustos (`leafUnder`) e o capim não
 *   recebem oclusão — só copa (`leafTree`) e casca (`barkMat`). Arbusto baixo
 *   não tapa o animal e apagá-lo era o defeito relatado.
 *
 * QUEM DECIDE É O FRAGMENTO, e isso é essencial NESTA cena: os batches da cena
 * detalhada (`cena.json`) têm a origem da instância no PÉ da árvore
 * (`instanceMatrix[3].y ≈ −0,08`), então "o centro da instância" fica no chão e
 * mede a distância errada — um tronco ao lado do animal, cuja copa tapa a
 * linha de visão, seria dado como fora do cone. A posição de mundo do
 * fragmento (`vOclusaoMundo`) acerta o que realmente está na frente.
 *
 * O patch encadeia o `onBeforeCompile` anterior (vento, folhagem, neve) e
 * sufixa a assinatura de programa, como `folhagem_view.ts` e
 * `neve_objetos.ts`. Os números vêm de `camera3d.json` → `oclusao`, com
 * reserva em `OCLUSAO_PADRAO`.
 */

/** Configuração lida do JSON; tudo opcional, com reserva no `OCLUSAO_PADRAO`. */
export interface OclusaoCfg {
  /** Abertura CHEIA do cone, em graus (50 = meio-ângulo de 25°). */
  cone_angulo_graus?: number;
  /** Raio mínimo do cone (unidades de mundo): protege o corpo do animal. */
  cone_raio_min?: number;
  /** Folga junto ao animal (unidades): o cone só abre DEPOIS dela. */
  cone_folga?: number;
  /** Raio do corredor na vista afastada (altura 25). */
  clareira_raio_far?: number;
  /** Raio do corredor na vista íntima (altura 8). */
  clareira_raio_perto?: number;
  /** Força do corredor na vista afastada (0..1); no íntimo é 1. */
  clareira_forca_far?: number;
  /**
   * Irregularidade do contorno (0..1): 0 = círculo, 1 = muito recortado.
   * Modula o raio do corredor por lóbulos e ruído; o miolo continua cheio.
   */
  clareira_irregular?: number;
  /** Repetições da máscara de folhas por unidade de mundo (xz). */
  folhas_escala?: number;
  /**
   * Densidade do véu de folhas (0..1), aplicada como limiar × 1,9. Com 0,55 o
   * limiar chega a 1,045 e o núcleo fica 100% transparente; menos que isso
   * deixa a copa sobreviver na orla.
   */
  folhas_densidade?: number;
  /** Altura de mundo acima da qual a CASCA obedece ao corredor (pedra fica). */
  tronco_min_y?: number;
}

/** A configuração já validada (todos os campos presentes). */
export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (os mesmos números de `dados/camera3d.json`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  cone_angulo_graus: 50,
  cone_raio_min: 0.35,
  cone_folga: 0.8,
  clareira_raio_far: 2.4,
  clareira_raio_perto: 4.0,
  clareira_forca_far: 1.0,
  clareira_irregular: 0.45,
  folhas_escala: 0.35,
  folhas_densidade: 0.55,
  tronco_min_y: 1.0,
};

/** O conjunto de uniforms compartilhado por todos os materiais da vegetação. */
export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  /** `tan(meio-ângulo)` do cone, já em número (o GLSL não paga um `tan` por fragmento). */
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  /** Folga junto ao animal: o cone só abre depois dela (unidades). */
  uOclusaoConeFolga: { value: number };
  uOclusaoForcaCone: { value: number };
  uOclusaoRaioCorredor: { value: number };
  uOclusaoForcaCorredor: { value: number };
  /** Irregularidade do contorno da clareira (0..1). */
  uOclusaoIrregular: { value: number };
  uOclusaoTroncoMinY: { value: number };
  uOclusaoFolhasEscala: { value: number };
  uOclusaoFolhasDensidade: { value: number };
  uOclusaoFolhas: { value: THREE.Texture };
}

/** Qual material é este: a folha ganha o véu, a casca só o dither. */
export type TipoOclusao = 'folha' | 'casca';

/** O cfg fica preso ao conjunto, como na folhagem: `atualizar` recebe só `u`. */
const CFGS = new WeakMap<UniformesOclusao, OclusaoResolvida>();

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Número positivo; lixo cai na reserva. */
function positivo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 ? n : padrao;
}

/** Número na faixa (0, 1]; lixo ou fora da faixa cai na reserva. */
function fracao(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 && n <= 1 ? n : padrao;
}

/** Número na faixa [0, 1] (0 é válido: círculo); lixo/fora cai na reserva. */
function fracaoZero(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n >= 0 && n <= 1 ? n : padrao;
}

/** Ângulo em graus na faixa (0, 90): um cone de 0° ou de 180° não existe. */
function angulo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 && n < 90 ? n : padrao;
}

/** Acha a seção: `oclusao` na raiz ou o próprio objeto (seção solta). */
function secao(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  return registro(raiz.oclusao) ?? raiz;
}

/**
 * Resolve o cfg parcial contra o `OCLUSAO_PADRAO`. Nada quebra com lixo: valor
 * ausente, zero, negativo, fora da faixa ou NaN cai na reserva. O par de raios
 * do corredor precisa ter o afastado ≤ o próximo; se não tiver, o par inteiro
 * volta à reserva (um corredor que encolhe ao aproximar não existe).
 */
export function lerOclusao(cfg: unknown): OclusaoResolvida {
  const c = secao(cfg);
  const p = OCLUSAO_PADRAO;
  const r: OclusaoResolvida = {
    cone_angulo_graus: angulo(c.cone_angulo_graus, p.cone_angulo_graus),
    cone_raio_min: positivo(c.cone_raio_min, p.cone_raio_min),
    cone_folga: positivo(c.cone_folga, p.cone_folga),
    clareira_raio_far: positivo(c.clareira_raio_far, p.clareira_raio_far),
    clareira_raio_perto: positivo(c.clareira_raio_perto, p.clareira_raio_perto),
    clareira_forca_far: fracao(c.clareira_forca_far, p.clareira_forca_far),
    clareira_irregular: fracaoZero(c.clareira_irregular, p.clareira_irregular),
    folhas_escala: positivo(c.folhas_escala, p.folhas_escala),
    folhas_densidade: fracao(c.folhas_densidade, p.folhas_densidade),
    tronco_min_y: positivo(c.tronco_min_y, p.tronco_min_y),
  };
  if (!(r.clareira_raio_far <= r.clareira_raio_perto)) {
    r.clareira_raio_far = p.clareira_raio_far;
    r.clareira_raio_perto = p.clareira_raio_perto;
  }
  return r;
}

/**
 * Smoothstep ASCENDENTE (edge0 < edge1), grampeado. É a única forma usada:
 * as bordas ficam na ordem certa porque `smoothstep` com `edge0 > edge1` é
 * indefinido no GLSL — era o defeito da versão anterior.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** `tan(meio-ângulo)` do cone: o número que o shader multiplica pela distância. */
export function coneTan(anguloGraus: number): number {
  const a = angulo(anguloGraus, OCLUSAO_PADRAO.cone_angulo_graus);
  return Math.tan(((a * 0.5) * Math.PI) / 180);
}

/** Altura da vista alta (zoom afastado) e da íntima (zoom próximo). */
export const ALTURA_ZOOM_FAR = 25;
export const ALTURA_ZOOM_PERTO = 8;

/** A faixa de zoom que normaliza as forças: 25 → 0, 8 → 1. */
export const FAIXA_ZOOM = ALTURA_ZOOM_FAR - ALTURA_ZOOM_PERTO;

/**
 * `t` do zoom: 0 na vista alta (25) e 1 na íntima (8), linear e grampeado.
 * É ele que faz o corredor e o cone crescerem juntos, sem vazio no meio.
 */
export function tZoom(altura: number): number {
  const h = Number.isFinite(altura) ? altura : ALTURA_ZOOM_FAR;
  return Math.min(1, Math.max(0, (ALTURA_ZOOM_FAR - h) / FAIXA_ZOOM));
}

/**
 * Raio do cone a uma distância ao longo do eixo (0 no animal, L na câmera).
 * `cone_folga` atrasa a abertura JUNTO ao corpo: a 1 unidade a parte angular
 * é `tan(25°) · 0,2 ≈ 0,09` (praticamente zero) e o raio fica no piso da zona
 * morta; só depois da folga o cone abre de verdade.
 */
export function raioConeOclusao(distancia: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  const d = Number.isFinite(distancia) ? Math.max(0, distancia) : 0;
  return Math.max(c.cone_raio_min, coneTan(c.cone_angulo_graus) * Math.max(0, d - c.cone_folga));
}

/**
 * Distância 3D de um ponto ao SEGMENTO câmera→animal (`s` grampeado em [0, L]):
 * é o que o corredor mede. Puro e testável — o shader faz a mesma conta.
 */
export function distanciaAoSegmento(
  ponto: THREE.Vector3,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): number {
  const seg = alvo.clone().sub(cam);
  const l = seg.length();
  if (l < 0.0001) return ponto.distanceTo(cam);
  seg.multiplyScalar(1 / l);
  const s = Math.min(l, Math.max(0, ponto.clone().sub(cam).dot(seg)));
  return ponto.distanceTo(cam.clone().addScaledVector(seg, s));
}

/**
 * Raio do corredor para uma altura de câmera: interpola de
 * `clareira_raio_far` (vista alta) a `clareira_raio_perto` (íntima) com o
 * mesmo `t` das forças. Puro e testável.
 */
export function raioCorredor(altura: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  const t = tZoom(altura);
  return c.clareira_raio_far + (c.clareira_raio_perto - c.clareira_raio_far) * t;
}

/**
 * Fração do raio que é NÚCLEO 100% transparente. De `CLAREIRA_MIOLO` a 1 fica
 * a orla recortada pelas folhas (o shader usa o mesmo número).
 */
export const CLAREIRA_MIOLO = 0.6;

/**
 * Piso do raio irregular (fração do raio base): o polígono pode crescer, mas
 * nunca encolher tanto a ponto de uma folha voltar a cobrir o animal. Com o
 * piso de 0,7 o miolo tem no mínimo 70% do corredor em qualquer direção.
 */
export const CLAREIRA_RAIO_MIN = 0.7;

/**
 * Máscara do corredor (0..1) para um ponto, do mesmo jeito que o shader:
 * 1 dentro de `CLAREIRA_MIOLO · raio` (núcleo), `smoothstep` até 0 no raio.
 * O raio vem de `raioCorredor(altura)`. Puro e testável.
 */
export function mascaraCorredor(
  ponto: THREE.Vector3,
  cam: THREE.Vector3,
  alvo: THREE.Vector3,
  raio: number
): number {
  const r = Number.isFinite(raio) && raio > 0 ? raio : OCLUSAO_PADRAO.clareira_raio_far;
  return 1 - smoothstep(r * CLAREIRA_MIOLO, r, distanciaAoSegmento(ponto, cam, alvo));
}

/**
 * Forças das duas máscaras (0..1) para uma altura de câmera. Puro e testável:
 * o corredor vale em TODA a faixa e já é 1 no afastado (o pedido: no zoom
 * longo a clareira é 100%, não 80%); o cone nasce em t = 0,55 e está cheio em
 * t = 0,95 — no afastado ele é zero, no íntimo é 1, e como o corredor já está
 * cheio ali, a mescla é contínua.
 */
export function forcasOclusao(
  altura: number,
  cfg?: unknown
): { cone: number; corredor: number } {
  const c = lerOclusao(cfg);
  const t = tZoom(altura);
  return {
    cone: smoothstep(0.55, 0.95, t),
    corredor: c.clareira_forca_far + (1 - c.clareira_forca_far) * t,
  };
}

/** Cria o conjunto de uniforms já com os números do cfg/JSON. */
export function criarOclusao(cfg?: unknown): UniformesOclusao {
  const c = lerOclusao(cfg);
  const u: UniformesOclusao = {
    // Antes do primeiro quadro: câmera em cima, alvo na origem e forças zero —
    // nada some até o `main` dizer onde estão o animal e a câmera.
    uOclusaoCam: { value: new THREE.Vector3(0, 60, 0) },
    uOclusaoAlvo: { value: new THREE.Vector3(0, 0, 0) },
    uOclusaoConeTan: { value: coneTan(c.cone_angulo_graus) },
    uOclusaoConeRaioMin: { value: c.cone_raio_min },
    uOclusaoConeFolga: { value: c.cone_folga },
    uOclusaoForcaCone: { value: 0 },
    uOclusaoRaioCorredor: { value: c.clareira_raio_far },
    uOclusaoForcaCorredor: { value: 0 },
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
    uOclusaoIrregular: { value: c.clareira_irregular },
    uOclusaoFolhasEscala: { value: c.folhas_escala },
    uOclusaoFolhasDensidade: { value: c.folhas_densidade },
    // Uma textura por mundo: os materiais só apontam para ela.
    uOclusaoFolhas: { value: criarTexturaFolhas() },
  };
  CFGS.set(u, c);
  return u;
}

/** A configuração resolvida presa ao conjunto. */
export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return CFGS.get(u) ?? OCLUSAO_PADRAO;
}

/**
 * Atualiza no laço: câmera, animal, as duas forças e o RAIO do corredor (que
 * interpola com o zoom). Não toca em material, programa nem textura — só
 * valores de uniform. O corredor usa o próprio segmento câmera→alvo, então
 * não há centro de clareira para calcular.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  const cfg = configOclusao(u);
  const f = forcasOclusao(altura, cfg);
  u.uOclusaoForcaCone.value = Math.min(1, Math.max(0, f.cone));
  u.uOclusaoForcaCorredor.value = Math.min(1, Math.max(0, f.corredor));
  u.uOclusaoRaioCorredor.value = raioCorredor(altura, cfg);
}

// --- shader ----------------------------------------------------------------

/** Hash GLSL 2D (mesmo grão do resto da cena): dither estável por fragmento. */
const HASH_GLSL = `float hashOclusao(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

// Ruído de valor 2D: a mancha de baixa frequência que dá ao contorno da
// clareira as reentrâncias de um polígono, e não de um círculo.
float ruidoOclusao(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hashOclusao(i);
  float b = hashOclusao(i + vec2(1.0, 0.0));
  float c = hashOclusao(i + vec2(0.0, 1.0));
  float d = hashOclusao(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;

/** Declarações do vértice (antes do shader do Lambert). */
const VERTICE_DECL = `varying vec3 vOclusaoMundo;
`;

/**
 * Depois do `begin_vertex`: a posição de MUNDO do fragmento (o padrão de
 * folhas fica preso à copa). Como o encadeamento põe este código dentro do
 * bloco do patch anterior, ele roda ANTES do deslocamento do vento — de
 * propósito: a máscara não escorrega a cada rajada.
 * `instanceMatrix` entra na conta quando há instancing; sem ele,
 * `modelMatrix` já basta.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vOclusaoMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vOclusaoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`;

/** Declarações do fragmento: o cone e o corredor valem para os dois tipos. */
const FRAGMENTO_DECL = `uniform vec3 uOclusaoCam;
uniform vec3 uOclusaoAlvo;
uniform float uOclusaoConeTan;
uniform float uOclusaoConeRaioMin;
uniform float uOclusaoConeFolga;
uniform float uOclusaoForcaCone;
uniform float uOclusaoRaioCorredor;
uniform float uOclusaoForcaCorredor;
uniform float uOclusaoIrregular;
uniform float uOclusaoTroncoMinY;
varying vec3 vOclusaoMundo;
${HASH_GLSL}
`;

/** O véu de folhas só entra nos materiais de FOLHA (a casca fica no dither). */
const FRAGMENTO_DECL_FOLHA = `uniform sampler2D uOclusaoFolhas;
uniform float uOclusaoFolhasEscala;
uniform float uOclusaoFolhasDensidade;
`;

/**
 * Depois do `color_fragment` (a cor já entrou):
 *
 * - Cone: projeta o fragmento no eixo alvo→câmera (`dist` 0 no animal, L na
 *   câmera), mede a distância perpendicular e compara com o raio ANGULAR
 *   `max(raio_min, tan(25°) · max(0, dist − cone_folga))`. A folga atrasa a
 *   abertura junto ao corpo; `step(raio_min, dist)` protege o animal.
 * - Corredor: distância 3D ao segmento câmera→animal (`s` grampeado). O raio
 *   não é fixo: lóbulos (3, 5 e 8 pontas) e ruído de valor, medidos no plano
 *   perpendicular ao SEGMENTO, o tornam um polígono irregular; o miolo (60%
 *   do raio) é 100% transparente e a orla vai até o raio.
 * - A INTENSIDADE é `max(cone, corredor)`: as duas crescem com o zoom em
 *   ritmos diferentes, e o máximo evita degrau na passagem de uma para a outra.
 * - Folha: o NÚCLEO cai sem dither (100%); na ORLA o limiar é
 *   `intensidade · densidade · 1,9` sobre a máscara de folhas — como ela é
 *   quase binária, o que sobe o limiar apaga folhas inteiras e o contorno lê
 *   como recortes de folhas, não como chuvisco.
 * - Casca: dither e o corredor só acima de `tronco_min_y` (pedra e tronco
 *   caído ficam); o cone vale em toda a casca. O núcleo também cai inteiro.
 *
 * `discard` mantém o material opaco e a ordem de desenho intacta.
 */
function fragmentoOclusao(tipo: TipoOclusao): string {
  const corpo = `#include <color_fragment>
      // --- cone do animal (só no zoom íntimo) ---
      vec3 oclusaoEixo = uOclusaoCam - uOclusaoAlvo;
      float oclusaoL = length(oclusaoEixo);
      vec3 oclusaoDir = oclusaoL > 0.0001 ? oclusaoEixo / oclusaoL : vec3(0.0, 1.0, 0.0);
      vec3 oclusaoRel = vOclusaoMundo - uOclusaoAlvo;
      float oclusaoDist = dot(oclusaoRel, oclusaoDir);
      float oclusaoPerp = length(oclusaoRel - oclusaoDir * oclusaoDist);
      // Folga junto ao animal: o cone só abre depois dela.
      float oclusaoRaioCone = max(uOclusaoConeRaioMin,
        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga));
      float oclusaoCone = step(uOclusaoConeRaioMin, oclusaoDist)
        * (1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp))
        * uOclusaoForcaCone;
      // --- corredor: o SEGMENTO câmera→animal, em 3D (s grampeado nas pontas) ---
      vec3 oclusaoSeg = uOclusaoAlvo - uOclusaoCam;
      float oclusaoSegL = length(oclusaoSeg);
      vec3 oclusaoSegDir = oclusaoSegL > 0.0001 ? oclusaoSeg / oclusaoSegL : vec3(0.0, -1.0, 0.0);
      float oclusaoS = clamp(dot(vOclusaoMundo - uOclusaoCam, oclusaoSegDir), 0.0, oclusaoSegL);
      vec3 oclusaoPerpVec = vOclusaoMundo - uOclusaoCam - oclusaoSegDir * oclusaoS;
      float oclusaoPerpSeg = length(oclusaoPerpVec);
      // Contorno IRREGULAR (não é círculo): ângulo em volta do segmento, no
      // plano perpendicular a ele, com lóbulos e uma mancha de ruído.
      vec3 oclusaoRef = abs(oclusaoSegDir.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      vec3 oclusaoTg = normalize(cross(oclusaoSegDir, oclusaoRef));
      vec3 oclusaoBt = cross(oclusaoSegDir, oclusaoTg);
      float oclusaoAng = atan(dot(oclusaoPerpVec, oclusaoBt), dot(oclusaoPerpVec, oclusaoTg));
      float oclusaoLobo = 0.5
        + 0.28 * sin(oclusaoAng * 3.0 + 0.7)
        + 0.16 * sin(oclusaoAng * 5.0 + 2.1)
        + 0.06 * sin(oclusaoAng * 8.0 + 4.0);
      float oclusaoMancha = ruidoOclusao((vOclusaoMundo.xz - uOclusaoAlvo.xz) * 0.55);
      float oclusaoVariacao = (oclusaoLobo - 0.5) * 1.25 + (oclusaoMancha - 0.5) * 0.75;
      // O piso de 0,7 segura o polígono: sem ele, uma reentrância profunda
      // deixaria uma folha voltar na frente do animal.
      float oclusaoRaio = uOclusaoRaioCorredor
        * max(${CLAREIRA_RAIO_MIN}, 1.0 + uOclusaoIrregular * oclusaoVariacao);
      float oclusaoCorredor = (1.0 - smoothstep(oclusaoRaio * ${CLAREIRA_MIOLO}, oclusaoRaio, oclusaoPerpSeg))
        * uOclusaoForcaCorredor;
      // Intensidade combinada: o cone complementa o corredor no íntimo.
      float oclusaoMascara = max(oclusaoCone, oclusaoCorredor);`;

  const folha = `
      // NÚCLEO: 100% transparente, sem dither e sem textura. É a garantia do
      // zoom afastado — a copa na linha de visão sai inteira, não "quase".
      if (oclusaoMascara > 0.995) discard;
      // ORLA: a máscara de folhas decide fragmento a fragmento; o limiar sobe
      // com a intensidade e apaga folhas INTEIRAS (a textura é quase binária).
      float oclusaoFolha = texture2D(uOclusaoFolhas, vOclusaoMundo.xz * uOclusaoFolhasEscala).r;
      float oclusaoLimiar = oclusaoMascara * uOclusaoFolhasDensidade * 1.9;
      // Dither de 5% só amacia o serrilhado do limiar; o piso de 8% da textura
      // fica acima dele, então com intensidade 0 nada é descartado.
      float oclusaoBorda = (hashOclusao(gl_FragCoord.xy + vec2(7.31, 19.13)) - 0.5) * 0.05;
      if (oclusaoFolha < oclusaoLimiar + oclusaoBorda) discard;`;

  const casca = `
      // Casca: corredor por dither só acima de tronco_min_y (pedra fica).
      float oclusaoAlto = step(uOclusaoTroncoMinY, vOclusaoMundo.y);
      oclusaoMascara = max(oclusaoCone, oclusaoCorredor * oclusaoAlto);
      if (oclusaoMascara > 0.995 || hashOclusao(gl_FragCoord.xy) < oclusaoMascara) discard;`;

  return corpo + (tipo === 'folha' ? folha : casca);
}

/**
 * Aplica a oclusão num Lambert que já pode ter vento/folhagem/neve: o
 * `onBeforeCompile` anterior roda primeiro e a assinatura de programa ganha um
 * sufixo próprio (o `|oclusao-…`), sem perder a chave do patch de antes.
 */
export function aplicarOclusao(
  mat: THREE.Material,
  u: UniformesOclusao,
  tipo: TipoOclusao
): void {
  const folha = tipo === 'folha';
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    for (const nome of Object.keys(u) as (keyof UniformesOclusao)[]) {
      shader.uniforms[nome] = u[nome];
    }

    shader.vertexShader = VERTICE_DECL + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', VERTICE_CODIGO);

    shader.fragmentShader =
      FRAGMENTO_DECL + (folha ? FRAGMENTO_DECL_FOLHA : '') + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      fragmentoOclusao(tipo)
    );
  };

  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|oclusao-${tipo}`;
}
