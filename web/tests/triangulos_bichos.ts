/**
 * Contagens de triângulos dos desenhos dos bichos (cenário vivo e microfauna),
 * só para os testes conferirem a malha montada. A instância processa todos os
 * desenhos da malha; só os dela ganham pixel.
 */
import { desenharEsquilo, desenharRato, novaMalhaBicho, type MalhaBicho } from '../src/bichos_forma';

/** Triângulos de um desenho de `bichos_forma` (a malha inteira dele). */
export function triangulosDe(desenhar: (m: MalhaBicho, p: number, q: number) => void): number {
  const m = novaMalhaBicho();
  desenhar(m, 0, 0);
  return m.pos.length / 9;
}

/** R18e: o icosaedro, o esquilo e o buraco do cenário vivo. */
export const TRIANGULOS_CENA = { ico: 20, esquilo: triangulosDe(desenharEsquilo), buraco: 8 } as const;
/** Microfauna: o icosaedro, o pássaro, o sapo e o rato. */
export const TRIANGULOS_DESENHO = { ico: 20, passaro: 39, sapo: 98, rato: triangulosDe(desenharRato) } as const;
/** B51c: a malha da água: o quad (2) e o peixe (corpo 48, cauda 6, dorsal 2, peitorais 4). */
export const TRIANGULOS_AGUA = { quad: 2, peixe: 60 } as const;
