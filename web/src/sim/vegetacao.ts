/**
 * VEGETAÇÃO — a GRAMA VOLUMÉTRICA, lado da simulação (fatia "grama
 * volumétrica" do plano de clima, 2026-11-29).
 *
 * O pedido do operador: o chão já tem cor, grão e splat, mas não tem VOLUME.
 * Aqui mora só o QUE existe no chão: a máscara de grama derivada das células do
 * mapa, a lista de tufos de cerda (posição, giro, escala), a lista de CARTÕES do
 * carpete (a camada de cartões texturizados que fecha o piso) e a lista de
 * flores. Quem desenha é `web/src/grama_view.ts`, com um `InstancedMesh` por
 * lista.
 *
 * Nada de asset novo e nada de `Math.random`: a semente é fixa (20261129), então
 * o mesmo mapa dá os MESMOS tufos em qualquer aparelho e em qualquer quadro —
 * é isso que deixa o chão parado quando a câmera se mexe, e o que faz a abertura
 * das cerdas (que lê a pegada) ser estável.
 *
 * `x`/`z` saem em unidades de MUNDO (célula + jitter), a mesma coordenada que o
 * splat da superfície lê — sem conversão no desenho.
 *
 * BORDA CONTÍNUA (2026-11-30, queixa do operador): a máscara por célula cortava
 * a grama em degrau de 1 unidade e o operador via a "zona de plantio"
 * reta/triangular nas margens do rio e na fronteira da mata. Agora o semeio
 * consulta dois campos de 4×4 amostras por célula (ver a seção "campo de borda
 * e de altura"): a DENSIDADE, que desmancha a linha da máscara numa orla
 * desfiada de 1–2 células, e a ALTURA do chão (legenda dos terrenos), que põe
 * cada tufo no piso da célula em vez de y=0. Nada disso usa `Math.random`.
 *
 * ORLA ENCOLHIDA E ADENSADA (2026-12-01, segunda queixa): o cartão de 1,05
 * unidade que sobrava sozinho na fronteira lia como painel. Entrou um TERCEIRO
 * campo, a PROFUNDIDADE no grupo (`campoInterior`, até `ORLA_RAIO` células): o
 * tamanho do tufo/cartão vai de `ORLA_ESCALA` (0,4) na fronteira a 1 no miolo,
 * e a célula rasa repete o elemento `1/f²` vezes (contagem inversa da ÁREA, sem
 * sorteio). A orla termina em MUITOS elementos PEQUENOS — a área gramada recede
 * em tamanho e cresce em quantidade, em vez de acabar num recorte de billboards
 * grandes.
 *
 * Números de desenho: `dados/superficie.json` → `visual.grama` e `visual.flores`
 * (cópia em `web/src/data/`). A sim NÃO lê essa seção; as reservas abaixo
 * repetem os mesmos valores, no padrão de `sim/superficie.ts` e `sim/folhagem.ts`.
 */

import { ALTURA_NIVEL, X0, Z0 } from './natureza';

/** Semente fixa de design: os tufos são sempre os mesmos. */
export const SEMENTE = 20261129;

/** Jitter dentro da célula: as FLORES continuam plantadas na célula de grama. */
export const JITTER_MIN = 0.1;
export const JITTER_MAX = 0.9;

/**
 * A FRANJA da borda: o candidato pode nascer até `FRANJA` célula FORA da célula
 * de grama (0,6). Quem decide se ele vira tufo é o campo de densidade — no
 * miolo passa tudo, na borda passa pouco. É isso que troca a linha reta da
 * máscara por uma orla desfiada.
 */
export const FRANJA = 0.6;

/**
 * ENCOLHIMENTO DA ORLA (2026-12-01, segunda queixa): na fronteira do gramado o
 * elemento não pode ter o tamanho do miolo. Um cartão de 1,05 unidade sozinho no
 * fim da grama lê como painel/billboard; o mesmo cartão pela metade lê como tufo
 * pequeno. O fator vai de `ORLA_ESCALA` (fronteira) a 1 (miolo).
 *
 * A CONTAGEM é determinística e proporcional a `1 / fator²`, isto é, ao inverso
 * da ÁREA do elemento. Não é sorteio: se o cartão encolhe para 45%, ele é
 * repetido ~4,9× no mesmo lugar. Assim o preenchimento (volume de grama) fica
 * constante enquanto o tamanho cai — a fronteira vira uma multidão de tufos
 * pequenos, não uma orla rala. `DENSIDADE_MIN` é o corte DURO do campo: abaixo
 * dele não se planta, e a linha da grama é essa isocurva, não uma chance.
 */
export const ORLA_ESCALA = 0.4;
export const DENSIDADE_MIN = 0.12;

/**
 * Profundidade da orla, em CÉLULAS: o encolhimento olha até `ORLA_RAIO` células
 * para dentro do grupo. O campo de densidade sozinho só cobre 1 célula (e chega
 * a ~1 já no meio dela), então o cartão da última fileira continuava grande; a
 * distância até o fora-da-grama dá uma rampa larga o bastante para a fronteira
 * inteira terminar em tufos pequenos.
 */
export const ORLA_RAIO = 2.5;

/**
 * Fator de tamanho pela profundidade no grupo (0..1). Puro e testável: 0,4 na
 * fronteira (interior 0) e 1 no miolo (interior 1), com smoothstep para a orla
 * não virar um degrau de tamanho.
 */
export function fatorOrla(interior: number): number {
  const d = interior < 0 ? 0 : interior > 1 ? 1 : interior;
  return ORLA_ESCALA + (1 - ORLA_ESCALA) * suave(d);
}

