import * as THREE from 'three';
import { MAP } from './types';
import { gerarMalha, type Malha, type Poligono } from './sim/malha';
import { atualizarForcas, contarAtivos, criarForcas } from './sim/clareira';

/**
 * OCLUSÃO DA VEGETAÇÃO — dois sistemas, cada um no seu zoom (quinto pedido).
 *
 * O operador corrigiu a mistura: o **cone** do zoom PRÓXIMO era o que estava
 * bom; a **malha de polígonos** era só para o zoom AFASTADO. E a clareira
 * afastada não é um caminho câmera→animal: é um **disco em volta do animal**,
 * com desaparecimento GRADUAL — mais transparente perto, menos longe.
 *
 * 1. CONE (só no íntimo). É o mesmo cone de antes: nasce no animal, abre por
 *    ângulo `max(raio_min, tan(25°)·(dist − folga))`, com força
 *    `smoothstep(0,55; 0,95; t)` (t = 0 no afastado, 1 no íntimo). Descarta por
 *    dither. Só copa e casca; casca só acima de `tronco_min_y` (pedra fica).
 * 2. MALHA (só no afastado). Uma grade de polígonos de 3–6 lados cobre o mapa;
 *    os polígonos dentro de `raio` do ANIMAL são abertos. O shader mede a
 *    distância do fragmento ao animal e aplica
 *    `1 − smoothstep(0,35·raio; raio; distância)`: 100% perto, 0% na borda.
 *    O desaparecimento é por dither com essa intensidade — gradual no espaço.
 *    A câmera NÃO entra na conta do disco; o disco fica no animal.
 * 3. TRANSIÇÃO. O cone vale de t=0,55 a 0,95; a malha de 0 a 0,70. Elas se
 *    SOBREPÕEM de 0,55 a 0,70: a malha já está fraca quando o cone começa, e
 *    não existe altura do zoom sem nenhuma transparência.
 *
 * QUEM RECEBE: só `leafTree` (copa) e `bark` (tronco). Sub-bosque, capim,
 * arbustos e a grama NÃO são tocados — o pedido é explícito.
 *
 * O patch encadeia o `onBeforeCompile` anterior (vento, folhagem, neve) e
 * sufixa a assinatura de programa. A máscara é RGBA8 e a origem/tamanho são
 * números fixos no fonte (o R8 não chegou ao shader no aparelho; ver o
 * histórico em `docs/gdd/gestos-e-acoes.md`).
 */

export interface OclusaoCfg {
  /** Abertura CHEIA do cone, em graus (50 = meio-ângulo de 25°). */
  cone_angulo_graus?: number;
  /** Raio mínimo do cone (unidades): protege o corpo do animal. */
  cone_raio_min?: number;
  /** Folga junto ao animal: o cone só abre depois dela. */
  cone_folga?: number;
  /** Raio do disco de polígonos na vista afastada. */
  raio_far?: number;
  /** Raio do disco de polígonos na vista íntima (só referência; a malha some). */
  raio_perto?: number;
  /** Lado médio das células da malha. */
  espacamento?: number;
  /** Lado da textura da máscara (potência de dois). */
  lado_mascara?: number;
  /** Intervalo mínimo entre reenvios da máscara, em ms. */
  atualizacao_ms?: number;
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
  espacamento: 1.25,
  lado_mascara: 512,
  atualizacao_ms: 60,
  tronco_min_y: 1.0,
};

export interface UniformesOclusao {
  uOclusaoCam: { value: THREE.Vector3 };
  uOclusaoAlvo: { value: THREE.Vector3 };
  uOclusaoConeTan: { value: number };
  uOclusaoConeRaioMin: { value: number };
  uOclusaoConeFolga: { value: number };
  uOclusaoForcaCone: { value: number };
  uClareiraMascara: { value: THREE.Texture };
  /** Força global da malha: 1 no afastado, 0 quando o cone assume. */
  uClareiraForca: { value: number };
  uOclusaoTroncoMinY: { value: number };
  /** Só para fixar os números no fonte; não são uniforms do programa. */
  uClareiraOrigem: { value: THREE.Vector2 };
  uClareiraTam: { value: THREE.Vector2 };
}

export type TipoOclusao = 'folha' | 'casca';

export interface OclusaoOpcoes {
  largura?: number;
  altura?: number;
  origem?: [number, number];
}

interface Rastro {
  inicio: Uint32Array;
  indices: Uint32Array;
}

interface Estado {
  malha: Malha;
  rastro: Rastro;
  forcas: Float32Array;
  mascara: Uint8Array;
  textura: THREE.DataTexture;
  cfg: OclusaoResolvida;
  pendente: boolean;
  ultimo: number;
}

function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function positivo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 ? n : padrao;
}

/** Lado de textura: potência de dois entre 256 e 2048. */
function ladoTextura(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : padrao;
  if (n < 256 || n > 2048 || (n & (n - 1)) !== 0) return padrao;
  return n;
}

