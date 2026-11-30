import * as THREE from 'three';
import { MAP } from './types';
import { gerarMalha, type Malha, type Poligono } from './sim/malha';
import { atualizarZona, contarAtivos, criarAtivos } from './sim/clareira';

/**
 * CLAREIRA DE POLÍGONOS — o que fica entre a câmera e o animal sai da frente
 * (terceiro modelo, 2026-12-01, depois do pedido do operador no aparelho).
 *
 * O operador viu que a clareira em forma de bolha tinha bordas fluidas e
 * arredondadas, e pediu outra coisa: o mapa é coberto por uma GRADE de
 * polígonos irregulares (3 a 6 lados), e o animal abre um CAMINHO ligando e
 * desligando a transparência COMPLETA de cada polígono. Nada de bolha suave:
 * a beirada agora são as arestas da própria malha.
 *
 * Como funciona, em três camadas:
 *
 * 1. `sim/malha.ts` gera a malha (Voronoi de sementes sacudidas; células com
 *    mais de 6 lados são divididas). É determinística e pura.
 * 2. `sim/clareira.ts` decide, a cada quadro, quais polígonos estão dentro do
 *    corredor 2D câmera→animal (distância do centro ao segmento), com
 *    histerese para não piscar na beirada.
 * 3. Este arquivo Rasteriza a malha uma vez num mapa R8 (1024×1024 por padrão)
 *    e, quando o conjunto ativo muda, pinta as células abertas nesse mapa. O
 *    shader da vegetação só amostra o mapa no `xz` do fragmento: se o texel
 *    está aberto, o fragmento cai inteiro (`discard`).
 *
 * Vantagens do mapa sobre a conta analítica anterior: a beirada é a aresta do
 * polígono (reto e irregular, não um círculo), a transparência é 100% dentro
 * de cada célula, e o custo no fragmento é UMA leitura de textura — sem
 * `atan`, sem ruído, sem máscara de folhas.
 *
 * O mapa é atualizado no máximo a cada `atualizacao_ms` (padrão 80 ms): a
 * textura de 1 MB é enviada inteira, e reenviá-la a 60 Hz custaria caro no
 * celular. A histerese garante que o caminho não fique trocando de célula a
 * cada quadro; a defasagem de 80 ms é imperceptível no passo do animal.
 */

/** Configuração lida do JSON; tudo opcional, com reserva no `OCLUSAO_PADRAO`. */
export interface OclusaoCfg {
  /** Raio do caminho na vista afastada (altura 25), em células. */
  raio_far?: number;
  /** Raio do caminho na vista íntima (altura 8). */
  raio_perto?: number;
  /** Folga de saída: o polígono só fecha acima de `raio · (1 + histerese)`. */
  histerese?: number;
  /** Lado médio do grid de sementes da malha, em células. */
  espacamento?: number;
  /** Lado da textura da máscara (potência de dois; 1024 = ~22 texels/célula). */
  lado_mascara?: number;
  /** Intervalo mínimo entre reenvios da máscara, em ms. */
  atualizacao_ms?: number;
}

/** A configuração já validada (todos os campos presentes). */
export type OclusaoResolvida = Required<OclusaoCfg>;

/** A reserva (`dados/camera3d.json` → `clareira`). */
export const OCLUSAO_PADRAO: Readonly<OclusaoResolvida> = {
  raio_far: 2.4,
  raio_perto: 4.0,
  histerese: 0.25,
  espacamento: 1.25,
  lado_mascara: 1024,
  atualizacao_ms: 120,
};

/** A textura e o retângulo do mundo que ela cobre. */
export interface UniformesOclusao {
  uClareiraMascara: { value: THREE.Texture };
  uClareiraOrigem: { value: THREE.Vector2 };
  uClareiraTam: { value: THREE.Vector2 };
}

/** Qual material é este; só entra na chave do programa (o shader é o mesmo). */
export type TipoOclusao = 'folha' | 'casca';

/** Opções de tamanho do mundo (a cena gerada pode não ser 46×62). */
export interface OclusaoOpcoes {
  largura?: number;
  altura?: number;
  origem?: [number, number];
}

/** O mapa de texels já rasterizado: índices agrupados por polígono. */
interface Rastro {
  /** `inicio[i]..inicio[i+1]` são os texels do polígono i em `indices`. */
  inicio: Uint32Array;
  indices: Uint32Array;
}

interface Estado {
  malha: Malha;
  rastro: Rastro;
  ativos: Uint8Array;
  mascara: Uint8Array;
  textura: THREE.DataTexture;
  cfg: OclusaoResolvida;
  pendente: boolean;
  ultimo: number;
}

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Número positivo; lixo cai na reserva. */
function positivo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n > 0 ? n : padrao;
}

/** Número na faixa [0, 1] (histerese 0 é válida); lixo/fora cai na reserva. */
function fracaoZero(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao;
  return n >= 0 && n <= 1 ? n : padrao;
}