/**
 * Sobreamostragem: a borda e a franja rejeitam parte dos candidatos, então o
 * semeio gera um pouco mais do que a conta antiga para o miolo continuar cheio.
 */
const SOBREAMOSTRA = 1.02;

/**
 * Aglomeração: a densidade não é fixa por célula (isso lê como xadrez), ela vem
 * de um ruído de BAIXA FREQUÊNCIA — uma quadra a cada `BLOCO_DENSIDADE` células.
 * Células vizinhas ficam parecidas, então nascem moitas encostadas em clareiras,
 * e as moitas são também as mais altas (ver `tufosDaCelula`/`semearTufos`).
 */
export const BLOCO_DENSIDADE = 6;
/**
 * Faixa de tufos por célula da aglomeração; a média do JSON (12) cai no meio
 * dela. Com o campo de borda a contagem ganha o ruído do sorteio (a franja é
 * caso a caso), então a faixa é a da MÉDIA da moita, não um contrato por célula.
 */
export const TUFOS_MIN = 9;
export const TUFOS_MAX = 16;
/** `por_celula` de referência: com 12 a densidade cai em 9..16 por célula. */
const DENSIDADE_MEDIA = 12;

/**
 * Orçamento de desenho: 9 triângulos por tufo de cerda (3 lâminas curvas de 2
 * segmentos), 4 por cartão do carpete e 6 por flor (ver `grama_view`). Com a
 * orla em `1/f²`, ~38,4 mil tufos + ~64,6 mil cartões fecham ~606 mil
 * triângulos em três draw calls — a fronteira é o que mais cresce.
 */
export const TETO_TUFOS = 40000;
export const TETO_CARTOES = 100000;
export const TETO_FLORES = 1200;

/**
 * Carpete: o cartão é a camada que FECHA o piso (o tufo de cerda é fino demais
 * para isso — 4 lâminas de 7 cm de largura deixam o chão aparecer entre elas,
 * que é a queixa do operador). A densidade segue a mesma aglomeração dos tufos,
 * mas em faixa própria: com `cartoes` 20 a média é 20 e a faixa, 13..28.
 */
export const CARTOES_MIN = 13;
export const CARTOES_MAX = 28;
/** `cartoes` de referência: com 20 a densidade cai em 13..28 por célula. */
const CARTOES_MEDIA = 20;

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
  /** Tufos de cerda por célula de grama, em MÉDIA (inteiro; 0 desliga). */
  por_celula?: number;
  /** Cartões do carpete por célula de grama, em MÉDIA (inteiro; 0 desliga). */
  cartoes?: number;
  /** Faixa de altura da cerda em unidades de mundo (min, max). */
  altura?: [number, number];
  /** Largura da base da lâmina em unidades de mundo. */
  largura?: number;
  /** Largura do cartão do carpete em unidades de mundo (antes de `escala_cartao`). */
  cartao_largura?: number;
  /** Altura do cartão do carpete em unidades de mundo (antes de `escala_cartao`). */
  cartao_altura?: number;
  /** Multiplicador geral do cartão (o operador afina o tamanho por aqui). */
  escala_cartao?: number;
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
  /** Teto de tufos de cerda (orçamento de desenho). */
  limite?: number;
  /** Teto de cartões do carpete (orçamento de desenho). */
  limite_cartoes?: number;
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
  cartoes: 20,
  altura: [0.18, 0.52],
  largura: 0.07,
  cartao_largura: 1.05,
  cartao_altura: 0.34,
  escala_cartao: 1,
  abre: 0.85,
  neve_encurta: 0.8,
  molhado_escurece: 0.25,
  vento: 0.35,
  cores: CORES_PADRAO,
  origem: [X0, Z0],
  limite: TETO_TUFOS,
  limite_cartoes: TETO_CARTOES,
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
  /** Escala do tufo (0,8..1,25) vinda da moita. */
  escala: number;
  /**
   * Encolhimento da orla (0,4..1): multiplica a largura E a altura no desenho.
   * 1 no miolo, menor quanto mais perto da fronteira do gramado.
   */
  orla: number;
}

/**
 * Um cartão do carpete: o tufo de lâminas TEXTURIZADAS que fecha o piso. A
 * largura e a altura saem do JSON (`cartao_largura`/`cartao_altura`); aqui vão
 * só os multiplicadores por instância, para o carpete não parecer azulejo.
 */
