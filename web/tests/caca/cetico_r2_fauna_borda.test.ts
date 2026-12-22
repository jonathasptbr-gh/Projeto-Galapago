import { it } from 'vitest';
import { readFileSync } from 'node:fs';
import { aguaComBordaEm } from '../../src/sim/mapa/relevo';
it('os pousos ficam dentro da lamina visivel?', () => {
  let s = 0; for (const l of readFileSync(new URL('../../../caca/cetico_r2_fauna/pontos.txt', import.meta.url), 'utf8').split('\n')) { const a = l.split(' '); if (a[0] === 'SEM') s = +a[1]; if (a[0] === 'PT') { const w = aguaComBordaEm(+a[1], +a[2], s); console.log(s, a[1], a[2], 'borda', w.borda.toFixed(2), 'm (>0 = dentro da agua visivel)', w.agua?.tipo); } }
});