/** Lado de textura: potência de dois entre 256 e 2048; lixo cai na reserva. */
function ladoTextura(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : padrao;
  if (n < 256 || n > 2048 || (n & (n - 1)) !== 0) return padrao;
  return n;
}

/** Intervalo de atualização em ms: 0..1000; lixo cai na reserva. */
function intervalo(v: unknown, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : padrao;
  return n >= 0 && n <= 1000 ? n : padrao;
}

/** Acha a seção: `clareira` (ou o antigo `oclusao`) na raiz. */
function secao(cfg: unknown): Record<string, unknown> {
  const raiz = registro(cfg) ?? {};
  return registro(raiz.clareira) ?? registro(raiz.oclusao) ?? raiz;
}

/**
 * Resolve o cfg parcial contra o `OCLUSAO_PADRAO`. Nada quebra com lixo: valor
 * ausente, zero, negativo, fora da faixa ou NaN cai na reserva. O par de raios
 * precisa ter o afastado ≤ o próximo; se não tiver, o par inteiro volta à
 * reserva (um caminho que encolhe ao aproximar não existe).
 */
export function lerOclusao(cfg: unknown): OclusaoResolvida {
  const c = secao(cfg);
  const p = OCLUSAO_PADRAO;
  const r: OclusaoResolvida = {
    raio_far: positivo(c.raio_far, p.raio_far),
    raio_perto: positivo(c.raio_perto, p.raio_perto),
    histerese: fracaoZero(c.histerese, p.histerese),
    espacamento: positivo(c.espacamento, p.espacamento),
    lado_mascara: ladoTextura(c.lado_mascara, p.lado_mascara),
    atualizacao_ms: intervalo(c.atualizacao_ms, p.atualizacao_ms),
  };
  if (!(r.raio_far <= r.raio_perto)) {
    r.raio_far = p.raio_far;
    r.raio_perto = p.raio_perto;
  }
  return r;
}

/** Altura da vista alta (afastada) e da íntima (próxima), do `camera3d.json`. */
export const ALTURA_ZOOM_FAR = 25;
export const ALTURA_ZOOM_PERTO = 8;
export const FAIXA_ZOOM = ALTURA_ZOOM_FAR - ALTURA_ZOOM_PERTO;

/** `t` do zoom: 0 na vista alta e 1 na íntima, linear e grampeado. */
export function tZoom(altura: number): number {
  const h = Number.isFinite(altura) ? altura : ALTURA_ZOOM_FAR;
  return Math.min(1, Math.max(0, (ALTURA_ZOOM_FAR - h) / FAIXA_ZOOM));
}

/** Raio do caminho para uma altura de câmera (interpola far→perto). */
export function raioClareira(altura: number, cfg?: unknown): number {
  const c = lerOclusao(cfg);
  return c.raio_far + (c.raio_perto - c.raio_far) * tZoom(altura);
}

// --- rasterização da malha ------------------------------------------------

/** Converte o polígono para o espaço de texels da máscara. */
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

/**
 * Percorre as linhas de texels cobertas pelo polígono (scanline) e chama
 * `cb(iy, ix0, ix1)` para cada trecho horizontal. Polígono convexo: cada linha
 * tem exatamente um par de interseções.
 */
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

/**
 * Rasteriza a malha uma única vez: para cada polígono, guarda a lista de
 * texels que ele cobre. A máscara em si nasce zerada (tudo opaco).
 */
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

/** Pinta na máscara só os polígonos marcados como ativos. */
function pintar(estado: Estado): void {
  const { mascara, rastro, ativos } = estado;
  mascara.fill(0);
  for (let i = 0; i < ativos.length; i++) {
    if (!ativos[i]) continue;
    const a = rastro.inicio[i];
    const b = rastro.inicio[i + 1];
    for (let k = a; k < b; k++) mascara[rastro.indices[k] * 4] = 255;
  }
  estado.textura.needsUpdate = true;
  estado.ultimo = agora();
  estado.pendente = false;
}

