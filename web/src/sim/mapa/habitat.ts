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

import { SEMENTE_MUNDO, elevacao, pesosBioma, rotuloBioma, ruidoBordaH, ruidoBordaU, umidade } from './campo';
import type { AguaHabitat, Bioma } from './campo';
import { coberturaDaMontanha, secaDaMontanha, serraDaCobertura } from './cobertura_montanha';
import { bordaDaMontanha, chaveDoMundo, pesoDaMontanha } from './montanha';
import { alturaProcedural, hidroDoRelevo } from './relevo';

/** Água do habitat no centro da célula `(x, z)`. */
export function aguaDaCelula(x: number, z: number, semente: number = SEMENTE_MUNDO): AguaHabitat {
  return hidroDoRelevo(x + 0.5, z + 0.5, semente);
}

/** O chão no centro das células da montanha: a inclinação de cada uma lê as quatro vizinhas, e guardado o ponto se calcula uma vez. */
const centros = new Map<number, number>();
let mundoDosCentros = Number.NaN;
const CENTROS_MAX = 60_000;

function chaoNoCentro(x: number, z: number, semente: number): number {
  const mundo = chaveDoMundo(semente);
  if (mundo !== mundoDosCentros || centros.size > CENTROS_MAX) {
    centros.clear();
    mundoDosCentros = mundo;
  }
  const chave = (x - 0.5) * 1048576 + (z - 0.5);
  let h = centros.get(chave);
  if (h === undefined) centros.set(chave, h = alturaProcedural(x, z, semente));
  return h;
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
  let umi = u ?? umidade(x, z, alt, semente), bordaU = ub;
  const peso = pesoDaMontanha(x + 0.5, z + 0.5, semente);
  let borda = hb;
  if (peso > 0) {
    // MA3: na montanha a serra é o que a cobertura do chão não deixa verde, e a mata do pé abre com a altura.
    const chao = (a: number, b: number): number => chaoNoCentro(a, b, semente);
    borda = bordaDaMontanha(hb ?? alt + ruidoBordaH(x, z, semente), peso, serraDaCobertura(coberturaDaMontanha(x + 0.5, z + 0.5, semente, chao)));
    const seca = secaDaMontanha(chao(x + 0.5, z + 0.5), peso);
    bordaU = (ub ?? umi + ruidoBordaU(x, z, semente)) - seca;
    umi -= seca;
  }
  return pesosBioma(x, z, alt, umi, borda, bordaU, semente, aguaDaCelula(x, z, semente));
}

/**
 * Bioma dominante da célula `(x, z)`, sem olhar a água fixa (a célula seca).
 * @soTeste o bioma de uma célula sem gerar o chunk, para conferir a distribuição.
 */
export function biomaDaCelula(x: number, z: number, semente: number = SEMENTE_MUNDO): Bioma {
  return rotuloBioma(pesosHabitat(x, z, undefined, undefined, undefined, undefined, semente));
}
