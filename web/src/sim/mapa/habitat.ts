/**
 * Campo de habitat (G2 do habitat, 2026-12-04): os cinco pesos de bioma de uma
 * CÉLULA de mundo, com a água medida.
 *
 * `campo.pesosBioma` é a regra pura; ela não importa a hidrografia (que já
 * importa `campo`). Esta é a única porta do jogo: mede a água no CENTRO da
 * célula `(x + 0,5, z + 0,5)` — o mesmo ponto de `aguaFixaEm` — e passa a
 * regra. Chunk, vegetação fora da janela, início e prévias chamam esta função,
 * então a mesma célula tem o mesmo bioma em qualquer caminho.
 */

import { SEMENTE_MUNDO, declive, elevacao, pesosBioma, rotuloBioma, umidade } from './campo';
import type { AguaHabitat, Bioma } from './campo';
import { hidroDoRelevo } from './relevo';

/** Água do habitat no centro da célula `(x, z)`. */
export function aguaDaCelula(x: number, z: number, semente: number = SEMENTE_MUNDO): AguaHabitat {
  return hidroDoRelevo(x + 0.5, z + 0.5, semente);
}

/**
 * Pesos de bioma da célula `(x, z)` (inteiros), com a água medida. Os termos
 * opcionais são os de `pesosBioma` e podem vir prontos do chunk.
 */
export function pesosHabitat(
  x: number,
  z: number,
  h?: number,
  u?: number,
  grad?: number,
  hb?: number,
  ub?: number,
  semente: number = SEMENTE_MUNDO,
): Float32Array {
  const alt = h ?? elevacao(x, z, semente);
  const umi = u ?? umidade(x, z, alt, semente);
  return pesosBioma(x, z, alt, umi, grad, hb, ub, semente, aguaDaCelula(x, z, semente));
}

/** Bioma dominante da célula `(x, z)`, sem olhar a água fixa (a célula seca). */
export function biomaDaCelula(x: number, z: number, semente: number = SEMENTE_MUNDO): Bioma {
  const h = elevacao(x, z, semente);
  return rotuloBioma(pesosHabitat(x, z, h, undefined, declive(x, z, semente), undefined, undefined, semente), h);
}
