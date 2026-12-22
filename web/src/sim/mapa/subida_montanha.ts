/**
 * M0: a subida da montanha — de onde se começa a andar para chegar ao cume. É
 * o lugar MONTANHA do TELEPORTE e o caminho que o teste anda.
 */
import { RAIO_MACICO, primeiraMontanha } from './montanha';
import { REGRA_RELEVO } from '../mundo';
import { inclinacaoJogoEm } from './altura_jogo';
import { aguaFixaEm } from './relevo';

/** Quantos rumos em volta do cume são comparados. */
const RUMOS = 32;
/** Passo (u) da medida ao longo de cada rumo. */
const PASSO_SUBIDA = 2;
/** Passo (u) da conferência do rumo escolhido: menor que um triângulo do chão. */
const PASSO_FINO = 0.25;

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

/** Inclinação máxima e metros na água da reta de `r` u até o cume, no rumo `(c, s)`, medida a cada `passo` u. */
function medirReta(x: number, z: number, c: number, s: number, r: number, passo: number, semente: number): { graus: number; molhado: number } {
  let graus = 0, molhado = 0;
  for (let d = r; d > 0; d -= passo) {
    const px = x + d * c, pz = z + d * s;
    if (aguaFixaEm(px, pz, semente)) molhado += passo;
    graus = Math.max(graus, inclinacaoJogoEm(px, pz, semente));
  }
  return { graus, molhado };
}

/**
 * A reta mais fácil da borda da montanha ao cume: a menos íngreme e com menos
 * água. Os rumos são comparados com passo largo; do melhor para o pior, vale o
 * primeiro que, medido fino, não cruza chão que barra a criatura.
 */
export function subidaDaMontanha(semente: number): Subida {
  const { x, z } = primeiraMontanha(semente);
  const rumos = Array.from({ length: RUMOS }, (_, i) => {
    const a = (i / RUMOS) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    // O pé anda para dentro até o primeiro ponto seco.
    let r = RAIO_MACICO - 10;
    while (r > RAIO_MACICO / 2 && aguaFixaEm(x + r * c, z + r * s, semente)) r -= PASSO_SUBIDA;
    const { graus, molhado } = medirReta(x, z, c, s, r, PASSO_SUBIDA, semente);
    return { c, s, r, custo: graus + molhado };
  }).sort((a, b) => a.custo - b.custo);
  let melhor: Subida | null = null;
  for (const { c, s, r } of rumos) {
    const fina = medirReta(x, z, c, s, r, PASSO_FINO, semente);
    if (!melhor || fina.graus < melhor.graus) melhor = { x: x + r * c, z: z + r * s, cume: { x, z }, ...fina };
    if (melhor.graus < REGRA_RELEVO.andarMaxGraus - 1) break;
  }
  return melhor!;
}
