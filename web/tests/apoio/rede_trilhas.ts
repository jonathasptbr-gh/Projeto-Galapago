/**
 * A trama de trilhas da montanha como rede: cada ponto de trilha é um nó,
 * ligado ao seguinte e ao de outra trilha que passa ali na mesma altura.
 */
import { primeiraMontanha } from '../../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO } from '../../src/sim/mapa/relevo';
import { pesDasTrilhas } from '../../src/sim/mapa/trilhas_montanha';

/** A até quantos u, e com que desnível (u), se passa de uma trilha a outra. */
const PASSA = 1.5;
const DEGRAU = 1.2;

export interface RedeDeTrilhas {
  /** Os pontos, na ordem das trilhas. */
  pontos: Array<{ x: number; z: number; h: number; trilha: number; ponta: boolean }>;
  /** Por ponto, os vizinhos e a distância (u). */
  vizinhos: Array<Array<readonly [number, number]>>;
  /** O ponto do cume e os das saídas do pé. */
  cume: number;
  pes: number[];
}

export function redeDasTrilhas(semente: number): RedeDeTrilhas {
  const trilhas = caminhosDaMontanha(semente, LONGE_DO_RELEVO), m = primeiraMontanha(semente);
  const pontos = trilhas.flatMap((c, trilha) => Array.from(c.x, (x, i) => ({ x, z: c.z[i], h: c.h[i], trilha, ponta: i === 0 || i === c.x.length - 1 })));
  const vizinhos: RedeDeTrilhas['vizinhos'] = pontos.map(() => []);
  pontos.forEach((a, i) => {
    for (let j = i + 1; j < pontos.length; j++) {
      const b = pontos[j], seguinte = j === i + 1 && a.trilha === b.trilha, d = Math.hypot(a.x - b.x, a.z - b.z);
      if (!seguinte && !(d < PASSA && Math.abs(a.h - b.h) < DEGRAU)) continue;
      vizinhos[i].push([j, d]);
      vizinhos[j].push([i, d]);
    }
  });
  const em = (p: { x: number; z: number }): number => pontos.findIndex((q) => q.x === p.x && q.z === p.z);
  const cume = pontos.reduce((c, p, i) => (Math.hypot(p.x - m.x, p.z - m.z) < Math.hypot(pontos[c].x - m.x, pontos[c].z - m.z) ? i : c), 0);
  return { pontos, vizinhos, cume, pes: pesDasTrilhas(trilhas, semente).map(em) };
}

/** De `de`, a distância (u) pela rede até cada ponto, sem passar por onde `serve` nega, e de onde se vem. */
export function pelaRede({ pontos, vizinhos }: RedeDeTrilhas, de: number, serve: (i: number) => boolean = () => true): { dist: number[]; veio: number[] } {
  const dist = pontos.map(() => Infinity), veio = pontos.map(() => -1), feito = new Set<number>();
  dist[de] = 0;
  for (const fila = new Set([de]); fila.size;) {
    let a = -1;
    for (const i of fila) if (a < 0 || dist[i] < dist[a]) a = i;
    fila.delete(a);
    feito.add(a);
    for (const [b, d] of vizinhos[a]) if (!feito.has(b) && serve(b) && dist[a] + d < dist[b]) { dist[b] = dist[a] + d; veio[b] = a; fila.add(b); }
  }
  return { dist, veio };
}
