/**
 * ESTUDO ESTILO2 (pedido do operador, 2026-12-16; `docs/ESTUDO-ESTILO2.md`) —
 * lógica pura, sem DOM nem `three`. Continuação do estudo PX: estilos que
 * mantêm a nitidez e simplificam formas e conta. Protótipo atrás do
 * parâmetro de endereço `?estilo2=`; sem ele nada muda no jogo.
 *
 * - `xbr`: o Pixel 1/3 com a ampliação xBR (nível 2) no lugar da crua;
 * - `aquarela`: a cena em 1/2 com borda escurecida, granulação, leve
 *   vazamento e o papel em resolução cheia;
 * - `chao`: a grama baixa de cartões vira pincelada no chão, longe do lobo;
 * - `aquarelachao`: os dois juntos;
 * - `normal`: o quadro de sempre (para comparar na mesma página).
 */

import { clamp01, smoothstep } from './rng';

export type NomeEstilo2 = 'normal' | 'xbr' | 'aquarela' | 'chao' | 'aquarelachao';

export const ESTILOS2: readonly NomeEstilo2[] = ['normal', 'xbr', 'aquarela', 'chao', 'aquarelachao'];

/**
 * O estilo pedido no endereço. `null` sem o parâmetro (o jogo de sempre, sem
 * nenhum trecho do estudo compilado); valor desconhecido vale `normal` (o
 * estudo ligado, para trocar na página).
 */
export function estilo2DaUrl(busca: string): NomeEstilo2 | null {
  const v = new URLSearchParams(busca).get('estilo2');
  if (v === null) return null;
  return (ESTILOS2 as readonly string[]).includes(v) ? (v as NomeEstilo2) : 'normal';
}

/** O que cada estilo liga. */
export function partesEstilo2(n: NomeEstilo2): { pixel: boolean; aquarela: boolean; chao: boolean } {
  return {
    pixel: n === 'xbr',
    aquarela: n === 'aquarela' || n === 'aquarelachao',
    chao: n === 'chao' || n === 'aquarelachao',
  };
}

/** Escala do alvo da aquarela (% do buffer do perfil): meia resolução. */
export const ESCALA_AQUARELA = 50;

/**
 * Chão pintado: até onde os cartões da grama baixa ficam em volta do lobo
 * (u de mundo) e a faixa em que crescem de volta do chão (sem estalo).
 */
export const PINTADO = {
  raio: 4,
  borda: 1.5,
} as const;

/** Raio e borda pedidos no endereço (`&raio=`), com limites; o resto é o padrão. */
export function raioDaUrl(busca: string): { raio: number; borda: number } {
  const v = Number(new URLSearchParams(busca).get('raio'));
  const raio = Number.isFinite(v) && v > 0 ? Math.min(30, Math.max(0.5, v)) : PINTADO.raio;
  return { raio, borda: Math.min(PINTADO.borda, raio) };
}

/** Faixa (u) em que um tufo encolhe até o chão, depois do raio dele. */
export const ENCOLHE = 0.6;

/**
 * Quanto um cartão de grama fica de pé (0 = some, vira pincelada; 1 = inteiro).
 * O MESMO cálculo do shader (`estilo2_glsl.ts`): fica o capim alto (`alta`, de
 * `sim/trilha_baixa.gramaAlta`) e o que está perto do lobo. Cada tufo tem o
 * seu raio, `raio ± borda` pela `sorte` (0..1, sorteada pela posição), e
 * encolhe para o chão em `ENCOLHE`: a borda rareia, não é um círculo.
 */
export function cartaoFica(alta: number, distLobo: number, raio: number, borda: number, sorte: number): number {
  const r = raio + (clamp01(sorte) - 0.5) * 2 * borda;
  const perto = 1 - smoothstep(r - ENCOLHE, r, distLobo);
  return Math.max(clamp01(alta), perto);
}

// --- papel da aquarela ------------------------------------------------------

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Ruído de valor periódico (`celulas` por lado da textura de `lado`). */
function ruido(x: number, y: number, lado: number, celulas: number, s: number): number {
  const fx = (x / lado) * celulas;
  const fy = (y / lado) * celulas;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const m = (v: number): number => ((v % celulas) + celulas) % celulas;
  const a = hash2(m(x0), m(y0), s);
  const b = hash2(m(x0 + 1), m(y0), s);
  const c = hash2(m(x0), m(y0 + 1), s);
  const d = hash2(m(x0 + 1), m(y0 + 1), s);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/**
 * Papel de aquarela gerado por código (sem asset), `lado`×`lado` RGBA,
 * emendando no giro da textura:
 *
 * - R: o relevo do papel (prensado a frio: caroço médio + fibra fina), onde o
 *   pigmento assenta (granulação);
 * - G, B: dois ruídos lentos e independentes (o vazamento da cor e a
 *   variação da aguada);
 * - A: o relevo iluminado de lado (diferença na diagonal), que entra na tela
 *   em resolução cheia e dá ao olho a nitidez que a cena em 1/2 não tem.
 */
export function papelAquarela(lado = 256, semente = 20261216): Uint8Array {
  const n = lado;
  const relevo = new Float32Array(n * n);
  let min = Infinity;
  let max = -Infinity;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v =
        ruido(x, y, n, 24, semente) * 0.45 +
        ruido(x, y, n, 57, semente + 1) * 0.3 +
        ruido(x, y, n, 128, semente + 2) * 0.15 +
        hash2(x, y, semente + 3) * 0.1;
      relevo[y * n + x] = v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const faixa = Math.max(1e-6, max - min);
  for (let i = 0; i < relevo.length; i++) relevo[i] = (relevo[i] - min) / faixa;
  const dados = new Uint8Array(n * n * 4);
  const b = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const viz = relevo[((y + 1) % n) * n + ((x + 1) % n)];
      const luz = clamp01(0.5 + (relevo[i] - viz) * 2.2);
      dados[i * 4] = b(relevo[i]);
      dados[i * 4 + 1] = b(ruido(x, y, n, 4, semente + 4));
      dados[i * 4 + 2] = b(ruido(x, y, n, 4, semente + 5));
      dados[i * 4 + 3] = b(luz);
    }
  }
  return dados;
}
