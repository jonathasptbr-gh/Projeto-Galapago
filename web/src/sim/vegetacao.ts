/**
 * VEGETAÇÃO — a GRAMA VOLUMÉTRICA, lado da simulação (fatia "grama
 * volumétrica" do plano de clima, 2026-11-29).
 *
 * O pedido do operador: o chão já tem cor, grão e splat, mas não tem VOLUME.
 * Aqui mora só o QUE existe no chão: a máscara de grama derivada das células do
 * mapa, a lista de tufos (posição, giro, escala) e a lista de flores. Quem
 * desenha é `web/src/grama_view.ts`, com um `InstancedMesh` por lista.
 *
 * Nada de asset novo e nada de `Math.random`: a semente é fixa (20261129), então
 * o mesmo mapa dá os MESMOS tufos em qualquer aparelho e em qualquer quadro —
 * é isso que deixa o chão parado quando a câmera se mexe, e o que faz a abertura
 * das cerdas (que lê a pegada) ser estável.
 *
 * `x`/`z` saem em unidades de MUNDO (célula + jitter), a mesma coordenada que o
 * splat da superfície lê — sem conversão no desenho.
 *
 * Números de desenho: `dados/superficie.json` → `visual.grama` e `visual.flores`
 * (cópia em `web/src/data/`). A sim NÃO lê essa seção; as reservas abaixo
 * repetem os mesmos valores, no padrão de `sim/superficie.ts` e `sim/folhagem.ts`.
 */

import { X0, Z0 } from './natureza';

/** Semente fixa de design: os tufos são sempre os mesmos. */
export const SEMENTE = 20261129;

/** Jitter dentro da célula: o tufo nunca encosta na borda (evita costura). */
export const JITTER_MIN = 0.1;
export const JITTER_MAX = 0.9;

/**
 * Aglomeração: a densidade não é fixa por célula (isso lê como xadrez), ela vem
 * de um ruído de BAIXA FREQUÊNCIA — uma quadra a cada `BLOCO_DENSIDADE` células.
 * Células vizinhas ficam parecidas, então nascem moitas encostadas em clareiras,
 * e as moitas são também as mais altas (ver `tufosDaCelula`/`semearTufos`).
 */
export const BLOCO_DENSIDADE = 6;
/** Faixa de tufos por célula; a média do JSON (12) cai no meio dela. */
export const TUFOS_MIN = 9;
export const TUFOS_MAX = 16;
/** `por_celula` de referência: com 12 a densidade cai em 9..16 por célula. */
const DENSIDADE_MEDIA = 12;

/**
 * Orçamento de desenho: 4 triângulos por tufo (uma lâmina cada) e 6 por flor
 * (ver `grama_view`). 32 500 tufos fecham o teto de ~130 mil triângulos.
 */
export const TETO_TUFOS = 32500;
export const TETO_FLORES = 1200;

/** Cores por estação na ordem do ano (primavera, verão, outono, inverno). */
const CORES_PADRAO: [number, number, number][][] = [
  [
    [0.46, 0.7, 0.26],
    [0.58, 0.78, 0.32],
  ],
  [
    [0.36, 0.56, 0.22],
    [0.44, 0.64, 0.26],
  ],
  [
    [0.62, 0.52, 0.22],
    [0.74, 0.6, 0.26],
  ],
  [
    [0.4, 0.36, 0.24],
    [0.5, 0.44, 0.28],
  ],
];

/**
 * Configuração da grama. TUDO opcional: o JSON manda e a reserva abaixo cobre
 * cfg ausente, parcial ou inválido. `origem` e `limite` não estão no JSON: são
 * do desenho (canto do mundo e teto de orçamento), também com reserva.
 */