function agora(): number {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/** O estado vivo preso ao conjunto de uniforms. */
const ESTADOS = new WeakMap<UniformesOclusao, Estado>();

/**
 * Cria a malha, a máscara e o conjunto de uniforms. A rasterização da malha é
 * feita uma vez (algumas dezenas de ms no boot); a máscara nasce toda opaca e
 * a primeira chamada de `atualizarOclusao` abre o caminho do animal.
 */
export function criarOclusao(cfg?: unknown, opcoes: OclusaoOpcoes = {}): UniformesOclusao {
  const c = lerOclusao(cfg);
  const largura = opcoes.largura && opcoes.largura > 0 ? opcoes.largura : MAP.W;
  const altura = opcoes.altura && opcoes.altura > 0 ? opcoes.altura : MAP.H;
  const origem = opcoes.origem ?? [MAP.X0, MAP.Z0];

  const malha = gerarMalha(largura, altura, origem, c.espacamento);
  const rastro = rasterizar(malha, c.lado_mascara);
  // RGBA8, não R8: o canal vermelho é a máscara, mas o formato é o mais
  // universal de todos. Descobrimos no aparelho que a textura de 1 canal não
  // chegava ao shader; com RGBA o sampler é o mesmo de qualquer mapa.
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
  // Filtro LINEAR com corte em 0,5: a aresta do polígono fica reta, com um
  // texel de anti-serrilhado, e o mapa não cintila quando a câmera anda.
  textura.magFilter = THREE.LinearFilter;
  textura.minFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  textura.colorSpace = THREE.NoColorSpace;
  textura.unpackAlignment = 1;
  textura.needsUpdate = true;

  const u: UniformesOclusao = {
    uClareiraMascara: { value: textura },
    uClareiraOrigem: { value: new THREE.Vector2(origem[0], origem[1]) },
    uClareiraTam: { value: new THREE.Vector2(largura, altura) },
  };
  ESTADOS.set(u, {
    malha,
    rastro,
    ativos: criarAtivos(malha.poligonos.length),
    mascara,
    textura,
    cfg: c,
    pendente: true,
    ultimo: -Infinity,
  });
  return u;
}

/** A configuração resolvida presa ao conjunto. */
export function configOclusao(u: UniformesOclusao): OclusaoResolvida {
  return ESTADOS.get(u)?.cfg ?? OCLUSAO_PADRAO;
}

/** A malha e os estados, para prova e depuração (não usar no desenho). */
export function estadoOclusao(u: UniformesOclusao): {
  malha: Malha;
  ativos: Uint8Array;
  readonly abertos: number;
} | null {
  const e = ESTADOS.get(u);
  if (!e) return null;
  return {
    malha: e.malha,
    ativos: e.ativos,
    get abertos() {
      return contarAtivos(e.ativos);
    },
  };
}

/**
 * Atualiza o caminho no laço: seleciona os polígonos dentro do corredor 2D
 * câmera→animal, com histerese, e reenvia a máscara quando o conjunto muda (no
 * máximo a cada `atualizacao_ms`). Não toca em material nem programa.
 */
export function atualizarOclusao(
  u: UniformesOclusao,
  altura: number,
  cam: THREE.Vector3,
  alvo: THREE.Vector3
): void {
  const e = ESTADOS.get(u);
  if (!e) return;
  const t = tZoom(altura);
  const raio = e.cfg.raio_far + (e.cfg.raio_perto - e.cfg.raio_far) * t;
  if (atualizarZona(e.malha.poligonos, e.ativos, cam.x, cam.z, alvo.x, alvo.z, raio, e.cfg.histerese)) {
    e.pendente = true;
  }
  if (e.pendente && agora() - e.ultimo >= e.cfg.atualizacao_ms) pintar(e);
}

// --- shader ----------------------------------------------------------------

const VERTICE_DECL = `varying vec3 vClareiraMundo;
`;

/**
 * Depois do `begin_vertex`: a posição de MUNDO do fragmento, ANTES do vento
 * (a clareira acompanha a árvore parada, não a rajada). `instanceMatrix` entra
 * quando há instancing; sem ele, `modelMatrix` já basta.
 */
const VERTICE_CODIGO = `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vClareiraMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vClareiraMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`;

const FRAGMENTO_DECL = `uniform sampler2D uClareiraMascara;
varying vec3 vClareiraMundo;
`;

/**
 * Depois do `color_fragment`: amostra a máscara no `xz` de mundo. Texel aberto
 * (1) = o fragmento cai INTEIRO; texel fechado (0) = fica. O corte em 0,5 com
 * filtro linear mantém a aresta do polígono reta, sem bolha nem dither.
 *
 * A ORIGEM e o TAMANHO são números fixos no fonte, não uniforms: no aparelho a
 * textura de 1 canal (R8) não chegou ao shader, e um vec2 que não sobe também
 * transformaria a UV em Inf/NaN. Com os números no próprio programa, só resta
 * a textura — e ela agora é RGBA8, o formato que todo mundo amostra.
 */
function fragmentoClareira(origem: THREE.Vector2, tam: THREE.Vector2): string {
  const x = origem.x.toFixed(4);
  const z = origem.y.toFixed(4);
  const w = Math.max(0.0001, tam.x).toFixed(4);
  const h = Math.max(0.0001, tam.y).toFixed(4);
  return `#include <color_fragment>
      vec2 clareiraUv = (vClareiraMundo.xz - vec2(${x}, ${z})) / vec2(${w}, ${h});
      if (texture2D(uClareiraMascara, clareiraUv).r > 0.5) discard;`;
}

/**
 * Aplica a clareira num Lambert que já pode ter vento/folhagem/neve: o
 * `onBeforeCompile` anterior roda primeiro e a assinatura de programa ganha um
 * sufixo próprio, sem perder a chave do patch de antes.
 */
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
      fragmentoClareira(u.uClareiraOrigem.value, u.uClareiraTam.value)
    );
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|clareira-${tipo}`;
}
