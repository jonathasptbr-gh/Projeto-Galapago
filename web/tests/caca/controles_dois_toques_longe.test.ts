// Dois toques rápidos em lugares DIFERENTES (mais longe que toque_duplo_dist_px): cada um é um toque.
import { describe, expect, it } from 'vitest';
import gestosJson from '../../../dados/gestos.json';
import { Gestos } from '../../src/sim/gestos';

/** Toca em `a`, solta, e `vao` ms depois desce em `b`; 80 ms por toque; o laço chama `tick` a 60 Hz. Devolve os toques que saíram (o x do fim). */
function jogar(dist: number, vao: number): string[] {
  const g = new Gestos(gestosJson.limiares as never), out: string[] = [];
  const a = { x: 100, y: 400 }, b = { x: 100 + dist, y: 400 };
  const fila: [number, () => { gesto: string; fim: { x: number } }[]][] = [
    [0, () => g.iniciar(1, a, 0)],
    // main.onUp: tick(t, subindo) e depois soltar
    [80, () => [...g.tick(80, true), ...g.soltar(1, a, 80)]],
    [80 + vao, () => g.iniciar(2, b, 80 + vao)],
    [160 + vao, () => [...g.tick(160 + vao, true), ...g.soltar(2, b, 160 + vao)]],
  ];
  for (let t = 0; t < 1500; t += 1000 / 60) {
    while (fila.length && fila[0][0] <= t) out.push(...fila.shift()![1]().map((e) => `${e.gesto}@${e.fim.x}`));
    out.push(...g.tick(t).map((e) => `${e.gesto}@${e.fim.x}`));
  }
  return out;
}

describe('dois toques em lugares diferentes', () => {
  it('mede', () => {
    for (const vao of [60, 100, 150, 190, 210, 250, 400]) console.log(`vão ${vao} ms: a 200 px → [${jogar(200, vao)}]   (controle, a 30 px → [${jogar(30, vao)}])`);
    console.log('esperado a 200 px: [toque@100,toque@300] em todo vão');
    expect(true).toBe(true);
  });
  it('controle: com o vão maior saem os dois', () => expect(jogar(200, 400)).toEqual(['toque@100', 'toque@300']));
  it('o primeiro não some', () => expect(jogar(200, 120)).toEqual(['toque@100', 'toque@300']));
});
