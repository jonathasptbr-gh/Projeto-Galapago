// Beber: `naBeira` só olha o plano (1,2 u). Quantos pontos onde ela para têm como "beira" SÓ água num desnível que a boca não alcança?
import { it } from 'vitest';
import { campoAguaDaJanela, mundoDaJanela } from '../../src/mundo_chunks';
import terrenosJson from '../../../dados/terrenos.json';
import { inicioDoMundo } from '../../src/sim/mapa/inicio';
import { gerarJanela } from '../../src/sim/mapa/janela';
import { lugarDaMontanha } from '../../src/sim/mapa/lugares_montanha';
import { naBeira } from '../../src/sim/comer';
const SEM = (process.env.SEM ?? '42,7,1234,99').split(',').map(Number);
it.each(SEM)('semente %i', (s) => {
  const [ix, iz] = inicioDoMundo(s); const L: [string, number, number][] = [['início', ix, iz]];
  for (const n of ['pe', 'cachoeira', 'lago', 'cume'] as never[]) { try { const p = lugarDaMontanha(s, n); if (p) L.push([String(n), p.x, p.z]); } catch { /* nome que não há */ } }
  for (const [nome, cx, cz] of L) {
    const ox = Math.round((cx - 40) / 16) * 16, oz = Math.round((cz - 40) / 16) * 16, mapa = gerarJanela(ox, oz, s), m = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never), a = campoAguaDaJanela(mapa);
    const h = (x: number, z: number) => m.alturaEm({ x: (x - ox) * 32, y: (z - oz) * 32 });
    const ix2 = (x: number, z: number) => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return a.dentro(c) ? a.indice(c) : -1; };
    const prof = (x: number, z: number) => { const i = ix2(x, z); return i < 0 ? 0 : a.agua[i]; };
    let beira = 0, longe = 0, pior = 0, onde = '';
    for (let z = oz + 3; z < oz + mapa.altura - 3; z += .5) for (let x = ox + 3; x < ox + mapa.largura - 3; x += .5) {
      const p = { x: (x - ox) * 32, y: (z - oz) * 32 }; if (!m.andavel(m.celulaDe(p), 'superficie') || m.falesiaEm(p) || !naBeira(prof, x, z, 1.2)) continue; beira++;
      let min = 9; for (let k = 0; k < 8; k++) for (const r of [0, .6, 1.2]) { const X = x + Math.cos(k * Math.PI / 4) * r, Z = z + Math.sin(k * Math.PI / 4) * r, i = ix2(X, Z); if (i >= 0 && a.agua[i] > .01) min = Math.min(min, Math.abs(a.chao[i] + a.agua[i] - h(x, z))); }
      if (min > 1) longe++; if (min > pior) { pior = min; onde = `${x},${z}`; }
    }
    console.log(`semente ${s} ${nome}: ${beira} pontos de beira; ${longe} (${(100 * longe / Math.max(1, beira)).toFixed(1)} %) com toda a água a mais de 1 u de altura; pior ${pior.toFixed(1)} u em (${onde})`);
  }
}, 100_000);
