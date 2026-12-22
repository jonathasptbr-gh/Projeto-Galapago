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

import { SEMENTE_MUNDO, elevacao, pesosBioma, rotuloBioma, ruidoBordaH, umidade } from './campo';
import type { AguaHabitat, Bioma } from './campo';
import { inclinacaoJogoEm } from './altura_jogo';
import { SERRA_DA_MONTANHA, bordaDaMontanha, pesoDaMontanha } from './montanha';
import { alturaProcedural, hidroDoRelevo } from './relevo';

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
  hb?: number,
  ub?: number,
  semente: number = SEMENTE_MUNDO,
): Float32Array {
  const alt = h ?? elevacao(x, z, semente);
  const umi = u ?? umidade(x, z, alt, semente);
  const peso = pesoDaMontanha(x + 0.5, z + 0.5, semente);
  let borda = hb;
  if (peso > 0) {
    // M0: na montanha a serra segue a altura e a inclinação do chão.
    const ruido = ruidoBordaH(x, z, semente);
    const altura = alturaProcedural(x + 0.5, z + 0.5, semente);
    // Do alto da faixa para cima já é tudo serra: a inclinação (3 amostras) não muda nada.
    const graus = altura >= SERRA_DA_MONTANHA[1] ? 0 : inclinacaoJogoEm(x + 0.5, z + 0.5, semente);
    borda = bordaDaMontanha(alt + ruido, ruido, peso, altura, graus);
  }
  return pesosBioma(x, z, alt, umi, borda, ub, semente, aguaDaCelula(x, z, semente));
}

/**
 * Bioma dominante da célula `(x, z)`, sem olhar a água fixa (a célula seca).
 * @soTeste o bioma de uma célula sem gerar o chunk, para conferir a distribuição.
 */
export function biomaDaCelula(x: number, z: number, semente: number = SEMENTE_MUNDO): Bioma {
  return rotuloBioma(pesosHabitat(x, z, undefined, undefined, undefined, undefined, semente));
}
