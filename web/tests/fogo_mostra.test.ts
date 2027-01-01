import { expect, it } from 'vitest';
import { COMBUSTIVEIS, lugaresDeCadaPlanta } from '../src/sim/fogo_mostra';
import type { PlantaChao } from '../src/sim/mapa/mancha_contato';
import { fogoFalso } from './apoio/chama_palco';

it('FOGO EM CADA PLANTA acha um de cada perto dela, separados, e o que falta fica de fora', () => {
  const f = fogoFalso(80, 80, [100, -40]), ela = { x: 140.3, z: 0.7 }, plantas = [{ x: 147.5, z: 1.5, raio: 0.6, especie: 'azevinho' }] as PlantaChao[], i = (x: number, z: number): number => (z + 40) * 80 + x - 100;
  f.carga.arbusto[i(147, 1)] = f.resta.arbusto[i(147, 1)] = 1;
  f.carga.arvore[i(133, 2)] = f.resta.arvore[i(133, 2)] = 1;
  const grama = (x: number, z: number): number => (Math.hypot(x - 140, z - 9) < 2 ? 0.9 : 0.25), onde = lugaresDeCadaPlanta(f, ela, plantas, grama);
  expect([...onde.keys()].sort()).toEqual([...COMBUSTIVEIS].sort());
  const l = [...onde.values()];
  for (const p of l) { const d = Math.hypot(p.x - ela.x, p.z - ela.z); expect(d >= 4.5 && d <= 15, `${d}`).toBe(true); for (const q of l) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(5); }
  expect(grama(onde.get('grama alta')!.x, onde.get('grama alta')!.z)).toBe(0.9);
  expect(grama(onde.get('grama baixa')!.x, onde.get('grama baixa')!.z)).toBe(0.25);
  expect(onde.get('arbusto')).toMatchObject({ x: 147.5, z: 1.5 });
  // O que já queimou não pega de novo.
  f.resta.arvore.fill(0);
  f.resta.arbusto.fill(0);
  expect([...lugaresDeCadaPlanta(f, ela, plantas, () => 0.25).keys()]).toEqual(['grama baixa']);
});
