/**
 * Passo do jogador no mundo em chunks (F5) — usa a regra da `Mundo`.
 *
 * A posição é em UNIDADES de mundo (1 = 1 célula); a `Mundo` fala em pixels
 * (1 célula = 32 px). O passo reusa `Mundo.limitarSegmento`, então a colisão é
 * a MESMA do jogo: água, falésia (> 0,5 nível) e borda do mapa barram, e o
 * deslize diagonal é o da sim.
 */

import { SUPERFICIE, type Mundo } from '../mundo';

export interface PassoMapa {
  /** Nova posição em unidades de mundo. */
  x: number;
  z: number;
  /** `true` se o passo pedido foi barrado (parcial ou totalmente). */
  bloqueado: boolean;
}

const PX = 32;

export function andarNoMapa(
  mundo: Mundo,
  x: number,
  z: number,
  dx: number,
  dz: number,
): PassoMapa {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(dx) || !Number.isFinite(dz)) {
    return { x, z, bloqueado: true };
  }
  const destino = { x: (x + dx) * PX, y: (z + dz) * PX };
  const limitado = mundo.limitarSegmento({ x: x * PX, y: z * PX }, destino, SUPERFICIE);
  const nx = limitado.x / PX;
  const nz = limitado.y / PX;
  const bloqueado = Math.hypot(nx - (x + dx), nz - (z + dz)) > 1e-6;
  return { x: nx, z: nz, bloqueado };
}
