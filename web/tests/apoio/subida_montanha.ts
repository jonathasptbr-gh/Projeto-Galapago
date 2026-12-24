/**
 * A subida da montanha: o meio de um dos três caminhos gramados
 * (`montanha_pedra.ts`), do pé ao cume. É o caminho que o teste anda; que os
 * três se andam inteiros, dentro da largura deles, prova-o `volta_montanha`.
 */
import { primeiraMontanha } from '../../src/sim/mapa/montanha';
import { inclinacaoJogoEm } from '../../src/sim/mapa/altura_jogo';
import { caminhosDaMontanha } from '../../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../../src/sim/mapa/relevo';

/** Inclinação (graus) acima da qual o meio do caminho não serve de traço: ali ela passa mais para o lado. */
const GRAUS_MAX = 45;

export interface Subida {
  /** O pé do caminho. */
  x: number;
  z: number;
  /** O cume principal. */
  cume: { x: number; z: number };
  /** Do pé ao cume, um ponto por u. */
  caminho: Array<readonly [number, number]>;
}

/** O primeiro caminho da montanha cujo meio se anda do pé ao cume, ou `null`. */
export function subidaDaMontanha(semente: number): Subida | null {
  const { x, z } = primeiraMontanha(semente);
  for (const c of caminhosDaMontanha(semente, LONGE_DO_RELEVO)) {
    const caminho: Array<readonly [number, number]> = [[c.x[c.x.length - 1], c.z[c.x.length - 1]]];
    for (let k = c.x.length - 1; k > 0; k--) {
      const n = Math.max(1, Math.round(Math.hypot(c.x[k - 1] - c.x[k], c.z[k - 1] - c.z[k])));
      for (let i = 1; i <= n; i++) caminho.push([c.x[k] + ((c.x[k - 1] - c.x[k]) * i) / n, c.z[k] + ((c.z[k - 1] - c.z[k]) * i) / n]);
    }
    if (caminho.every(([px, pz]) => inclinacaoJogoEm(px, pz, semente) < GRAUS_MAX)) return { x: caminho[0][0], z: caminho[0][1], cume: { x, z }, caminho };
  }
  return null;
}
