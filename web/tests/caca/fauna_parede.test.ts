import { it, expect } from 'vitest';
import { Microfauna } from '../../src/sim/microfauna';
import { RAIO_MACICO, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { mundoReal } from './fauna_apoio';
/** No maciço: o caminho do rato (casa → toca) e o voo do pássaro atravessam parede? */
it('bichos do chão × paredão', { timeout: 900000 }, () => {
  const n: Record<string, number> = {}, ruim: Record<string, number> = {}; const ex: string[] = []; const passos: number[] = [];
  for (const s of [42, 7, 1234, 5, 99, 1, 2, 3]) {
    const M = primeiraMontanha(s), R = RAIO_MACICO * 0.8;
    for (let a = 0; a < 6; a++) for (const f of [0.35, 0.75]) {
      const cx = M.x + R * f * Math.cos(a), cz = M.z + R * f * Math.sin(a), w = mundoReal(cx, cz, s), L = w.mapa.largura;
      const vis = new Set<string>();
      for (let x = w.ox + 40; x < w.ox + L - 34; x += 36) for (let z = w.oz + 40; z < w.oz + L - 34; z += 36) {
        const mf = new Microfauna(s);
        for (const estacao of [0, 1]) for (const noite of [false, true]) {
          mf.refazer(x, z, w.m, { estacao, noite, dias: 0, come: () => false, comFome: false } as never);
          for (const b of mf.bichos.values()) {
            if (vis.has(b.id) || (b.esp !== 'rato' && b.esp !== 'passaro')) continue; vis.add(b.id); n[b.esp] = (n[b.esp] ?? 0) + 1;
            const d = Math.hypot(b.refX - b.casaX, b.refZ - b.casaZ), N = Math.ceil(d / 0.1); let maior = 0, y = w.chao(b.casaX, b.casaZ);
            if (b.esp === 'rato') { for (let i = 1; i <= N; i++) { const y2 = w.chao(b.casaX + (b.refX - b.casaX) * i / N, b.casaZ + (b.refZ - b.casaZ) * i / N); maior = Math.max(maior, Math.abs(y2 - y)); y = y2; } }
            else { const e = 0.3; maior = Math.hypot(w.chao(b.casaX + e, b.casaZ) - w.chao(b.casaX - e, b.casaZ), w.chao(b.casaX, b.casaZ + e) - w.chao(b.casaX, b.casaZ - e)) / (2 * e) * 0.1; }
            passos.push(maior);
            if (maior > 0.2) { ruim[b.esp] = (ruim[b.esp] ?? 0) + 1; if (ex.length < 14) ex.push(`${s} ${b.id} (${b.casaX.toFixed(1)}, ${b.casaZ.toFixed(1)}) sobe ${maior.toFixed(2)} u em 0,1 u`); }
          }
        }
      }
    }
  }
  console.log(JSON.stringify(n), 'em parede (>63°)', JSON.stringify(ruim), '\n', ex.join('\n '));
  expect(1).toBe(1);
});
