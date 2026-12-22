/**
 * M0: a subida da montanha — de onde se começa a andar para chegar ao cume. É
 * o lugar MONTANHA do TELEPORTE e o caminho que o teste anda.
 */
import { RAIO_MACICO, primeiraMontanha } from './montanha';
import { inclinacaoJogoEm } from './altura_jogo';
import { aguaFixaEm } from './relevo';

/** Quantos rumos em volta do cume são comparados. */
const RUMOS = 32;
/** Passo (u) da medida ao longo de cada rumo. */
const PASSO_SUBIDA = 2;

export interface Subida {
  /** O pé: na borda do maciço, no seco. */
  x: number;
  z: number;
  /** O cume principal. */
  cume: { x: number; z: number };
  /** A maior inclinação (graus) na reta do pé ao cume. */
  graus: number;
  /** Metros da reta dentro d'água. */
  molhado: number;
}

/** A reta mais fácil da borda da montanha ao cume: a menos íngreme e com menos água. */
export function subidaDaMontanha(semente: number): Subida {
  const { x, z } = primeiraMontanha(semente);
  let melhor: Subida | null = null, custo = Infinity;
  for (let i = 0; i < RUMOS; i++) {
    const a = (i / RUMOS) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    // O pé anda para dentro até o primeiro ponto seco.
    let r = RAIO_MACICO - 10;
    while (r > RAIO_MACICO / 2 && aguaFixaEm(x + r * c, z + r * s, semente)) r -= PASSO_SUBIDA;
    let graus = 0, molhado = 0;
    for (let d = r; d > 0; d -= PASSO_SUBIDA) {
      const px = x + d * c, pz = z + d * s;
      if (aguaFixaEm(px, pz, semente)) molhado += PASSO_SUBIDA;
      graus = Math.max(graus, inclinacaoJogoEm(px, pz, semente));
      if (graus + molhado >= custo) break;
    }
    if (graus + molhado < custo) {
      custo = graus + molhado;
      melhor = { x: x + r * c, z: z + r * s, cume: { x, z }, graus, molhado };
    }
  }
  return melhor!;
}
