import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhosDaMontanha } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm } from '../src/sim/mapa/relevo';
import { pesDasTrilhas, pontasSoltas } from '../src/sim/mapa/trilhas_montanha';
import { pelaRede, redeDasTrilhas } from './apoio/rede_trilhas';

/**
 * R49: as trilhas da montanha são uma trama, não três espirais. Que cada uma
 * se anda inteira e que de todo lugar se volta, em `ma4_volta`; que onde se
 * cruzam a altura é a mesma, em `ma4_cruzamentos`.
 */
beforeAll(() => { MONTANHA.ligada = true; });
afterAll(() => { MONTANHA.ligada = false; });

const SEMENTES = [7, 107, 42, 2, 262301052, 5, 6, 29, 103, 12];
const acessos = new Map<number, number>(), becos = new Map<number, number>();

describe.each(SEMENTES)('semente %i', (s) => {
  it('é uma rede só: de cada saída do pé se chega ao cume, com escolha no caminho e por mais de um lado', () => {
    const rede = redeDasTrilhas(s), { pontos, vizinhos, cume, pes } = rede, { dist, veio } = pelaRede(rede, cume);
    expect(pes.length).toBeGreaterThanOrEqual(4);
    expect(dist.every(Number.isFinite), 'tudo ligado').toBe(true);
    // Uma bifurcação: o ponto de onde saem três ou mais; as que se amontoam (< 8 u) contam uma.
    const bocas = (l: number[]): number => l.filter((i) => vizinhos[i].length > 2).reduce<number[]>((o, i) => (o.some((j) => Math.hypot(pontos[i].x - pontos[j].x, pontos[i].z - pontos[j].z) < 8) ? o : [...o, i]), []).length;
    for (const pe of pes) {
      // A trote (3,4 u/s), do atalho mais curto à volta mais longa: de 1,5 a 5 min.
      expect(dist[pe]).toBeGreaterThan(310);
      expect(dist[pe]).toBeLessThan(1030);
      const rota: number[] = [];
      for (let i = pe; i >= 0; i = veio[i]) rota.push(i);
      expect(bocas(rota), `escolhas da saída ${pe}`).toBeGreaterThanOrEqual(3);
    }
    // Fechado o meio da subida mais curta, chega-se por outra até a última perna, a do cume.
    const curta = [...pes].sort((a, b) => dist[a] - dist[b])[0], meio: number[] = [];
    for (let i = curta; i >= 0; i = veio[i]) if (dist[i] > 0.4 * dist[curta] && dist[i] < 0.8 * dist[curta]) meio.push(i);
    const aberto = pelaRede(rede, cume, (i) => !meio.some((j) => Math.hypot(pontos[i].x - pontos[j].x, pontos[i].z - pontos[j].z) < 2)).dist;
    expect(pes.some((p) => Number.isFinite(aberto[p])), 'outra subida').toBe(true);
  });

  it('ao cume se chega por uma a três trilhas, e há no máximo uma sem saída', () => {
    const m = primeiraMontanha(s), trilhas = caminhosDaMontanha(s, LONGE_DO_RELEVO);
    let cruza = 0;
    for (const { x, z } of trilhas) for (let i = 1; i < x.length; i++) if ((Math.hypot(x[i] - m.x, z[i] - m.z) < 10) !== (Math.hypot(x[i - 1] - m.x, z[i - 1] - m.z) < 10)) cruza++;
    expect(cruza).toBeGreaterThanOrEqual(1);
    expect(cruza).toBeLessThanOrEqual(3);
    acessos.set(s, cruza);
    const soltas = pontasSoltas(trilhas, s).length;
    expect(soltas).toBeLessThanOrEqual(1);
    becos.set(s, soltas);
  });

  it('atravessa rios, e a trilha entra na água na altura dela', () => {
    let travessias = 0, vao = 0;
    for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 0, molhado = false; i < c.x.length; i++) {
      const a = aguaFixaEm(c.x[i], c.z[i], s);
      if (a) { if (!molhado) travessias++; vao = Math.max(vao, c.h[i] - Math.max(a.nivel, LONGE_DO_RELEVO.chao(c.x[i], c.z[i], s))); }
      molhado = !!a;
    }
    expect(travessias).toBeGreaterThanOrEqual(1);
    expect(vao).toBeLessThan(0.6);
  });

  it('as saídas ficam em volta da montanha, e não de um lado', () => {
    const m = primeiraMontanha(s), rumos = pesDasTrilhas(caminhosDaMontanha(s, LONGE_DO_RELEVO), s).map((p) => Math.atan2(p.z - m.z, p.x - m.x)).sort((a, b) => a - b);
    expect(Math.max(...rumos.map((a, i) => (i ? a - rumos[i - 1] : a - rumos[rumos.length - 1] + 2 * Math.PI)))).toBeLessThan(Math.PI);
  });
});

it('de montanha para montanha mudam os acessos ao cume, e a trilha sem saída é rara', () => {
  expect(new Set(acessos.values()).size).toBeGreaterThan(1);
  expect([...becos.values()].filter((n) => !n).length).toBeGreaterThanOrEqual(3);
});
