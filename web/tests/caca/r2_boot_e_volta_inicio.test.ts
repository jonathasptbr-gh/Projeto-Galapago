import { it, expect } from 'vitest';
import terrenos from '../../../dados/terrenos.json';
import { celulaInicial, gerarVegetacaoDaJanela, mundoDaJanela, origemDoSelo } from '../../src/mundo_chunks';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { colisoresDe } from '../../src/sim/contato';
import { aguaFixaEm } from '../../src/sim/mapa/relevo';
import { SUPERFICIE } from '../../src/sim/mundo';
import { Rng } from '../../src/sim/rng';
it('nasce no seco, fora de tronco e com saída', () => {
  const r = new Rng(9), ruins: string[] = []; let n = 0; const t0 = Date.now();
  const casos: [number, number, number][] = [];
  for (const s of [0, 1, 2147483647]) casos.push([s, ...origemDoSelo(s)]);
  while (casos.length < 60) casos.push([r.int(0, 2147483647), r.int(-60, 60) * 16, r.int(-60, 60) * 16]);
  for (const [s, ox, oz] of casos) {
    if (Date.now() - t0 > 80000) break; n++;
    const m = gerarJanela(ox, oz, s), v = gerarVegetacaoDaJanela(m), mu = mundoDaJanela(m, terrenos as never, v);
    const c = celulaInicial(m, mu, s), p = mu.centro(c), cs = m.celulas[c.y][c.x];
    const agua = m.celulas.reduce((q, l) => q + [...l].filter((k) => k === '~').length, 0);
    const dentro = colisoresDe(mu).lista().filter((k: any) => Math.hypot((k.x ?? k.pos?.x) - p.x, (k.y ?? k.pos?.y) - p.y) < (k.raio ?? k.r ?? 0));
    let livres = 0; for (let a = 0; a < 16; a++) { const q = { x: p.x + Math.cos(a * Math.PI / 8) * 96, y: p.y + Math.sin(a * Math.PI / 8) * 96 }; if (mu.caminhoLivre(p, q, SUPERFICIE)) livres++; }
    if (agua > 300 && agua < 2500) console.log('agua', s, ox, oz, agua);
    if (cs === '~' || dentro.length || livres < 3) ruins.push(JSON.stringify({ s, ox, oz, c, cs, dentro: dentro.length, livres, agua }));
  }
  console.log('casos', n, 'ruins', ruins.length, ruins.join('\n')); console.log('ex colisor', JSON.stringify(0));
  expect(ruins).toEqual([]);
}, 110000);