export interface Cartao {
  x: number;
  z: number;
  /** Giro em Y, 0..2π: cada cartão vira para um lado. */
  giro: number;
  /** Escala de largura por instância (0,78..1,28). */
  escala: number;
  /** Multiplicador de ALTURA por instância (0,7..1,25): carpete de alturas. */
  altura: number;
  /**
   * Encolhimento da orla (0,4..1): multiplica largura e altura no desenho.
   * É o que troca o painel grande da fronteira por uma franja de tufos pequenos.
   */
  orla: number;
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
    // 12 é a MÉDIA por célula de grama (o semeio varia 9–16 pela aglomeração).
    por_celula: Math.round(limitado(g.por_celula, PADRAO_GRAMA.por_celula, 0, 24)),
    // 20 cartões em média: a camada que fecha o piso (o chão não aparece entre
    // as lâminas na altura de câmera normal). 0 desliga o carpete.
    cartoes: Math.round(limitado(g.cartoes, PADRAO_GRAMA.cartoes, 0, 40)),
    altura: par(g.altura, PADRAO_GRAMA.altura),
    largura: limitado(g.largura, PADRAO_GRAMA.largura, 0, 0.5),
    cartao_largura: limitado(g.cartao_largura, PADRAO_GRAMA.cartao_largura, 0.1, 4),
    cartao_altura: limitado(g.cartao_altura, PADRAO_GRAMA.cartao_altura, 0.05, 1.5),
    escala_cartao: limitado(g.escala_cartao, PADRAO_GRAMA.escala_cartao, 0.2, 3),
    abre: limitado(g.abre, PADRAO_GRAMA.abre, 0, 1),
    neve_encurta: limitado(g.neve_encurta, PADRAO_GRAMA.neve_encurta, 0, 1),
    molhado_escurece: limitado(g.molhado_escurece, PADRAO_GRAMA.molhado_escurece, 0, 1),
    vento: limitado(g.vento, PADRAO_GRAMA.vento, 0, 2),
    cores: coresDe(g.cores, PADRAO_GRAMA.cores),
    origem: origemDe(g.origem, PADRAO_GRAMA.origem),
    limite: Math.max(0, Math.round(numero(g.limite, PADRAO_GRAMA.limite))),
    limite_cartoes: Math.max(0, Math.round(numero(g.limite_cartoes, PADRAO_GRAMA.limite_cartoes))),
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

// --- campo de borda (densidade) e de altura --------------------------------

/**
 * CAMPO CONTÍNUO DA BORDA (2026-11-30, queixa do operador): a máscara por
 * célula corta a grama em degrau de 1 unidade, e o operador viu a "zona de
 * plantio" reta/triangular nas bordas do rio e na fronteira da mata. A resposta
 * é um campo de 4×4 amostras por célula (184×248 no mapa real) que desmancha a
 * linha da célula em 1–2 células de transição:
 *
 * 1. **Distância com sinal**: cada amostra mede a distância (em células) até a
 *    célula do outro tipo, por chamfer; dentro da grama é positiva, fora é
 *    negativa. É o que impede o alisamento de "fechar" um corredor estreito
 *    (trilha de 1 célula, rio) — o miolo do corredor fica longe da grama e a
 *    densidade cai a quase zero em vez de virar 2/3 como numa média simples.
 * 2. **Rampa** de 0 a 1 em `±RAIO_BORDA` célula e **duas passadas de média
 *    box 3×3** para tirar o degrau do chamfer.
 * 3. **Ruído de valor periódico** (LCG determinístico, sem `Math.random`) somado
 *    ao limiar: a borda fica "desfiada", com dedos de grama e clareiras de
 *    areia, nunca uma reta nem um bico.
 *
 * O semeio consulta o campo por `densidadeEm` (bilinear, em unidade de mundo):
 * no miolo dá ~1 (a moita fica inteira), na fronteira cai para 0,2–0,7 e fora
 * da grama sobra uma franja rala de até ~0,6 célula.
 */
export const ESCALA_CAMPO = 8;
/** Meia-largura da transição da borda, em células. */
export const RAIO_BORDA = 1.0;
/**
 * Símbolos em que a grama não nasce NEM como franja: água, rocha, a trilha,
 * AREIA e VAU. A trilha é do jogador (a fita do caminho fica 7 cm acima do chão
 * e a franja furaria o piso dela); areia pura e o vau (as "pontes" de cascalho)
 * ficam limpos — grama em cima deles era a queixa do operador. Terra, rampa e
 * planalto continuam aceitando a orla, que é o que desmancha a linha reta.
 */
export const SEM_GRAMA = '~#p.v';
/** Margem mínima da grama até a água, em células. */
export const MARGEM_AGUA = 0.6;

/** Meia-amplitude do ruído somado ao limiar da borda (0,26). */
const AMPLITUDE_RUIDO = 0.9;
/** Limiar da rampa: abaixo disto a borda é 0; acima, 1. */
const LIMIAR_BAIXO = 0.18;
const LIMIAR_ALTO = 0.82;
/** Período e passo (em amostras) do ruído de valor: 0,75 célula por nó. */
const RUIDO_PERIODO = 64;
const RUIDO_PASSO = 3;

/** Um campo de amostras por célula (densidade da borda ou altura do chão). */
export interface Campo {
  /** Amostras na horizontal (células × `escala`). */
  largura: number;
  /** Amostras na vertical. */
  altura: number;
  /** Amostras por célula (4). */
  escala: number;
  /** Canto (x0,z0) do mundo da amostra (0,0). */
  origem: [number, number];
  /** Amostras na ordem y·largura + x. */
  dados: Float32Array;
}

function campoVazio(largura: number, altura: number, origem: [number, number]): Campo {
  const escala = ESCALA_CAMPO;
  return {
    largura: Math.max(1, largura * escala),
    altura: Math.max(1, altura * escala),
    escala,
    origem: [origem[0], origem[1]],
    dados: new Float32Array(Math.max(1, largura * escala) * Math.max(1, altura * escala)),
  };
}

function limitar01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function suave(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Bilinear no campo, em unidade de mundo. Fora do mapa, a amostra da borda é
 * repetida (o campo é `ClampToEdge`): nada de NaN e nada de "zero" no canto.
 */
function amostraBilinear(campo: Campo, x: number, z: number): number {
  const { largura, altura, escala, origem, dados } = campo;
  if (!largura || !altura || !dados.length) return 0;
  const fx = (x - origem[0]) * escala;
  const fz = (z - origem[1]) * escala;
  const cx = Math.min(largura - 1, Math.max(0, fx));
  const cz = Math.min(altura - 1, Math.max(0, fz));
  const x0 = Math.min(largura - 1, Math.floor(cx));
  const z0 = Math.min(altura - 1, Math.floor(cz));
  const x1 = Math.min(largura - 1, x0 + 1);
  const z1 = Math.min(altura - 1, z0 + 1);
  const tx = cx - x0;
  const tz = cz - z0;
  const a = dados[z0 * largura + x0];
  const b = dados[z0 * largura + x1];
  const c = dados[z1 * largura + x0];
  const d = dados[z1 * largura + x1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

/** Densidade 0..1 da borda na posição de MUNDO (bilinear). */
export function densidadeEm(campo: Campo, x: number, z: number): number {
  return limitar01(amostraBilinear(campo, x, z));
}

/** Profundidade 0..1 no grupo na posição de MUNDO (bilinear). */
export function interiorEm(campo: Campo, x: number, z: number): number {
  return limitar01(amostraBilinear(campo, x, z));
}

/** Altura (y) do chão na posição de MUNDO (bilinear). */
export function alturaEm(campo: Campo, x: number, z: number): number {
  return amostraBilinear(campo, x, z);
}

/**
 * Chamfer 3-4: distância (em amostras) de cada amostra até a amostra mais
 * próxima marcada em `semente`. Duas passadas, O(n) — o campo inteiro sai em
 * poucos milissegundos.
 */
function distanciaChamfer(semente: Uint8Array, largura: number, altura: number): Float32Array {
  const INF = 1e6;
  const d = new Float32Array(largura * altura);
  for (let i = 0; i < d.length; i++) d[i] = semente[i] ? 0 : INF;
  const R = 1;
  const D = Math.SQRT2;
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = y * largura + x;
      let v = d[i];
      if (x > 0 && d[i - 1] + R < v) v = d[i - 1] + R;
      if (y > 0) {
        if (d[i - largura] + R < v) v = d[i - largura] + R;
        if (x > 0 && d[i - largura - 1] + D < v) v = d[i - largura - 1] + D;
        if (x + 1 < largura && d[i - largura + 1] + D < v) v = d[i - largura + 1] + D;
      }
      d[i] = v;
    }
  }
  for (let y = altura - 1; y >= 0; y--) {
    for (let x = largura - 1; x >= 0; x--) {
      const i = y * largura + x;
      let v = d[i];
      if (x + 1 < largura && d[i + 1] + R < v) v = d[i + 1] + R;
      if (y + 1 < altura) {
        if (d[i + largura] + R < v) v = d[i + largura] + R;
        if (x > 0 && d[i + largura - 1] + D < v) v = d[i + largura - 1] + D;
        if (x + 1 < largura && d[i + largura + 1] + D < v) v = d[i + largura + 1] + D;
      }
      d[i] = v;
    }
  }
  return d;
}

/** Duas passadas de média 3×3 (borda tratada por clamp). */
function alisarBox(base: Float32Array, largura: number, altura: number): void {
  const tmp = new Float32Array(base.length);
  for (let passada = 0; passada < 2; passada++) {
    for (let y = 0; y < altura; y++) {
      for (let x = 0; x < largura; x++) {
        let soma = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= altura) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= largura) continue;
            soma += base[yy * largura + xx];
            n++;
          }
        }
        tmp[y * largura + x] = n ? soma / n : 0;
      }
    }
    base.set(tmp);
  }
}

