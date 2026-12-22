import { expect, it } from 'vitest';
import { Vento } from '../../src/sim/vento';
import { ondasDoForte } from '../../src/sim/vento_forte';
import ventoJson from '../../../dados/vento.json';
// CLIMA-2: 8 rumos em volta da origem, uma mancha inteira andada; controle: mesma conta com o rumo congelado (o defeito deve sumir).
it('ondas do forte: rumo que gira × rumo fixo', () => {
  const linhas = [];
  for (const R of [0, 300, 1000, 3000]) for (const fixo of [false, true]) {
    let pior = 0, media = 0; const n = 8;
    for (let a = 0; a < n; a++) {
      const px = Math.cos(a * Math.PI / 4) * R, pz = Math.sin(a * Math.PI / 4) * R;
      const v = new Vento(ventoJson as never); v.ambiente = 2.2; let ant = NaN, s = 0; const dt = 1 / 60;
      for (let k = 0; k < 7200; k++) { v.avancar(dt); const u = v.uniformizar({ x: px, y: pz }); const d = fixo ? { x: Math.cos(.6), y: Math.sin(.6) } : u.direcao;
        const g = ondasDoForte(px * d.x + pz * d.y, -px * d.y + pz * d.x, u.tempo, .5); if (k) s += Math.abs(g - ant); ant = g; }
      s /= 120; media += s / n; pior = Math.max(pior, s);
    }
    linhas.push({ R, rumo: fixo ? 'fixo (controle)' : 'do jogo', 'ritmo médio 8 rumos': +media.toFixed(2), 'pior rumo': +pior.toFixed(2) });
  }
  console.table(linhas); expect(linhas[4]['ritmo médio 8 rumos'] / linhas[0]['ritmo médio 8 rumos']).toBeLessThan(1.3);
}, 60000);
