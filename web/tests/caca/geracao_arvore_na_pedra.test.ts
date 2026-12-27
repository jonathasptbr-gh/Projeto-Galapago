import { it, expect, vi } from 'vitest';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import type { ColisorMundo } from '../../src/sim/contato';
/** O eixo do tronco dentro do círculo que barra de uma pedra. Contraprova: as mesmas janelas sem as pedras de `pedrasDaMontanha`, e com a regra da célula trocada pela distância. */
const modo = vi.hoisted(() => ({ m: 'jogo' as 'jogo' | 'sem' }));
vi.mock('../../src/sim/mapa/pedras_montanha', async (o) => { const r = await o<typeof import('../../src/sim/mapa/pedras_montanha')>(); return { ...r, pedrasDaMontanha: (...a: Parameters<typeof r.pedrasDaMontanha>) => (modo.m === 'sem' ? [] : r.pedrasDaMontanha(...a)) }; });
const resumo = resumoDaFlora(floraDoJogo());
const L: [number, number, number][] = [[42, -919.3, 206.2], [7, 622.3, 504.8], [7, 213.6, 835.4], [99, 18.7, -1155.2], [99, 69.5, -1100.7], [99, 317.4, -637.6], [99, 337.4, -580.4], [1234, -1077.7, 495.7]];
const seg = (x: number, z: number, c: ColisorMundo): number => { const dx = c.bx - c.ax, dz = c.bz - c.az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l)) : 0; return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t); };
it('árvore e pedra', () => {
  let jogo = 0, sem = 0;
  for (const [s, x, z] of L) {
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16), viz: [number, number][] = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) viz.push([cx + a, cz + b]);
    const r = (['jogo', 'sem'] as const).map((m) => {
      modo.m = m; const d = prepararJanela((cx - 2) * 16, (cz - 2) * 16, s, viz, [], resumo, { semGrama: true });
      const t = d.vegetacao.arvores.filter((q) => Math.hypot(q.x - x, q.z - z) < 0.15)[0];
      const p = d.floras!.flatMap((f) => f.colisores ?? []).filter((c) => c.tipo === 'pedra').map((c) => ({ c, e: c.raio - (t ? seg(t.x, t.z, c) : 99) })).sort((a, b) => b.e - a.e)[0];
      if (p && p.e > 0.05) m === 'jogo' ? jogo++ : sem++;
      return `${m}: ${t ? 'árvore' : 'SEM ÁRVORE'} pedra (${p?.c.ax.toFixed(1)},${p?.c.az.toFixed(1)}) raio ${p?.c.raio.toFixed(2)} alt ${p?.c.altura.toFixed(2)} eixo do tronco dentro ${p?.e.toFixed(2)}`;
    });
    console.log(`s${s} (${x},${z}) ${r.join(' | ')}`);
  }
  console.log(`tronco dentro da pedra: jogo ${jogo}/8 (esperado 0); sem pedrasDaMontanha ${sem}/8`);
  expect(jogo).toBe(0);
}, 900_000);