export interface GramaCfg {
  /** Tufos por célula de grama, em MÉDIA (inteiro; 0 desliga). */
  por_celula?: number;
  /** Faixa de altura em unidades de mundo (min, max). */
  altura?: [number, number];
  /** Largura da base da lâmina em unidades de mundo. */
  largura?: number;
  /** Quanto a pegada ABRE a cerda (0 = fecha nada, 1 = deita no chão). */
  abre?: number;
  /** Quanto a neve ENCURTA a cerda (0..1). */
  neve_encurta?: number;
  /** Quanto a umidade escurece a cerda (0..1). */
  molhado_escurece?: number;
  /** Amplitude do balanço de vento na ponta (unidades de mundo). */
  vento?: number;
  /** Uma entrada por estação: [cor A, cor B] (RGB 0..1). */
  cores?: [number, number, number][][];
  /** Canto (x0,z0) do mundo — o mesmo `origem` do chão. */
  origem?: [number, number];
  /** Teto de tufos (orçamento de desenho). */
  limite?: number;
}

/** Configuração das flores: mesma ideia, com a cor em índice. */
export interface FlorCfg {
  /** Probabilidade de flor numa célula de grama (0..1). */
  por_celula?: number;
  /** Tamanho da flor em unidades de mundo (altura do cabinho + quadrados). */
  tamanho?: number;
  /** Cores possíveis (RGB 0..1); o `cor` de cada flor é o índice. */
  cores?: [number, number, number][];
  /** Canto (x0,z0) do mundo — o mesmo `origem` do chão. */
  origem?: [number, number];
  /** Teto de flores (orçamento de desenho). */
  limite?: number;
}

/** O que `lerGrama` devolve: todos os campos presentes. */
export type GramaResolvida = Required<GramaCfg>;
/** O que `lerFlor` devolve: todos os campos presentes. */
export type FlorResolvida = Required<FlorCfg>;

/** A reserva: os mesmos valores de `dados/superficie.json` → `visual.grama`. */
export const PADRAO_GRAMA: GramaResolvida = {
  por_celula: 12,
  altura: [0.16, 0.48],
  largura: 0.07,
  abre: 0.85,
  neve_encurta: 0.8,
  molhado_escurece: 0.25,
  vento: 0.35,
  cores: CORES_PADRAO,
  origem: [X0, Z0],
  limite: TETO_TUFOS,
};

/** A reserva: os mesmos valores de `dados/superficie.json` → `visual.flores`. */
export const PADRAO_FLOR: FlorResolvida = {
  por_celula: 0.12,
  tamanho: 0.1,
  cores: [
    [0.95, 0.86, 0.32],
    [0.92, 0.55, 0.66],
    [0.82, 0.86, 0.95],
  ],
  origem: [X0, Z0],
  limite: TETO_FLORES,
};

/** Um tufo: tudo o que a matriz da instância precisa, e nada mais. */
export interface Tufo {
  x: number;
  z: number;
  /** Giro em Y, 0..2π. */
  giro: number;
  /** Escala do tufo (0,8..1,25). */
  escala: number;
}

/** Uma flor: tufo + a cor (índice em `FlorCfg.cores`). */
export interface Flor {
  x: number;
  z: number;
  giro: number;
  escala: number;
  /** Índice da cor (0..cores.length-1). */
  cor: number;
}

// --- leitura do cfg ---------------------------------------------------------

function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function numero(v: unknown, padrao: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : padrao;
}

/** Número dentro de uma faixa fechada; fora dela (ou inválido) cai na reserva. */
function limitado(v: unknown, padrao: number, min: number, max: number): number {
  const n = numero(v, padrao);
  return n < min ? padrao : n > max ? padrao : n;
}

function par(v: unknown, padrao: [number, number]): [number, number] {
  if (!Array.isArray(v) || v.length < 2) return [padrao[0], padrao[1]];
  const a = numero(v[0], padrao[0]);
  const b = numero(v[1], padrao[1]);
  // Faixa invertida (max < min) ou negativa não vira tuft de altura negativa.
  if (!(a >= 0) || !(b >= a)) return [padrao[0], padrao[1]];
  return [a, b];
}