/** Hash de inteiros → [0,1), periódico na treliça do ruído. */
function hashRuido(ix: number, iy: number): number {
  const m = (n: number) => ((n % RUIDO_PERIODO) + RUIDO_PERIODO) % RUIDO_PERIODO;
  let h =
    Math.imul(m(ix), 0x27d4eb2d) ^
    Math.imul(m(iy), 0x165667b1) ^
    Math.imul(SEMENTE + 7919, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruído de valor periódico em [-1,1] (treliça de `RUIDO_PASSO` amostras). */
function ruidoValor(x: number, y: number): number {
  const u = x / RUIDO_PASSO;
  const v = y / RUIDO_PASSO;
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const sx = suave(u - x0);
  const sy = suave(v - y0);
  const a = hashRuido(x0, y0);
  const b = hashRuido(x0 + 1, y0);
  const c = hashRuido(x0, y0 + 1);
  const d = hashRuido(x0 + 1, y0 + 1);
  const u1 = a + (b - a) * sx;
  const u2 = c + (d - c) * sx;
  return (u1 + (u2 - u1) * sy) * 2 - 1;
}

/**
 * O campo de DENSIDADE da grama (0..1) a 4×4 amostras por célula, a partir da
 * máscara de célula. É determinístico: mesma máscara e mesmo canto, mesmo campo.
 */
export function campoDensidade(
  mascara: Uint8Array,
  largura: number,
  altura: number,
  origem: [number, number] = [X0, Z0]
): Campo {
  const campo = campoVazio(largura, altura, origem);
  if (largura <= 0 || altura <= 0 || !mascara.length) return campo;
  const { largura: w, altura: h, escala } = campo;
  const grama = new Uint8Array(w * h);
  const naoGrama = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.min(altura - 1, Math.floor(y / escala));
    for (let x = 0; x < w; x++) {
      const cx = Math.min(largura - 1, Math.floor(x / escala));
      const i = y * w + x;
      const g = mascara[cy * largura + cx] !== 0;
      grama[i] = g ? 1 : 0;
      naoGrama[i] = g ? 0 : 1;
    }
  }
  const dParaNao = distanciaChamfer(naoGrama, w, h);
  const dParaGrama = distanciaChamfer(grama, w, h);
  // Distância que satura a rampa: além dela a densidade já é 0 ou 1.
  const tetoDist = escala * RAIO_BORDA * 2 + 2;
  const base = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const d = grama[i] ? Math.min(dParaNao[i], tetoDist) : -Math.min(dParaGrama[i], tetoDist);
      base[i] = limitar01(0.5 + d / (escala * RAIO_BORDA * 2));
    }
  }
  alisarBox(base, w, h);
  // O ruído da borda é lido na amostra de MUNDO (2026-12-03): na amostra local
  // a mesma margem de gramado se desenhava diferente em cada janela.
  const amostraX0 = Math.round(origem[0] * escala);
  const amostraZ0 = Math.round(origem[1] * escala);
  for (let y = 0; y < h; y++) {
    const wy = y + amostraZ0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const wx = x + amostraX0;
      // Três oitavas: a LARGA (≈3 células) faz enseadas e pontas, a de 0,75
      // célula desmancha a linha da máscara e a fina (0,35) quebra as retas
      // longas que o operador via como borda retangular.
      const ruido =
        ruidoValor(wx * 0.12 + 5, wy * 0.12 + 11) * 0.55 +
        ruidoValor(wx, wy) * 0.30 +
        ruidoValor(wx * 2 + 17, wy * 2 + 31) * 0.15;
      // O ruído vale só na TRANSIÇÃO: no miolo (base 1) ele zera, para a
      // densidade continuar 1 e a moita não ficar esburacada.
      const limiar = base[i] + ruido * AMPLITUDE_RUIDO * (1 - base[i]);
      const t = limitar01((limiar - LIMIAR_BAIXO) / (LIMIAR_ALTO - LIMIAR_BAIXO));
      campo.dados[i] = suave(t);
    }
  }
  return campo;
}

