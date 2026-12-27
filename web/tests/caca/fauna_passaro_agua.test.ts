import { it, expect } from 'vitest';
import { Microfauna, chaoSeco } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
import { origemDoSelo } from '../../src/mundo_chunks';
/** Casa de pássaro do chão em cima da água (dia, as 4 estações). */
it('pássaro com casa na água', { timeout: 900000 }, () => {
  let n = 0, mol = 0; const ex: string[] = [], dist: number[] = [];
  for (const s of [42, 7, 1234, 5, 99, 1, 2, 3, 11, 77]) {
    const [ox, oz] = origemDoSelo(s);
    for (const [dx, dz] of [[0, 0], [96, 0], [0, 96], [-96, 0], [0, -96]]) {
      const w = mundoReal(ox + 40 + dx, oz + 40 + dz, s);
      const vis = new Set<string>();
      const L = w.mapa.largura;
      for (let x = w.ox + 34; x < w.ox + L - 30; x += 20) for (let z = w.oz + 34; z < w.oz + L - 30; z += 20) for (const estacao of [0, 1, 2, 3]) {
        const mf = new Microfauna(s);
        mf.refazer(x, z, w.m, { estacao, noite: false, dias: 0, come: () => false, comFome: false } as never);
        for (const b of mf.bichos.values()) if (b.esp === 'passaro' && !vis.has(b.id)) {
          vis.add(b.id); n++;
          const p = w.m.prof(b.casaX, b.casaZ), bo = w.m.borda!(b.casaX, b.casaZ);
          if (!chaoSeco(w.m, b.casaX, b.casaZ)) { mol++; dist.push(bo); if (ex.length < 12) ex.push(`${s} ${b.id} (${b.casaX.toFixed(1)}, ${b.casaZ.toFixed(1)}) prof ${p.toFixed(2)} borda ${bo.toFixed(1)}`); }
        }
      }
    }
  }
  console.log(`pássaros do chão ${n}, casa na água ${mol}`, ex.join('\n'), '\nborda>1:', dist.filter((d) => d > 1).length);
  expect(mol).toBe(0);
});
