// Cético FOGO-2: pico possível do canal da CHUVA (0,55 x 1,15 de ruído), neve caindo x neve no chão, campo e floresta, chuva que chega com o fogo aceso.
import { expect, it } from 'vitest';
import fogoJson from '../../../dados/fogo.json';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula } from '../../src/sim/fogo';
const roda = (bioma: 'campo' | 'floresta', chuva: number, neve: number, sem: number) => {
  const f = new Fogo(15, 15, [40, -30], sem, fogoJson);
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) f.definirCelula({ x, y }, fichaDaCelula(bioma, x === 7 && y === 7 ? 'mata' : null, false, fogoJson));
  const i = f.indice({ x: 7, y: 7 }), seco = { ...AMBIENTE_NEUTRO, secura: 0.5 };
  f.acender({ x: 7, y: 7 }, seco); f.passo(2, seco);
  let s = 2; for (; s < 60 && f.calor[i] > 0; s += 0.1) f.passo(0.1, { ...seco, chuva, neve });
  let n = 0; for (const v of f.queimado) if (v > 0) n++;
  return { s: +s.toFixed(1), resta: +f.resta.arvore[i].toFixed(2), celulas: n };
};
it('chuva no pico apaga', () => {
  const t = {} as Record<string, unknown>;
  for (const b of ['campo', 'floresta'] as const) for (const [n, c, v] of [['seco', 0, 0], ['chuva 0,55', .55, 0], ['chuva pico 0,6325', .6325, 0], ['tempestade 0,95', .95, 0], ['neve caindo 0,6325', 0, .6325], ['neve no chão 1', 0, 1]] as const) t[`${b} ${n}`] = roda(b, c, v, 7);
  console.table(t);
  expect(roda('campo', .6325, 0, 7).resta).toBeGreaterThan(0.1);
});
