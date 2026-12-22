import { expect, it } from 'vitest';
import necessidades from '../../../dados/necessidades.json';
import { CicloDeVida } from '../../src/sim/fases';

/** Adulto que corre, pula e escolhe toda noite a 1ª opção; 1 lua = 7 dias = 7 × 386 s reais. */
function viver(luas: number, semente: number) {
  let s = semente; const sorteio = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const c = new CicloDeVida((necessidades as any).fases, 386, sorteio);
  const linhas: Record<string, number>[] = [];
  const dt = 1;
  for (let t = 0; c.luas < luas; t += dt) {
    const h = ((t / 386) % 1) * 24; const luz = h > 6 && h < 18 ? 1 : 0;
    if (luz && t % 5 === 0) c.viver('correr', 1);
    if (luz && t % 20 === 0) c.viver('pular', 1);
    const r = c.passo(dt, luz, h > 20);
    if (r.abriuRelatorio) c.escolher(0);
    if (r.lua && [2, 5, 10, 20, 40].includes(c.luas)) linhas.push({ luas: c.luas, 'horas reais': +(t / 3600).toFixed(1), velocidade: +c.fator('velocidade').toFixed(2), pulo: +c.fator('pulo').toFixed(2), frio: +c.fator('frio').toFixed(2), 'gasto do correr': +(c.receita()['sprint.sede'] ?? 1).toFixed(3), 'gasto do pulo': +(c.receita()['pulo.sede'] ?? 1).toFixed(3) });
  }
  return linhas;
}
it('o adulto que vive muitas luas não acelera sem fim', () => {
  let pior = 0;
  for (const sem of [1, 2, 3]) { const l = viver(40, sem); console.table(l); pior = Math.max(pior, l.at(-1)!.velocidade); }
  console.log('ESPERADO: um teto nos números (o aperfeiçoamento do adulto tem: +10% velocidade). OBTIDO: a mesma mudança se repete a cada lua');
  expect(pior).toBeLessThan(1.6);
});