function triplo(v: unknown, padrao: [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [padrao[0], padrao[1], padrao[2]];
  return [numero(v[0], padrao[0]), numero(v[1], padrao[1]), numero(v[2], padrao[2])];
}

/** Fração 0..1: valor fora da faixa é APARADO (5 = "sempre"), não descartado. */
function fracao(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return Math.min(1, Math.max(0, n));
}

function origemDe(v: unknown, padrao: [number, number]): [number, number] {
  if (!Array.isArray(v) || v.length < 2) return [padrao[0], padrao[1]];
  const a = numero(v[0], padrao[0]);
  const b = numero(v[1], padrao[1]);
  return [a, b];
}

/** Uma estação do JSON: [cor A, cor B]; qualquer defeito cai na reserva daquela estação. */
function coresDe(v: unknown, padrao: [number, number, number][][]): [number, number, number][][] {
  if (!Array.isArray(v)) return padrao;
  const out: [number, number, number][][] = [];
  for (let i = 0; i < padrao.length; i++) {
    const est = v[i];
    const base = padrao[i];
    if (!Array.isArray(est) || est.length < 2) {
      out.push([base[0], base[1]]);
      continue;
    }
    out.push([triplo(est[0], base[0]), triplo(est[1], base[1])]);
  }
  return out;
}

function listaCores(v: unknown, padrao: [number, number, number][]): [number, number, number][] {
  if (!Array.isArray(v) || v.length === 0) return padrao;
  const out = v.map((c, i) => triplo(c, padrao[Math.min(i, padrao.length - 1)]));
  return out.length ? out : padrao;
}

/**
 * Seção `visual.grama` do `dados/superficie.json`, já validada. `cfg` pode ser
 * o JSON inteiro (como o `main` importa) ou só a seção — os dois funcionam.
 */
export function lerGrama(cfg: unknown): GramaResolvida {
  const raiz = registro(cfg) ?? {};
  const visual = registro(raiz.visual) ?? raiz;
  const g = registro(visual.grama) ?? {};

  return {
    // 12 é a MÉDIA por célula de grama (o semeio varia 9–16 pela aglomeração);
    // 46×62 = 2 852 células e o teto de 32 500 tufos fecham ~130 mil triângulos.
    por_celula: Math.round(limitado(g.por_celula, PADRAO_GRAMA.por_celula, 0, 12)),
    altura: par(g.altura, PADRAO_GRAMA.altura),
    largura: limitado(g.largura, PADRAO_GRAMA.largura, 0, 0.5),
    abre: limitado(g.abre, PADRAO_GRAMA.abre, 0, 1),
    neve_encurta: limitado(g.neve_encurta, PADRAO_GRAMA.neve_encurta, 0, 1),
    molhado_escurece: limitado(g.molhado_escurece, PADRAO_GRAMA.molhado_escurece, 0, 1),
    vento: limitado(g.vento, PADRAO_GRAMA.vento, 0, 2),
    cores: coresDe(g.cores, PADRAO_GRAMA.cores),
    origem: origemDe(g.origem, PADRAO_GRAMA.origem),
    limite: Math.max(0, Math.round(numero(g.limite, PADRAO_GRAMA.limite))),
  };
}

/** Seção `visual.flores` já validada (mesma regra de `lerGrama`). */
export function lerFlor(cfg: unknown): FlorResolvida {
  const raiz = registro(cfg) ?? {};
  const visual = registro(raiz.visual) ?? raiz;
  const f = registro(visual.flores) ?? {};

  return {
    por_celula: fracao(f.por_celula, PADRAO_FLOR.por_celula),
    tamanho: limitado(f.tamanho, PADRAO_FLOR.tamanho, 0, 1),
    cores: listaCores(f.cores, PADRAO_FLOR.cores),
    origem: origemDe(f.origem, PADRAO_FLOR.origem),
    limite: Math.max(0, Math.round(numero(f.limite, PADRAO_FLOR.limite))),
  };
}

// --- máscara e semeio -------------------------------------------------------

/** Medidas da grade de células (largura = a linha mais longa). */
export function medidasDe(celulas: string[]): { largura: number; altura: number } {
  const altura = Array.isArray(celulas) ? celulas.length : 0;
  let largura = 0;
  for (const linha of celulas ?? []) {
    if (typeof linha === 'string' && linha.length > largura) largura = linha.length;
  }
  return { largura, altura };
}

/**
 * 1 byte por célula: 255 onde o símbolo é grama, 0 no resto. Linha curta não
 * estoura: o que falta à direita fica 0 (fora do mapa não é grama). A largura é
 * a da linha MAIS LONGA, então a textura tem sempre o mesmo passo de linha.
 */
export function mascaraGrama(celulas: string[], grama = ','): Uint8Array {
  const { largura, altura } = medidasDe(celulas);
  const m = new Uint8Array(largura * altura);
  if (!largura || !altura) return m;
  for (let y = 0; y < altura; y++) {
    const linha = celulas[y];
    if (typeof linha !== 'string') continue;
    const fim = Math.min(linha.length, largura);
    for (let x = 0; x < fim; x++) {
      if (linha[x] === grama) m[y * largura + x] = 255;
    }
  }
  return m;
}

/** LCG determinístico (o mesmo de `chao_view.ts`): nada aqui sorteia de verdade. */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Jitter dentro da célula, nunca na borda (a borda é do vizinho). */
function jitter(r: () => number): number {
  return JITTER_MIN + r() * (JITTER_MAX - JITTER_MIN);
}

/** Hash inteiro 2D → [0,1): determinístico e sem estado (o `sorteio` é sequencial). */
function hashDeCelula(x: number, y: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^
    Math.imul(y | 0, 0x165667b1) ^
    Math.imul(SEMENTE, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Densidade 0..1 da célula, interpolada com smoothstep entre os cantos de uma
 * quadra de `BLOCO_DENSIDADE` células — é isso que dá a MOITA (a célula puxa a
 * densidade das vizinhas, sem xadrez). O ganho de 1,6 espalha o miolo do ruído
 * (0,5) para os extremos; sem ele quase toda célula cairia na média.
 */
function densidadeDaCelula(cx: number, cy: number): number {
  const gx = cx / BLOCO_DENSIDADE;
  const gy = cy / BLOCO_DENSIDADE;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hashDeCelula(x0, y0);
  const b = hashDeCelula(x0 + 1, y0);
  const c = hashDeCelula(x0, y0 + 1);
  const d = hashDeCelula(x0 + 1, y0 + 1);
  const u = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  return Math.min(1, Math.max(0, 0.5 + (u - 0.5) * 1.6));
}

/**
 * Quantos tufos a célula recebe. `por_celula` é a MÉDIA: a quadra de densidade a
 * espalha em `TUFOS_MIN..TUFOS_MAX` (com 12 dá 9–16; com 1 dá 1 em toda célula,
 * que é o que os testes de canto usam).
 */
export function tufosDaCelula(cx: number, cy: number, porCelula: number): number {
  const desejado = TUFOS_MIN - 0.5 + (TUFOS_MAX - TUFOS_MIN) * densidadeDaCelula(cx, cy);
  return Math.max(0, Math.round((porCelula * desejado) / DENSIDADE_MEDIA));
}

/** Células de grama na ordem da grade (y depois x): a ordem é estável. */
function celulasDeGrama(mascara: Uint8Array, largura: number, altura: number): number[] {
  const out: number[] = [];
  if (largura <= 0 || altura <= 0) return out;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      // Qualquer byte não-zero é grama: a máscara daqui sai 255, mas um teste
      // ou um chamador pode passar 1 e a leitura continua certa.
      if (mascara[y * largura + x] !== 0) out.push(y * largura + x);
    }
  }
  return out;
}

/**
 * Semeia os tufos nas células de grama: `por_celula` é a MÉDIA e a aglomeração
 * de baixa frequência a espalha em `TUFOS_MIN..TUFOS_MAX` por célula (a célula
 * densa é também a mais alta — moita). Jitter dentro da célula, giro em Y e
 * escala. A `mascara` vem de `mascaraGrama` (255 grama).
 *
 * Se o total passar do orçamento (`cfg.limite`, 32 500), o semeio ESPAÇA os
 * tufos (guarda 1 a cada N) em vez de cortar o fim da lista — cortar deixaria
 * metade do mapa pelada e a outra metade cheia.
 */
export function semearTufos(
  mascara: Uint8Array,
  largura: number,
  altura: number,
  cfg: GramaCfg = {}
): Tufo[] {
  const por = Math.max(0, Math.round(numero(cfg.por_celula, PADRAO_GRAMA.por_celula)));
  const [x0, z0] = cfg.origem ?? PADRAO_GRAMA.origem;
  const teto = Math.max(0, Math.round(numero(cfg.limite, PADRAO_GRAMA.limite)));
  const celulas = celulasDeGrama(mascara, largura, altura);
  const out: Tufo[] = [];
  if (!por || !celulas.length || !teto) return out;

  // Espaçamento determinístico quando o mapa pede mais do que o orçamento: o
  // total desejado é a soma das contagens por célula (elas variam).
  let desejado = 0;
  for (const k of celulas) desejado += tufosDaCelula(k % largura, Math.floor(k / largura), por);
  const passo = Math.max(1, Math.ceil(desejado / teto));
  const r = sorteio(SEMENTE);
  let n = 0;
  for (const k of celulas) {
    const cx = k % largura;
    const cy = Math.floor(k / largura);
    const quantos = tufosDaCelula(cx, cy, por);
    // Moita: a célula densa é a mais alta; o `sorte` por tufo ainda varia.
    const moita = densidadeDaCelula(cx, cy);
    for (let i = 0; i < quantos; i++) {
      // Os sorteios acontecem SEMPRE, mesmo para o tufo que o espaçamento
      // descarta: assim a lista não muda quando só o teto muda.
      const jx = jitter(r);
      const jz = jitter(r);
      const giro = r() * Math.PI * 2;
      const sorte = r();
      const escala = 0.8 + 0.45 * (0.65 * moita + 0.35 * sorte);
      if (n % passo === 0 && out.length < teto) {
        out.push({ x: x0 + cx + jx, z: z0 + cy + jz, giro, escala });
      }
      n++;
    }
  }
  return out;
}

/**
 * Semeia as flores: `por_celula` é uma FRAÇÃO (0,12 = 12% das células de grama
 * viram flor). A cor é o índice sorteado em `cfg.cores`. Só em célula de grama.
 */
export function semearFlores(
  mascara: Uint8Array,
  largura: number,
  altura: number,
  cfg: FlorCfg = {}
): Flor[] {
  const por = limitado(cfg.por_celula, PADRAO_FLOR.por_celula, 0, 1);
  const [x0, z0] = cfg.origem ?? PADRAO_FLOR.origem;
  const teto = Math.max(0, Math.round(numero(cfg.limite, PADRAO_FLOR.limite)));
  const nCores = Math.max(1, cfg.cores?.length ?? PADRAO_FLOR.cores.length);
  const celulas = celulasDeGrama(mascara, largura, altura);
  const out: Flor[] = [];
  if (!por || !celulas.length || !teto) return out;

  const passo = Math.max(1, Math.ceil((celulas.length * por) / teto));
  const r = sorteio(SEMENTE + 977);
  let n = 0;
  for (const k of celulas) {
    const cx = k % largura;
    const cy = Math.floor(k / largura);
    // Seis sorteios por célula, sempre na mesma ordem: a decisão de florar não
    // desalinha a sequência (o mesmo mapa dá sempre as mesmas flores).
    const sorte = r();
    const jx = jitter(r);
    const jz = jitter(r);
    const giro = r() * Math.PI * 2;
    const escala = 0.8 + r() * 0.4;
    const cor = Math.min(nCores - 1, Math.floor(r() * nCores));
    if (sorte < por && n % passo === 0 && out.length < teto) {
      out.push({ x: x0 + cx + jx, z: z0 + cy + jz, giro, escala, cor });
    }
    n++;
  }
  return out;
}