/**
 * O campo de PROFUNDIDADE do grupo (0 = fronteira, 1 = miolo), a 4×4 amostras
 * por célula. Usa a distância (chamfer, em amostras) até a amostra de
 * fora-da-grama mais próxima, normalizada por `ORLA_RAIO` células. É o que faz
 * a orla inteira de um grupo pequeno/isolado encolher, e não só o fio de 1
 * célula que a densidade desmancha.
 */
export function campoInterior(
  mascara: Uint8Array,
  largura: number,
  altura: number,
  origem: [number, number] = [X0, Z0]
): Campo {
  const campo = campoVazio(largura, altura, origem);
  if (largura <= 0 || altura <= 0 || !mascara.length) return campo;
  const { largura: w, altura: h, escala } = campo;
  const naoGrama = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.min(altura - 1, Math.floor(y / escala));
    for (let x = 0; x < w; x++) {
      const cx = Math.min(largura - 1, Math.floor(x / escala));
      naoGrama[y * w + x] = mascara[cy * largura + cx] !== 0 ? 0 : 1;
    }
  }
  const distancia = distanciaChamfer(naoGrama, w, h);
  const teto = escala * ORLA_RAIO;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      campo.dados[i] = naoGrama[i] ? 0 : suave(Math.min(1, distancia[i] / teto));
    }
  }
  return campo;
}

/**
 * Campo de DISTÂNCIA ATÉ A ÁGUA, em células, a 4×4 amostras por célula. Não é
 * bloqueio de célula: o valor é contínuo, então a grama é contida a
 * `MARGEM_AGUA` célula da água com uma borda que segue a margem, sem a linha
 * retangular de um bloqueio por célula.
 */
export function campoAgua(
  celulas: string[],
  origem: [number, number] = [X0, Z0]
): Campo {
  const { largura, altura } = medidasDe(celulas);
  const campo = campoVazio(largura, altura, origem);
  if (largura <= 0 || altura <= 0) return campo;
  const { largura: w, altura: h, escala } = campo;
  const agua = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.min(altura - 1, Math.floor(y / escala));
    const linha = celulas[cy];
    for (let x = 0; x < w; x++) {
      const cx = Math.min(largura - 1, Math.floor(x / escala));
      agua[y * w + x] = typeof linha === 'string' && linha[cx] === '~' ? 1 : 0;
    }
  }
  const distancia = distanciaChamfer(agua, w, h);
  for (let i = 0; i < campo.dados.length; i++) campo.dados[i] = distancia[i] / escala;
  return campo;
}

/** Distância até a água em células (bilinear); 0 na água. */
export function distanciaAguaEm(campo: Campo, x: number, z: number): number {
  return Math.max(0, amostraBilinear(campo, x, z));
}

/** 255 onde a célula é água ou rocha: nem a franja da grama nasce ali. */
export function bloqueioGrama(celulas: string[]): Uint8Array {
  const { largura, altura } = medidasDe(celulas);
  const b = new Uint8Array(largura * altura);
  for (let y = 0; y < altura; y++) {
    const linha = celulas[y];
    if (typeof linha !== 'string') continue;
    const fim = Math.min(linha.length, largura);
    for (let x = 0; x < fim; x++) {
      if (SEM_GRAMA.includes(linha[x])) b[y * largura + x] = 255;
    }
  }
  return b;
}

/** Altura em níveis de um símbolo na legenda (`terrenos.json`); `null` = sem dado. */
function nivelDoSimbolo(simbolo: string, legenda: Record<string, unknown> | null): number | null {
  // Água não tem altura de plantio: o leito do rio é uma cova, não um piso.
  if (simbolo === '~') return null;
  const entrada = legenda?.[simbolo];
  const reg = registro(entrada);
  if (reg && typeof reg.altura === 'number' && Number.isFinite(reg.altura)) return reg.altura;
  // Sem legenda (ou símbolo desconhecido) tudo é chão: nível 1.
  return 1;
}