function intervalo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : padrao;
  return n >= 0 && n <= 1000 ? n : padrao;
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
    espacamento: positivo(c.espacamento, p.espacamento),
    lado_mascara: ladoTextura(c.lado_mascara, p.lado_mascara),
    atualizacao_ms: intervalo(c.atualizacao_ms, p.atualizacao_ms),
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

/** Força do cone (íntimo) e da malha (afastado); sobrepostas no meio. */
export function forcasOclusao(altura: number): { cone: number; malha: number } {
  const t = tZoom(altura);
  return {
    cone: smoothstep(0.55, 0.95, t),
    // A malha começa a sair em t=0,35 e só zera em 0,70: ela e o cone se
    // sobrepõem de 0,55 a 0,70, então não há altura sem nenhuma transparência.
    malha: 1 - smoothstep(0.35, 0.7, t),
  };
}

/** Raio do disco de polígonos (interpola afastado→íntimo). */
export function raioClareira(altura: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  return c.raio_far + (c.raio_perto - c.raio_far) * tZoom(altura);
}

// --- rasterização da malha ------------------------------------------------

function pontosTexel(
  p: Poligono,
  largura: number,
  altura: number,
  lado: number,
  origem: [number, number]
): [number, number][] {
  const sx = lado / largura;
  const sy = lado / altura;
  return p.pontos.map(([x, z]) => [(x - origem[0]) * sx, (z - origem[1]) * sy]);
}

function percorrerSpans(
  pts: [number, number][],
  lado: number,
  cb: (iy: number, ix0: number, ix1: number) => void
): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  const iy0 = Math.max(0, Math.ceil(minY - 0.5));
  const iy1 = Math.min(lado - 1, Math.floor(maxY - 0.5));
  const xs: number[] = [];
  for (let iy = iy0; iy <= iy1; iy++) {
    const y = iy + 0.5;
    xs.length = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        const t = (y - a[1]) / (b[1] - a[1]);
        xs.push(a[0] + (b[0] - a[0]) * t);
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const ix0 = Math.max(0, Math.ceil(xs[k] - 0.5));
      const ix1 = Math.min(lado - 1, Math.floor(xs[k + 1] - 0.5));
      if (ix0 <= ix1) cb(iy, ix0, ix1);
    }
  }
}

function rasterizar(malha: Malha, lado: number): Rastro {
  const n = malha.poligonos.length;
  const contagem = new Uint32Array(n);
  const tela = malha.poligonos.map((p) =>
    pontosTexel(p, malha.largura, malha.altura, lado, malha.origem)
  );
  for (let i = 0; i < n; i++) {
    let c = 0;
    percorrerSpans(tela[i], lado, (_iy, ix0, ix1) => {
      c += ix1 - ix0 + 1;
    });
    contagem[i] = c;
  }
  const inicio = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) inicio[i + 1] = inicio[i] + contagem[i];
  const indices = new Uint32Array(inicio[n]);
  const cursor = inicio.slice(0, n);
  for (let i = 0; i < n; i++) {
    percorrerSpans(tela[i], lado, (iy, ix0, ix1) => {
      const base = iy * lado;
      let k = cursor[i];
      for (let ix = ix0; ix <= ix1; ix++) indices[k++] = base + ix;
      cursor[i] = k;
    });
  }
  return { inicio, indices };
}

