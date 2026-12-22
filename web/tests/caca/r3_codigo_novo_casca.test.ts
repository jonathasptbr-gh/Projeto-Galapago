import { expect, it } from 'vitest';
import { floraDoJogo } from '../apoio/flora';
import { cascaDaMalha, encaixeDaMalha } from '../../src/sim/tronco_grosso';
it('custo da 1ª leitura da casca de cada tronco (num quadro do jogo)', () => {
  const asset = floraDoJogo(); let pior = 0, soma = 0, n = 0; const l: string[] = [];
  for (const [nome, m] of Object.entries(asset.meshes)) {
    if (!/tronco/i.test(nome) || /caid/i.test(nome)) continue;
    const v = (m as { v: number[] }).v; const e = encaixeDaMalha(v) ?? 0;
    const a = performance.now(); cascaDaMalha(v, e as number); const d = performance.now() - a;
    l.push(`${nome} ${v.length / 9}tri ${d.toFixed(1)}ms`); pior = Math.max(pior, d); soma += d; n++;
  }
  console.log(l.join(' | '), '\npior', pior, 'media', soma / n, n);
  expect(n).toBeGreaterThan(0);
});
