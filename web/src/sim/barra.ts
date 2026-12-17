/**
 * R9 — BARRA MINIMALISTA (operador, 2026-12-17; conceito em
 * `docs/conceito/nucleo.md#necessidades-e-barra-unificada`). Geometria pura
 * da barra, sem DOM: quem desenha é `sobrevivencia.ts`.
 *
 * - A **sombra** mostra sempre o tamanho máximo (a largura inteira).
 * - A **vida** é a faixa vermelha, da largura da vida.
 * - O **rastro** é o pedaço que a vida acabou de perder: fica um instante
 *   em tom claro (`rastro_segura_s`) e some (`rastro_cai_s`).
 * - A **linha fome | sede | sono** corre por dentro da vida: cada trecho tem
 *   um terço da vida e enche pela sua fração da caixa.
 * - **Alerta:** o trecho abaixo de `alerta_baixo` (ou zerado) mostra o ícone,
 *   piscando sobre ele.
 * - **Estados** (frio, calor, queimadura, envenenado): um ícone por estado,
 *   na ponta esquerda da vida.
 * Larguras e posições em fração da largura total (0..1).
 */

import { NECESSIDADES, type Icone, type Necessidade } from './necessidades';

export type Alerta = 'nenhum' | 'baixo' | 'zerado';

export interface TrechoBarra {
  nome: Necessidade;
  /** Onde o trecho começa (fração da largura total). */
  inicio: number;
  /** Largura do trecho (um terço da vida). */
  largura: number;
  /** Quanto do trecho está cheio (0..1 do próprio trecho). */
  cheio: number;
  alerta: Alerta;
}

export interface GeometriaBarra {
  /** Sombra do máximo: sempre a largura inteira. */
  sombra: number;
  vida: number;
  /** O fim do rastro claro (≥ vida). */
  rastro: number;
  trechos: TrechoBarra[];
  /** Os estados acesos, da ponta esquerda para dentro. */
  estados: Icone[];
}

const clamp01 = (v: number): number => (v > 1 ? 1 : v > 0 ? v : 0);

export function geometriaBarra(
  e: { fome: number; sede: number; sono: number; vida: number; icones: readonly Icone[] },
  rastro: number,
  alertaBaixo: number,
): GeometriaBarra {
  const vida = clamp01(e.vida);
  const terco = vida / 3;
  const trechos = NECESSIDADES.map((nome, i): TrechoBarra => {
    const v = Math.max(0, e[nome]);
    const cheio = vida > 0 ? clamp01(v / vida) : 0;
    const alerta: Alerta = v <= 0 ? 'zerado' : cheio < alertaBaixo ? 'baixo' : 'nenhum';
    return { nome, inicio: i * terco, largura: terco, cheio, alerta };
  });
  return { sombra: 1, vida, rastro: Math.max(vida, clamp01(rastro)), trechos, estados: [...e.icones] };
}

/** O rastro claro da vida: o valor onde ele termina e quanto ainda segura. */
export interface Rastro {
  valor: number;
  seguraS: number;
  /** A vida do passo anterior (um golpe novo renova o tempo de segurar). */
  vidaAntes: number;
}

/** Queda mínima da vida num passo para contar como golpe (renova o rastro). */
export const GOLPE = 0.01;

export function rastroInicial(vida = 1): Rastro {
  return { valor: clamp01(vida), seguraS: 0, vidaAntes: clamp01(vida) };
}

/**
 * Um passo do rastro (`dt` s reais). A vida que sobe leva o rastro junto; o
 * golpe deixa o pedaço perdido claro por `seguraS` e depois ele encolhe até
 * a vida em ~`caiS`.
 */
export function passoRastro(r: Rastro, vida: number, dt: number, seguraS: number, caiS: number): Rastro {
  const v = clamp01(vida);
  if (v >= r.valor) return { valor: v, seguraS: 0, vidaAntes: v };
  // Só um golpe (≥ `GOLPE` num passo) renova o tempo; o dreno contínuo não.
  let segura = v < r.vidaAntes - GOLPE ? seguraS : r.seguraS;
  let valor = r.valor;
  if (segura > 0) segura = Math.max(0, segura - dt);
  else {
    // Some em ~`caiS`: exponencial com um piso, para não arrastar a cauda.
    valor -= Math.max((valor - v) * (3 / Math.max(1e-3, caiS)), 0.05) * dt;
    if (valor <= v + 1e-3) valor = v;
  }
  return { valor, seguraS: segura, vidaAntes: v };
}

/**
 * R12 — BARRA FÍSICA (operador, 2026-12-17, sobre a 0.1.101). A faixa
 * vermelha é o corpo: a linha fome | sede | sono corre **dentro** dela, com
 * margem nos quatro lados; corpo, linha e trechos têm cantos arredondados
 * (concêntricos: o raio de dentro é o de fora menos a margem). O desenho
 * (gradiente, brilho, sombra interna e externa) é do CSS; aqui só as medidas.
 */
export interface DefsBarraFisica {
  /** Altura do corpo (a faixa vermelha), px CSS. */
  altura_px: number;
  /** Margem da linha até a borda de cima e de baixo do corpo. */
  margem_topo_px: number;
  /** Margem da linha até a ponta esquerda e direita do corpo… */
  margem_lado_px: number;
  /** …mas nunca mais que esta fração da largura da vida (vida curta). */
  margem_lado_max_vida: number;
  /** Raio dos cantos do corpo (metade da altura = cápsula). */
  raio_corpo_px: number;
  /** Vão entre os trechos da linha. */
  vao_trechos_px: number;
  /** Lado do símbolo (alerta e estados). */
  simbolo_px: number;
}

export interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Raio dos cantos. */
  r: number;
}

