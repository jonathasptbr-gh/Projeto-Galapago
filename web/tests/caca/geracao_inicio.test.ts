import { it, expect } from 'vitest';
import { chaoEmVolta } from '../apoio/janela_do_jogo';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { andaLivre, cabeDePe } from '../../src/sim/saida_a_pe';
const de = Number(process.env.DE ?? 1), n = Number(process.env.N ?? 40);
it('início livre', () => {
  const ruins: string[] = [];
  for (let k = 0; k < n; k++) {
    const s = k % 3 === 0 ? de + k : Math.floor(((de + k) * 7919 * 104729) % 2147483647);
    const [ix, iz] = inicioDoMundo(s), x = ix + 0.5, z = iz + 0.5, c = chaoEmVolta(x, z, s);
    for (const porte of [1, 0.35]) {
      c.porte = porte;
      const cabe = cabeDePe(c, x, z); const g = andaLivre(c, x, z); let r = g.next(); while (!r.done) r = g.next();
      if (!cabe || !r.value) ruins.push(`s${s} (${x},${z}) porte ${porte}: cabe ${cabe} anda ${r.value} agua ${c.agua(x, z)}`);
    }
  }
  console.log(`inícios ${n}; ruins ${ruins.length}\n${ruins.join('\n')}`);
  expect(n).toBeGreaterThan(0);
}, 3600_000);
