/**
 * MA3: que margem a água da montanha tem em cada ponto, e quanto de cada
 * tamanho de pedra. Três casos, com passagem contínua de um ao outro:
 *
 * - **pedra**, o normal: uma zona larga dos dois lados, com pedra de todo
 *   tamanho, maior perto da corrente forte e da queda. Vence o gramado;
 * - **suave**, no lago parado e no rio plano com gramado, e de trecho em trecho
 *   na margem de pedra: cascalho e seixo por onde se chega à água;
 * - **comum**, só no platô com lago, baixo e bem plano: terra, lama e areia.
 *
 * Puro em `(x, z, semente)`; quem desenha e quem põe pedra lê daqui.
 */
import { sal } from './campo';
import { chaveDoMundo } from './montanha';
import { beiraDoAltoDoRelevo } from './relevo';
import type { BeiraDoAlto } from './hidrografia';
import { clamp01, ruidoValor, smoothstep } from './ruido';

export interface MargemMontanha {
  /** 0..1: quanto o ponto está na zona da margem (1 na água e na linha dela); com 0 o resto não vale. */
  zona: number;
  /** Distância (u) à linha d'água: negativa dentro. */
  dist: number;
  /** 0..1: a força da corrente ali. */
  forca: number;
  /** Os três casos (0..1, somam 1). */
  pedra: number;
  suave: number;
  comum: number;
}

/** Largura (u) da zona de um lado da água: a menor, o que o ruído e a corrente somam. */
const LARGURA = 1.8;
const LARGURA_RUIDO = 2.6;
const LARGURA_FORCA = 1.8;
/** Até onde (u) da água a zona pode ir. */
export const ALCANCE_MARGEM = LARGURA + LARGURA_RUIDO + LARGURA_FORCA;
/** Força da corrente em que a margem deixa de ser calma. */
const CALMA: readonly [number, number] = [0.12, 0.45];
/** Inclinação (graus) da encosta em que a margem deixa de ser suave, e a do platô. */
const SUAVE_GRAUS: readonly [number, number] = [14, 27];
const PLATO_GRAUS: readonly [number, number] = [7, 15];
/** Altura (u) do chão em que o platô com lago deixa de ter margem comum. */
const COMUM_ALTO: readonly [number, number] = [26, 50];

const S_MARGEM = 58101;

/** A beira lida de 1 em 1 u; entre os nós, interpolada. */
const memo = new Map<number, BeiraDoAlto>();
let mundoDoMemo = Number.NaN;

function beiraNoNo(i: number, k: number, semente: number): BeiraDoAlto {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDoMemo || memo.size > 40_000) {
    memo.clear();
    mundoDoMemo = mundo;
  }
  const chave = i * 1048576 + k;
  let b = memo.get(chave);
  if (!b) memo.set(chave, b = beiraDoAltoDoRelevo(i, k, ALCANCE_MARGEM + 2, semente));
  return b;
}

/** O nó mais perto diz se a zona pode chegar ao ponto: o ruído da borda e a distância ao nó somam menos de 1,5 u. */
export function margemPodeChegar(x: number, z: number, semente: number): boolean {
  return beiraNoNo(Math.round(x), Math.round(z), semente).dist < ALCANCE_MARGEM + 1.5;
}

/** A margem no ponto; `graus` é a inclinação do chão, `verde` (0..1) a grama que haveria ali e `altura` a do chão. Escreve em `saida`. */
export function margemDaMontanha(x: number, z: number, semente: number, altura: number, graus: number, verde: number, saida: MargemMontanha): MargemMontanha {
  const i = Math.floor(x), k = Math.floor(z), fx = x - i, fz = z - k;
  const a = beiraNoNo(i, k, semente), b = beiraNoNo(i + 1, k, semente), c = beiraNoNo(i, k + 1, semente), d = beiraNoNo(i + 1, k + 1, semente);
  const mistura = (q: 'dist' | 'forca' | 'parada'): number => (a[q] * (1 - fx) + b[q] * fx) * (1 - fz) + (c[q] * (1 - fx) + d[q] * fx) * fz;
  const dist = mistura('dist'), forca = mistura('forca'), parada = mistura('parada'), s = sal(S_MARGEM, semente);
  const largura = LARGURA + LARGURA_RUIDO * ruidoValor(x / 6, z / 6, s) + LARGURA_FORCA * forca;
  saida.dist = dist;
  saida.forca = forca;
  // A borda da zona é rasgada: o gramado entra entre as pedras.
  saida.zona = 1 - smoothstep(0.5 * largura, largura, dist + 1.4 * (ruidoValor(x / 1.7, z / 1.7, s + 1) - 0.5));
  const calma = Math.max(parada, 1 - smoothstep(CALMA[0], CALMA[1], forca)), manso = 1 - smoothstep(SUAVE_GRAUS[0], SUAVE_GRAUS[1], graus);
  const entrada = smoothstep(0.62, 0.76, ruidoValor(x / 9, z / 9, s + 2));
  const comum = parada * (1 - smoothstep(PLATO_GRAUS[0], PLATO_GRAUS[1], graus)) * (1 - smoothstep(COMUM_ALTO[0], COMUM_ALTO[1], altura)) * smoothstep(0.4, 0.75, verde);
  const suave = manso * clamp01(Math.max(calma * Math.max(0.65 * parada, smoothstep(0.25, 0.7, verde)), entrada));
  saida.comum = comum;
  saida.suave = suave * (1 - comum);
  saida.pedra = 1 - saida.comum - saida.suave;
  return saida;
}

/** Quanto do gramado cada caso tira, na zona cheia. */
const TIRA = { pedra: 0.96, suave: 0.9, comum: 0 } as const;

/** 0..1: quanto da grama a margem tira do ponto. */
export function semGramaNaMargem(m: MargemMontanha): number {
  // Na suave o seixo é só junto da água; o gramado desce até ele.
  return m.zona * (TIRA.pedra * m.pedra + TIRA.suave * m.suave * smoothstep(0.35, 0.9, m.zona) + TIRA.comum * m.comum);
}

/** Chance (0..1) por célula de 1 u de cada tamanho de pedra na margem, da maior à miúda. */
export function pedrasNaMargem(m: MargemMontanha): { grande: number; media: number; miuda: number } {
  const z = m.zona * smoothstep(-1.2, 0.1, m.dist);
  return {
    grande: z * m.pedra * (0.16 + 0.3 * m.forca),
    media: z * (0.42 * m.pedra + 0.05 * m.suave),
    miuda: z * (0.5 * m.pedra + 0.22 * m.suave),
  };
}
