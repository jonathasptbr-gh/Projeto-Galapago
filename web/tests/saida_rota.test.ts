import { describe, expect, it } from 'vitest';
import { distanciaAoEixo } from '../src/sim/contato';
import { Rng } from '../src/sim/rng';
import { acharSaida } from '../src/sim/saida_rota';
import { type Vec2, distance, v2 } from '../src/sim/vec';

describe('acharSaida', () => {
  const livre = (): boolean => true;
  const pedras = (rng: Rng, n: number): { a: Vec2; b: Vec2; raio: number }[] => Array.from({ length: n }, () => {
    const a = v2(rng.range(-250, 250), rng.range(-250, 250));
    return { a, b: { x: a.x + rng.range(-60, 60), y: a.y + rng.range(-60, 60) }, raio: rng.range(10, 25) };
  });

  it('em 40 sementes, o caminho sai dela, chega ao alvo e não encosta em nada', () => {
    let achou = 0;
    for (let s = 1; s <= 40; s++) {
      const rng = new Rng(s), de = v2(rng.range(-9, 9), rng.range(-9, 9)), alvo = v2(rng.range(-280, 280), rng.range(-280, 280));
      const bar = pedras(rng, 40).filter((c) => distanciaAoEixo(de, c) > c.raio + 1);
      const r = acharSaida(de, [alvo], bar, livre);
      if (!r) continue;
      achou++;
      expect(distance(r[0], de)).toBeLessThan(2);
      expect(distance(r[r.length - 1], alvo)).toBeLessThan(2);
      for (let i = 1; i < r.length; i++) for (let k = 0; k <= 20; k++) {
        const p = v2(r[i - 1].x + ((r[i].x - r[i - 1].x) * k) / 20, r[i - 1].y + ((r[i].y - r[i - 1].y) * k) / 20);
        for (const c of bar) expect(distanciaAoEixo(p, c)).toBeGreaterThan(c.raio);
      }
    }
    expect(achou).toBeGreaterThan(20);
  });

  it('se o ponto livre mais perto é um bolso na quina, começa do seguinte', () => {
    const bolso = [[3, 1], [-1, 1], [1, 3], [1, -1]].map(([x, y]) => ({ a: v2(x, y), b: v2(x, y), raio: 0.5 }));
    const r = acharSaida(v2(0.9, 0.9), [v2(101, 1)], bolso, livre);
    expect(distance(r![r!.length - 1], v2(101, 1))).toBeLessThan(2);
  });

  it('dá a volta pelo lado mais curto e respeita o chão', () => {
    const muro = [{ a: v2(60, -40), b: v2(60, 200), raio: 8 }];
    const comprimento = (r: Vec2[]): number => r.slice(1).reduce((n, p, i) => n + distance(p, r[i]), 0);
    const r = acharSaida(v2(0, 0), [v2(120, 0)], muro, livre)!;
    expect(Math.min(...r.map((p) => p.y))).toBeLessThan(-47);
    expect(comprimento(r)).toBeLessThan(195);
    // com um lago por cima, só sobra o lado de baixo
    const volta = acharSaida(v2(0, 0), [v2(120, 0)], muro, (p) => p.y > -40)!;
    expect(Math.max(...volta.map((p) => p.y))).toBeGreaterThan(207);
    expect(acharSaida(v2(0, 0), [v2(120, 0)], muro, (p) => Math.abs(p.y) < 40)).toBeNull();
  });
});