export interface CampoAlturaOpcoes {
  /** Canto (x0,z0) do mundo — o mesmo do chão. */
  origem?: [number, number];
  /** Y do chão andável (nível 1). A cena detalhada tem 0; a gerada, 0,4. */
  yNivel1?: number;
  /**
   * Nível por célula (linhas `z`, colunas `x`) quando o mapa não tem um nível
   * fixo por símbolo — o caso da janela procedural, em que `,` cobre níveis
   * 1..8. Célula com nível 0 (mar) fica sem dado, como o `~`: a água não puxa a
   * altura do barranco.
   */
  niveis?: number[][];
}

/**
 * O campo de ALTURA do plantio: 4×4 amostras por célula, a partir dos símbolos
 * e da legenda (`altura` em níveis × `ALTURA_NIVEL`). A grama nasce nesta
 * altura (menos 2 cm), então rampa (`/`, 1,5) e planalto (`^`, 2) recebem a
 * grama no piso certo, em vez de y=0. A água fica sem dado (peso 0) e é
 * preenchida pelos vizinhos, para a borda do rio não afundar a grama do barranco.
 */
export function campoAltura(
  celulas: string[],
  legenda?: unknown,
  opcoes: CampoAlturaOpcoes = {}
): Campo {
  const { largura, altura } = medidasDe(celulas);
  const origem = opcoes.origem ?? [X0, Z0];
  const yNivel1 = Number.isFinite(opcoes.yNivel1) ? (opcoes.yNivel1 as number) : 0;
  const campo = campoVazio(largura, altura, origem);
  if (largura <= 0 || altura <= 0) return campo;
  const { largura: w, altura: h, escala } = campo;
  const reg = registro(legenda);
  const niveis = Array.isArray(opcoes.niveis) ? opcoes.niveis : null;
  const soma = new Float32Array(w * h);
  const peso = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const cy = Math.min(altura - 1, Math.floor(y / escala));
    const linha = celulas[cy];
    for (let x = 0; x < w; x++) {
      const cx = Math.min(largura - 1, Math.floor(x / escala));
      const i = y * w + x;
      if (niveis) {
        // Janela procedural: o nível é por CÉLULA, não por símbolo. Mar (0) é
        // sem dado; a terra entra na altura do seu nível.
        const nivel = niveis[cy]?.[cx];
        if (!(typeof nivel === 'number' && Number.isFinite(nivel) && nivel > 0)) continue;
        soma[i] = yNivel1 + (nivel - 1) * ALTURA_NIVEL;
        peso[i] = 1;
        continue;
      }
      const simbolo = typeof linha === 'string' ? linha[cx] ?? '' : '';
      const nivel = nivelDoSimbolo(simbolo, reg);
      if (nivel === null) continue; // água: sem dado
      soma[i] = yNivel1 + (nivel - 1) * ALTURA_NIVEL;
      peso[i] = 1;
    }
  }
  // Duas passadas de média 3×3 PONDERADA (a água não puxa a altura do barranco).
  alisarPonderado(soma, peso, w, h);
  // Buraco sem dado (leito do rio): herda a média dos vizinhos que têm altura.
  for (let rodada = 0; rodada < 8; rodada++) {
    if (!preencherBuracos(soma, peso, w, h)) break;
  }
  for (let i = 0; i < campo.dados.length; i++) {
    campo.dados[i] = peso[i] > 0 ? soma[i] / peso[i] : yNivel1;
  }
  return campo;
}

/** Média 3×3 ponderada: `peso` 0 não entra na conta (nem no divisor). */
function alisarPonderado(soma: Float32Array, peso: Float32Array, largura: number, altura: number): void {
  const sTmp = new Float32Array(soma.length);
  const pTmp = new Float32Array(peso.length);
  for (let passada = 0; passada < 2; passada++) {
    for (let y = 0; y < altura; y++) {
      for (let x = 0; x < largura; x++) {
        let s = 0;
        let p = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= altura) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= largura) continue;
            const i = yy * largura + xx;
            if (peso[i] <= 0) continue;
            // `soma` já é uma soma da passada anterior: acumula soma e peso para
            // que `soma / peso` continue sendo a média PONDERADA de verdade.
            s += soma[i];
            p += peso[i];
          }
        }
        const i = y * largura + x;
        sTmp[i] = p ? s : 0;
        pTmp[i] = p;
      }
    }
    soma.set(sTmp);
    peso.set(pTmp);
  }
  // Depois do alisamento, `soma` é uma SOMA (não média): quem lê divide por peso.
}

/** Uma rodada de dilatação dos pontos sem altura; devolve `false` se acabou. */
function preencherBuracos(soma: Float32Array, peso: Float32Array, largura: number, altura: number): boolean {
  let faltam = 0;
  const sTmp = new Float32Array(soma.length);
  const pTmp = new Float32Array(peso.length);
  sTmp.set(soma);
  pTmp.set(peso);
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = y * largura + x;
      if (peso[i] > 0) continue;
      let s = 0;
      let p = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= altura) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= largura) continue;
          const k = yy * largura + xx;
          if (peso[k] <= 0) continue;
          s += soma[k] / peso[k];
          p += 1;
        }
      }
      if (p) {
        sTmp[i] = s;
        pTmp[i] = p;
      } else {
        faltam++;
      }
    }
  }
  soma.set(sTmp);
  peso.set(pTmp);
  return faltam > 0;
}

