/**
 * Uma subida da montanha pela trama de trilhas (`trilhas_montanha.ts`): das
 * saídas do pé, a do meio em distância, pela rota mais curta até o cume. É a que o teste anda;
 * que todas as trilhas se andam inteiras prova-o `volta_montanha`.
 */
import { primeiraMontanha } from '../../src/sim/mapa/montanha';
import { inclinacaoJogoEm } from '../../src/sim/mapa/altura_jogo';
import { pelaRede, redeDasTrilhas } from './rede_trilhas';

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

/** A subida pelo meio de trilhas que se andam, ou `null`. */
export function subidaDaMontanha(semente: number): Subida | null {
  const { x, z } = primeiraMontanha(semente);
  const rede = redeDasTrilhas(semente), { pontos, cume, pes } = rede;
  // Só se mede a rota da vez, e o que nela não serve sai da rede: medir a montanha toda leva meio minuto.
  const ruins = new Set<number>();
  let pe = 0, veio: number[] = [], falta = true;
  while (falta) {
    const r = pelaRede(rede, cume, (i) => !ruins.has(i));
    const chegam = pes.filter((p) => Number.isFinite(r.dist[p])).sort((a, b) => r.dist[a] - r.dist[b]);
    if (!chegam.length) return null;
    pe = chegam[chegam.length >> 1];
    ({ veio } = r);
    falta = false;
    for (let i = pe; i >= 0; i = veio[i]) if (inclinacaoJogoEm(pontos[i].x, pontos[i].z, semente) >= GRAUS_MAX) { ruins.add(i); falta = true; }
  }
  const caminho: Array<readonly [number, number]> = [[pontos[pe].x, pontos[pe].z]];
  for (let k = pe; veio[k] >= 0; k = veio[k]) {
    const a = pontos[k], b = pontos[veio[k]], n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.z - a.z)));
    for (let i = 1; i <= n; i++) caminho.push([a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n]);
  }
  return { x: caminho[0][0], z: caminho[0][1], cume: { x, z }, caminho };
}