function agora(): number {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

function pintar(estado: Estado): void {
  const { mascara, rastro, forcas } = estado;
  mascara.fill(0);
  for (let i = 0; i < forcas.length; i++) {
    const valor = Math.round(Math.min(1, Math.max(0, forcas[i])) * 255);
    if (!valor) continue;
    const a = rastro.inicio[i];
    const b = rastro.inicio[i + 1];
    for (let k = a; k < b; k++) mascara[rastro.indices[k] * 4] = valor;
  }
  estado.textura.needsUpdate = true;
  estado.ultimo = agora();
  estado.pendente = false;
}

const ESTADOS = new WeakMap<UniformesOclusao, Estado>();

export function criarOclusao(cfg?: unknown, opcoes: OclusaoOpcoes = {}): UniformesOclusao {
  const c = lerOclusao(cfg);
  const largura = opcoes.largura && opcoes.largura > 0 ? opcoes.largura : MAP.W;
  const altura = opcoes.altura && opcoes.altura > 0 ? opcoes.altura : MAP.H;
  const origem = opcoes.origem ?? [MAP.X0, MAP.Z0];

  const malha = gerarMalha(largura, altura, origem, c.espacamento);
  const rastro = rasterizar(malha, c.lado_mascara);
  // RGBA8: o canal vermelho é a máscara, mas o formato é o universal.
  const mascara = new Uint8Array(c.lado_mascara * c.lado_mascara * 4);
  const textura = new THREE.DataTexture(
    mascara,
    c.lado_mascara,
    c.lado_mascara,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  textura.name = 'clareira-mascara';
  textura.flipY = false;
  textura.wrapS = THREE.ClampToEdgeWrapping;
  textura.wrapT = THREE.ClampToEdgeWrapping;
  textura.magFilter = THREE.LinearFilter;
  textura.minFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  textura.colorSpace = THREE.NoColorSpace;
  textura.unpackAlignment = 1;
  textura.needsUpdate = true;

  const u: UniformesOclusao = {
    uOclusaoCam: { value: new THREE.Vector3(0, 60, 0) },
    uOclusaoAlvo: { value: new THREE.Vector3(0, 0, 0) },
    uOclusaoConeTan: { value: coneTan(c.cone_angulo_graus) },
    uOclusaoConeRaioMin: { value: c.cone_raio_min },
    uOclusaoConeFolga: { value: c.cone_folga },
    uOclusaoForcaCone: { value: 0 },
    uClareiraMascara: { value: textura },
    uClareiraForca: { value: 0 },
    uOclusaoTroncoMinY: { value: c.tronco_min_y },
    uClareiraOrigem: { value: new THREE.Vector2(origem[0], origem[1]) },
    uClareiraTam: { value: new THREE.Vector2(largura, altura) },
  };
  ESTADOS.set(u, {
    malha,
    rastro,
    forcas: criarForcas(malha.poligonos.length),
    mascara,
    textura,
    cfg: c,
    pendente: true,
    ultimo: -Infinity,
  });
  return u;
}

export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return ESTADOS.get(u)?.cfg ?? OCLUSAO_PADRAO;
}

export function estadoOclusao(u: UniformesOclusao): {
  malha: Malha;
  forcas: Float32Array;
  readonly abertos: number;
} | null {
  const e = ESTADOS.get(u);
  if (!e) return null;
  return {
    malha: e.malha,
    forcas: e.forcas,
    get abertos() {
      return contarAtivos(e.forcas);
    },
  };
}

/**
 * Atualiza as forças do quadro e, quando o disco muda, redesenha a máscara
 * (no máximo a cada `atualizacao_ms`). A câmera só alimenta o CONE; o disco da
 * malha usa o ANIMAL.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3,
  dt = 1 / 60
): void {
  const e = ESTADOS.get(u);
  if (!e) return;
  const f = forcasOclusao(altura);
  const raio = raioClareira(altura, e.cfg);
  u.uOclusaoCam.value.copy(cam);
  u.uOclusaoAlvo.value.copy(alvo);
  u.uOclusaoForcaCone.value = f.cone;
  u.uClareiraForca.value = f.malha;
  // A força por polígono já contém o gradiente (miolo 1, borda 0) e caminha
  // devagar até o alvo: é a ativação gradual, não um interruptor. No zoom
  // íntimo a malha está desligada (uClareiraForca 0): não gasta CPU/upload.
  if (f.malha > 0.001) {
    if (atualizarForcas(e.malha.poligonos, e.forcas, alvo.x, alvo.z, raio, dt)) {
      e.pendente = true;
    }
    if (e.pendente && agora() - e.ultimo >= e.cfg.atualizacao_ms) pintar(e);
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

const FRAGMENTO_DECL = `uniform vec3 uOclusaoCam;
uniform vec3 uOclusaoAlvo;
uniform float uOclusaoConeTan;
uniform float uOclusaoConeRaioMin;
uniform float uOclusaoConeFolga;
uniform float uOclusaoForcaCone;
uniform sampler2D uClareiraMascara;
uniform float uClareiraForca;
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
 * - MALHA (afastado): amostra a FORÇA do polígono no `xz` (0..1, já com o
 *   gradiente do animal) e multiplica pela global `uClareiraForca` (1 no
 *   afastado, 0 quando o cone assume). A força virou opacidade no dither.
 * - O descarte é UM dither com a maior das duas intensidades: perto do animal
 *   apaga mais (até 100%), longe apaga menos; nada de corte instantâneo.
 * - CASCA: a intensidade é multiplicada por `step(tronco_min_y, y)`, para
 *   pedra e tronco caído ficarem. Copa não tem esse passo.
 */
function fragmentoOclusao(tipo: TipoOclusao, origem: THREE.Vector2, tam: THREE.Vector2): string {
  const x = origem.x.toFixed(4);
  const z = origem.y.toFixed(4);
  const w = Math.max(0.0001, tam.x).toFixed(4);
  const h = Math.max(0.0001, tam.y).toFixed(4);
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
      // MALHA (só no zoom afastado): a força do polígono (gradiente do animal
      // já assado na máscara) vira opacidade no dither.
      vec2 clareiraUv = (vOclusaoMundo.xz - vec2(${x}, ${z})) / vec2(${w}, ${h});
      float clareiraMalha = texture2D(uClareiraMascara, clareiraUv).r * uClareiraForca${alta};
      float oclusaoForca = max(oclusaoCone, clareiraMalha);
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
      fragmentoOclusao(tipo, u.uClareiraOrigem.value, u.uClareiraTam.value)
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|oclusao-${tipo}`;
}