/** LCG determinístico (o mesmo de `chao_view.ts`): nada aqui sorteia de verdade. */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * GRAMA ANCORADA NO MUNDO (2026-12-03). Antes as três camadas puxavam UM
 * sorteio sequencial pela ordem das células da janela, e a moita usava a
 * célula LOCAL: duas janelas vizinhas davam grama diferente no mesmo lugar, e
 * a cada troca de janela toda a grama da tela era trocada por outra. Agora
 * cada célula de MUNDO tem o seu sorteio (semente = hash da célula + sal da
 * camada): a mesma célula dá os mesmos tufos, cartões e flores em qualquer
 * janela ou chunk que a contenha.
 */
export function sementeDaCelula(x: number, y: number, sal: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(sal | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Sais das três camadas (as camadas não repetem o sorteio umas das outras). */
const SAL_TUFOS = SEMENTE;
const SAL_CARTOES = SEMENTE + 3557;
const SAL_FLORES = SEMENTE + 977;

/** Jitter dentro da célula (as flores continuam plantadas na célula). */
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
 * Densidade 0..1 da célula DE MUNDO, interpolada com smoothstep entre os cantos de uma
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

/** O que o semeio aceita além do cfg: o campo da borda e o bloqueio duro. */
export interface SemeioExtras {
  /** Campo de densidade (borda). Sem ele, o semeio monta o campo da máscara. */
  densidade?: Campo;
  /** Campo de profundidade no grupo (tamanho da orla). Sem ele, é montado. */
  interior?: Campo;
  /** Campo de distância até a água (margem). Sem ele, não há margem. */
  agua?: Campo;
  /** 255 onde não se planta de jeito nenhum (água/rocha); ver `bloqueioGrama`. */
  bloqueio?: Uint8Array;
}

/**
 * Encaixa a lista no teto ESPAÇANDO (não cortando o fim): pega `teto` itens
 * distribuídos pela lista inteira, que está em ordem de célula — metade do mapa
 * não fica pelada e a outra metade cheia.
 */
function noTeto<T>(lista: T[], teto: number): T[] {
  if (teto <= 0) return [];
  if (lista.length <= teto) return lista;
  const out: T[] = [];
  for (let i = 0; i < teto; i++) out.push(lista[Math.floor((i * lista.length) / teto)]);
  return out;
}

/**
 * O ponto do candidato: sai da célula de origem e pode cair até `FRANJA` célula
 * para fora. Devolve a posição RELATIVA à célula (pode ser negativa).
 */
function candidato(r: () => number): number {
  const largura = 1 + 2 * FRANJA;
  return 0.5 + (r() - 0.5) * largura;
}

/** `true` = o candidato caiu fora do mapa ou numa célula bloqueada (água/rocha). */
function bloqueado(
  bloqueio: Uint8Array | undefined,
  largura: number,
  altura: number,
  cx: number,
  cz: number
): boolean {
  if (cx < 0 || cz < 0 || cx >= largura || cz >= altura) return true;
  if (!bloqueio || !bloqueio.length) return false;
  return bloqueio[cz * largura + cx] !== 0;
}

/**
 * Semeia os tufos nas células de grama: `por_celula` é a MÉDIA e a aglomeração
 * de baixa frequência a espalha em `TUFOS_MIN..TUFOS_MAX` por célula (a célula
 * densa é também a mais alta — moita).
 *
 * Cada candidato nasce perto da célula (até `FRANJA` para fora) e é plantado se
 * a densidade do campo de borda passar de `DENSIDADE_MIN` (corte DURO, não
 * chance): miolo (~1) passa tudo, a fronteira termina na isocurva 0,12 com
 * MUITOS tufos PEQUENOS (`fatorOrla`). Água e rocha são bloqueadas de vez
 * (`bloqueioGrama`), então a franja só cai em areia, terra, trilha, rampa ou
 * planalto.
 *
 * A `mascara` vem de `mascaraGrama` (255 grama). Se o total passar do orçamento
 * (`cfg.limite`, 32 500), o semeio ESPAÇA os tufos pela lista inteira.
 */
export function semearTufos(
  mascara: Uint8Array,
  largura: number,
  altura: number,
  cfg: GramaCfg = {},
  extras: SemeioExtras = {}
): Tufo[] {
  const por = Math.max(0, Math.round(numero(cfg.por_celula, PADRAO_GRAMA.por_celula)));
  const [x0, z0] = cfg.origem ?? PADRAO_GRAMA.origem;
  const teto = Math.max(0, Math.round(numero(cfg.limite, PADRAO_GRAMA.limite)));
  const celulas = celulasDeGrama(mascara, largura, altura);
  if (!por || !celulas.length || !teto) return [];
  const campo = extras.densidade ?? campoDensidade(mascara, largura, altura, [x0, z0]);
  const interior = extras.interior ?? campoInterior(mascara, largura, altura, [x0, z0]);
  const agua = extras.agua;
  const out: Tufo[] = [];
  for (const k of celulas) {
    const cx = k % largura;
    const cy = Math.floor(k / largura);
    const wx = x0 + cx;
    const wz = z0 + cy;
    // Sorteio da CÉLULA DE MUNDO (ver `sementeDaCelula`).
    const r = sorteio(sementeDaCelula(wx, wz, SAL_TUFOS));
    // Contagem inversa da ÁREA: o tufo da orla encolhe para f e é repetido
    // 1/f² vezes. Nada de chance — o preenchimento fica constante.
    const interiorCel = interiorEm(interior, wx + 0.5, wz + 0.5);
    const fCel = fatorOrla(interiorCel);
    const quantos = Math.round((tufosDaCelula(wx, wz, por) * SOBREAMOSTRA) / (fCel * fCel));
    // Moita: a célula densa é a mais alta; o `sorte` por tufo ainda varia.
    const moita = densidadeDaCelula(wx, wz);
    for (let i = 0; i < quantos; i++) {
      // Os sorteios acontecem SEMPRE, mesmo para o candidato rejeitado: a
      // sequência não depende do campo nem do bloqueio.
      const jx = candidato(r);
      const jz = candidato(r);
      const giro = r() * Math.PI * 2;
      const sorte = r();
      const escala = 0.8 + 0.45 * (0.65 * moita + 0.35 * sorte);
      const x = x0 + cx + jx;
      const z = z0 + cy + jz;
      const densidade = densidadeEm(campo, x, z);
      if (
        densidade >= DENSIDADE_MIN &&
        (!agua || distanciaAguaEm(agua, x, z) >= MARGEM_AGUA) &&
        !bloqueado(extras.bloqueio, largura, altura, Math.floor(cx + jx), Math.floor(cy + jz))
      ) {
        // A orla encolhe o tufo: a fronteira termina em fios pequenos e muitos.
        out.push({ x, z, giro, escala, orla: fatorOrla(interiorEm(interior, x, z)) });
      }
    }
  }
  return noTeto(out, teto);
}

/**
 * Quantos cartões do carpete a célula recebe. Mesma aglomeração de baixa
 * frequência dos tufos (moita cheia, clareira rala), mas em faixa própria:
 * `cartoes` é a MÉDIA e a quadra a espalha em `CARTOES_MIN..CARTOES_MAX`.
 */
export function cartoesDaCelula(cx: number, cy: number, porCelula: number): number {
  const desejado = CARTOES_MIN - 0.5 + (CARTOES_MAX - CARTOES_MIN) * densidadeDaCelula(cx, cy);
  return Math.max(0, Math.round((porCelula * desejado) / CARTOES_MEDIA));
}

/**
 * Semeia os CARTÕES do carpete — a camada que fecha o piso. Cada cartão é um
 * tufo de 12 lâminas desenhadas numa textura (ver `grama_textura.ts`): custa 4
 * triângulos e cobre o que 4 lâminas finas não cobrem. Mesmo contrato dos
 * tufos: determinístico, com a MESMA borda desfiada e com espaçamento (não
 * corte) quando o total passa do orçamento.
 */
export function semearCartoes(
  mascara: Uint8Array,
  largura: number,
  altura: number,
  cfg: GramaCfg = {},
  extras: SemeioExtras = {}
): Cartao[] {
  const por = Math.max(0, Math.round(numero(cfg.cartoes, PADRAO_GRAMA.cartoes)));
  const [x0, z0] = cfg.origem ?? PADRAO_GRAMA.origem;
  const teto = Math.max(0, Math.round(numero(cfg.limite_cartoes, PADRAO_GRAMA.limite_cartoes)));
  const celulas = celulasDeGrama(mascara, largura, altura);
  if (!por || !celulas.length || !teto) return [];
  const campo = extras.densidade ?? campoDensidade(mascara, largura, altura, [x0, z0]);
  const interior = extras.interior ?? campoInterior(mascara, largura, altura, [x0, z0]);
  const agua = extras.agua;
  const out: Cartao[] = [];
  for (const k of celulas) {
    const cx = k % largura;
    const cy = Math.floor(k / largura);
    const wx = x0 + cx;
    const wz = z0 + cy;
    // Sal próprio: o carpete não repete o sorteio das cerdas (senão as duas
    // camadas ficariam alinhadas, e o olho vê a grade).
    const r = sorteio(sementeDaCelula(wx, wz, SAL_CARTOES));
    const interiorCel = interiorEm(interior, wx + 0.5, wz + 0.5);
    const fCel = fatorOrla(interiorCel);
    const quantos = Math.round((cartoesDaCelula(wx, wz, por) * SOBREAMOSTRA) / (fCel * fCel));
    const moita = densidadeDaCelula(wx, wz);
    for (let i = 0; i < quantos; i++) {
      const jx = candidato(r);
      const jz = candidato(r);
      const giro = r() * Math.PI * 2;
      const sorte = r();
      const sorteAltura = r();
      const escala = 0.78 + 0.5 * (0.55 * moita + 0.45 * sorte);
      // Altura independente da largura: carpete de alturas, não de azulejos.
      const alturaCartao = 0.7 + 0.55 * sorteAltura;
      const x = x0 + cx + jx;
      const z = z0 + cy + jz;
      const densidade = densidadeEm(campo, x, z);
      if (
        densidade >= DENSIDADE_MIN &&
        (!agua || distanciaAguaEm(agua, x, z) >= MARGEM_AGUA) &&
        !bloqueado(extras.bloqueio, largura, altura, Math.floor(cx + jx), Math.floor(cy + jz))
      ) {
        // O cartão é o painel que mais aparece na fronteira: encolhe com a
        // profundidade do grupo e ganha companhia (o reforço acima criou mais
        // candidatos; a aceitação elevada a ORLA_ACEITA deixa passar mais).
        out.push({ x, z, giro, escala, altura: alturaCartao, orla: fatorOrla(interiorEm(interior, x, z)) });
      }
    }
  }
  return noTeto(out, teto);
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
  let n = 0;
  for (const k of celulas) {
    const cx = k % largura;
    const cy = Math.floor(k / largura);
    // Sorteio da célula de MUNDO: a mesma flor em qualquer janela/chunk.
    const r = sorteio(sementeDaCelula(x0 + cx, z0 + cy, SAL_FLORES));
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