export interface FormaFisica {
  /** A sombra do máximo: a largura inteira. */
  sombra: Retangulo;
  /** O corpo: a faixa vermelha, da largura da vida. */
  corpo: Retangulo;
  /** A linha das necessidades, por dentro do corpo. */
  linha: Retangulo;
  /** Os três trechos (a pista de cada um; o cheio enche por dentro). */
  trechos: Retangulo[];
}

/** As medidas em px da barra física para a largura total `larguraPx` e a `vida` (0..1). */
export function formaFisica(d: DefsBarraFisica, larguraPx: number, vida: number): FormaFisica {
  const h = d.altura_px;
  const W = Math.max(0, larguraPx);
  const w = W * clamp01(vida);
  const raioMax = (lado: number, alto: number): number => Math.max(0, Math.min(lado / 2, alto / 2));
  const rCorpo = Math.min(d.raio_corpo_px, raioMax(w, h));
  const mLado = Math.min(d.margem_lado_px, w * d.margem_lado_max_vida);
  const mTopo = Math.min(d.margem_topo_px, h / 2);
  const lw = Math.max(0, w - 2 * mLado);
  const lh = Math.max(0, h - 2 * mTopo);
  // Concêntrico: o raio de dentro acompanha o de fora menos a margem.
  const rLinha = Math.min(Math.max(0, rCorpo - mTopo), raioMax(lw, lh));
  const vao = Math.min(d.vao_trechos_px, lw / 6);
  const tw = Math.max(0, (lw - 2 * vao) / 3);
  const trechos = [0, 1, 2].map((i) => ({
    x: mLado + i * (tw + vao),
    y: mTopo,
    w: tw,
    h: lh,
    r: Math.min(rLinha, raioMax(tw, lh)),
  }));
  return {
    sombra: { x: 0, y: 0, w: W, h, r: Math.min(d.raio_corpo_px, raioMax(W, h)) },
    corpo: { x: 0, y: 0, w, h, r: rCorpo },
    linha: { x: mLado, y: mTopo, w: lw, h: lh, r: rLinha },
    trechos,
  };
}

/** Um traço de símbolo: caminho SVG preenchido ou só contornado (traço). */
export interface TracoSimbolo {
  d: string;
  modo: 'cheio' | 'traco';
}

/** Os símbolos vivem numa caixa 12 × 12 (viewBox `0 0 12 12`). */
export const CAIXA_SIMBOLO = 12;

/**
 * R12: símbolos minimalistas, só formas básicas, desenhados na cor sólida do
 * trecho (necessidades) ou do estado.
 * - fome: círculo; sede: gota; sono: meia-lua;
 * - frio: floco de 3 traços; calor: círculo com 8 raios;
 * - queimadura: triângulo; veneno: X.
 */
export const SIMBOLOS: Readonly<Record<Necessidade | Icone, readonly TracoSimbolo[]>> = {
  fome: [{ d: 'M6 1.5A4.5 4.5 0 1 1 6 10.5A4.5 4.5 0 1 1 6 1.5Z', modo: 'cheio' }],
  sede: [{ d: 'M6 1.2C6 1.2 2.4 5.6 2.4 7.6A3.6 3.6 0 0 0 9.6 7.6C9.6 5.6 6 1.2 6 1.2Z', modo: 'cheio' }],
  sono: [{ d: 'M5.5 1.53A4.5 4.5 0 1 0 10.28 7.38A3.8 3.8 0 0 1 5.5 1.53Z', modo: 'cheio' }],
  frio: [{ d: 'M6 1.5V10.5M2.1 3.75L9.9 8.25M2.1 8.25L9.9 3.75', modo: 'traco' }],
  calor: [
    { d: 'M6 3.8A2.2 2.2 0 1 1 6 8.2A2.2 2.2 0 1 1 6 3.8Z', modo: 'cheio' },
    { d: 'M6 0.8V2.2M6 9.8V11.2M0.8 6H2.2M9.8 6H11.2M2.3 2.3L3.3 3.3M8.7 8.7L9.7 9.7M2.3 9.7L3.3 8.7M8.7 3.3L9.7 2.3', modo: 'traco' },
  ],
  queimadura: [{ d: 'M6 1.5L10.8 10.2H1.2Z', modo: 'cheio' }],
  veneno: [{ d: 'M2.6 2.6L9.4 9.4M9.4 2.6L2.6 9.4', modo: 'traco' }],
};

/** Espessura do traço dos símbolos `traco` (na caixa 12 × 12). */
export const TRACO_SIMBOLO = 1.8;

/** Cor sólida de cada símbolo: a do trecho (R9) ou a do estado. */
export const COR_SIMBOLO: Readonly<Record<Necessidade | Icone, string>> = {
  fome: '#ffc61a',
  sede: '#1e9bff',
  sono: '#c38cff',
  frio: '#9ad8ff',
  calor: '#ffb02e',
  queimadura: '#ff5a1f',
  veneno: '#86e04a',
};

/** O SVG do símbolo (texto, para o DOM ou um canvas). */
export function svgDoSimbolo(nome: Necessidade | Icone, px: number): string {
  const partes = SIMBOLOS[nome]
    .map((t) =>
      t.modo === 'cheio'
        ? `<path d="${t.d}" fill="currentColor"/>`
        : `<path d="${t.d}" fill="none" stroke="currentColor" stroke-width="${TRACO_SIMBOLO}" stroke-linecap="round"/>`,
    )
    .join('');
  return `<svg class="simbolo" viewBox="0 0 ${CAIXA_SIMBOLO} ${CAIXA_SIMBOLO}" width="${px}" height="${px}" style="color:${COR_SIMBOLO[nome]}" aria-hidden="true">${partes}</svg>`;
}
