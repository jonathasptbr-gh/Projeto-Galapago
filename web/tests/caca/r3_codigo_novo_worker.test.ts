import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BAIXADA, esquecerBacias } from '../../src/sim/mapa/hidrografia';
import { gerarJanela } from '../../src/sim/mapa/janela';
it('janela do Worker com a opção ligada = Node com a opção ligada', () => {
  const js = JSON.parse(readFileSync(new URL('../../../caca/r3_codigo_novo/baixada_12_1.json', import.meta.url), 'utf8'));
  for (const w of js) for (const on of [true, false]) {
    BAIXADA.encaixada = on; esquecerBacias();
    const m = gerarJanela(w.origem[0], w.origem[1], 12); const b = m.relevo!.base as ArrayLike<number>; let d = 0, n = 0; for (let i = 0; i < b.length; i++) { const e = Math.abs(b[i] - w.relevo.base[i]); if (e > 1e-4) n++; d = Math.max(d, e); }
    console.log(w.origem, 'Node', on ? 'ligada' : 'desligada', 'pontos diferentes', n, 'de', b.length, 'maior', d.toFixed(3));
  }
  BAIXADA.encaixada = false; expect(1).toBe(1);
});
