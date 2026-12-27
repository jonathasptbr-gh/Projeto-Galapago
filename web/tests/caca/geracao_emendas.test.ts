import { it, expect } from 'vitest';
import { floraDoJogo } from '../apoio/flora';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import { prepararJanela } from '../../src/sim/mapa/preparo';
import { aguaComBordaEm, LONGE_DO_RELEVO } from '../../src/sim/mapa/relevo';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { primeiraMontanha } from '../../src/sim/mapa/montanha';
import { caminhoEm } from '../../src/sim/mapa/montanha_pedra';
import { naLajeDaMontanha } from '../../src/sim/mapa/lajes_montanha';
import { candidatoDoBioma } from '../../src/sim/mapa/lugares_bioma';
import { colisoresDasArvores, type ColisorMundo } from '../../src/sim/contato';
import { alturaEm } from '../../src/sim/niveis';
const resumo = resumoDaFlora(floraDoJogo());
const SEM = (process.env.SEM ?? '42').split(',').map(Number);
const seg = (px: number, pz: number, c: ColisorMundo): number => { const dx = c.bx - c.ax, dz = c.bz - c.az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((px - c.ax) * dx + (pz - c.az) * dz) / l)) : 0; return Math.hypot(px - c.ax - t * dx, pz - c.az - t * dz); };
const cont = new Map<string, string[]>();
const nota = (k: string, t: string): void => { (cont.get(k) ?? cont.set(k, []).get(k)!).push(t); };
it('emendas', () => {
  let arv = 0, sol = 0, jan = 0;
  for (const s of SEM) {
    const [ix, iz] = inicioDoMundo(s), M = primeiraMontanha(s), P: Record<string, [number, number]> = { inicio: [ix, iz] };
    for (const b of ['mata', 'serra', 'pantano', 'corredeira', 'ravina', 'colina'] as const) for (let v = 0; v < 5; v++) { const l = candidatoDoBioma(b, s, { x: ix, z: iz }, [], v); if (l) { P[b] = [l.x, l.z]; break; } }
    for (let a = 0; a < 5; a++) { const r = 60 + a * 85; P[`m${a}`] = [M.x + Math.cos(a * 2.1 + s) * r, M.z + Math.sin(a * 2.1 + s) * r]; }
    for (const [nome, [x, z]] of Object.entries(P)) {
      const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
      const d = prepararJanela(ox, oz, s, undefined, [], resumo, { semGrama: true }); jan++;
      const cols = d.floras!.flatMap((f) => f.colisores ?? []), chao = (a: number, b: number) => alturaEm(d.mapa.relevo!, a, b);
      const dentro = (a: number, b: number) => a > ox + 1 && b > oz + 1 && a < ox + 79 && b < oz + 79;
      sol += cols.length;
      for (const t of d.vegetacao.arvores) {
        if (!dentro(t.x, t.z)) continue; arv++;
        const q = `s${s} ${nome} (${t.x.toFixed(1)},${t.z.toFixed(1)}) ${t.especieF1 ?? t.especie} porte ${(t.porte ?? 1).toFixed(2)}`;
        const b = aguaComBordaEm(t.x, t.z, s).borda; if (b > 0) nota('arvore na agua', `${q} borda ${b.toFixed(2)}`);
        if (naLajeDaMontanha(t.x, t.z, s)) nota('arvore na laje', q);
        if (nome[0] === 'm' && nome !== 'mata') { const c = caminhoEm(t.x, t.z, s, LONGE_DO_RELEVO); if (c.beira < -0.3) nota('arvore na trilha', `${q} beira ${c.beira.toFixed(2)}`); }
        for (const c of cols) { const g = seg(t.x, t.z, c) - c.raio; if (g < -0.05 && c.tipo !== 'raizes') nota(`arvore dentro de ${c.tipo}`, `${q} entra ${(-g).toFixed(2)} raio ${c.raio.toFixed(2)}`); }
      }
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i], mx = (c.ax + c.bx) / 2, mz = (c.az + c.bz) / 2; if (!dentro(mx, mz)) continue;
        if (c.tipo === 'pedra' && nome[0] === 'm' && nome !== 'mata') { const w = caminhoEm(mx, mz, s, LONGE_DO_RELEVO); if (w.beira + c.raio < -0.6) nota('pedra na trilha', `s${s} (${mx.toFixed(1)},${mz.toFixed(1)}) beira ${w.beira.toFixed(2)} raio ${c.raio.toFixed(2)}`); }
        if (c.tipo === 'tronco') for (let j = 0; j < cols.length; j++) { const e = cols[j]; if (j === i || (e.tipo === 'tronco' && j < i)) continue; let m = Infinity; for (let t = 0; t <= 1; t += 0.05) m = Math.min(m, seg(c.ax + (c.bx - c.ax) * t, c.az + (c.bz - c.az) * t, e)); if (m < 0.6 * Math.max(c.raio, e.raio)) nota(`tronco atravessa ${e.tipo}`, `s${s} ${nome} (${mx.toFixed(1)},${mz.toFixed(1)}) × (${e.ax.toFixed(1)},${e.az.toFixed(1)}) raio ${e.raio.toFixed(2)}`); }
      }
    }
  }
  console.log(`janelas ${jan} árvores ${arv} sólidos ${sol}\n` + [...cont].map(([k, l]) => `${k}: ${l.length}\n   ${l.slice(0, 8).join('\n   ')}`).join('\n'));
  expect(jan).toBeGreaterThan(0);
}, 3600_000);
