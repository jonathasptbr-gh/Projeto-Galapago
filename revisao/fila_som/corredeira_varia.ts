// R30: o volume da corredeira no mesmo lugar, conforme a chegada, e andando pela margem (rio real, semente 42), contra a melhor de uma grade de 0,5 u.
import { AmbienteDaArea, volumeCorredeira, type AguaQueSoa } from './src/sim/som_ambiente';
import { aguaFixaEm } from './src/sim/mapa/relevo';
import { corredeira, velocidadeCorrenteza } from './src/sim/agua_fluidez';
import { ganhoPorDistancia } from './src/sim/som';
import D from '../dados/audio.json';
const memo = new Map<string, AguaQueSoa | null>();
const em = (x: number, z: number): AguaQueSoa | null => { const k = `${x},${z}`; let v = memo.get(k); if (v === undefined) { const f = aguaFixaEm(x, z, 42); v = f ? { v: velocidadeCorrenteza(f.declive, f.tipo), branca: Math.max(corredeira(f.declive, f.tipo), f.tipo === 'rio' ? (f as { queda?: number }).queda ?? 0 : 0) } : null; memo.set(k, v); } return v; };
const melhor = (x: number, z: number): number => { let m = 0; for (let j = -44; j <= 44; j++) for (let i = -44; i <= 44; i++) { const px = Math.round(x * 2) / 2 + i / 2, pz = Math.round(z * 2) / 2 + j / 2, a = em(px, pz); if (a) m = Math.max(m, volumeCorredeira(a.branca, D.area.corredeira) * ganhoPorDistancia(Math.hypot(px - x, pz - z), D.distancia)); } return m; };
const novo = () => new AmbienteDaArea(D.area as never, D.ambiente as never, D.distancia);
const q = (a: AmbienteDaArea, x: number, z: number, dt: number) => a.quadro({ dt, x, z, luzSolar: 1, vento: 0.4, chuva: 0, neve: 0, agua: null, aguaSom: em, bichos: () => [], sorteio: () => 0.5 } as never);
for (const [x, z] of [[144, -84], [148, -82], [148, -80], [150, -76], [142, -96]]) {
  const r: string[] = []; for (const s of [3, 6, 15, 60]) { const v: number[] = []; for (let c = 0; c < 8; c++) { const a = novo(); for (let i = 0; i < 60 * (2 + c * 0.37); i++) q(a, x - 7, z, 1 / 60); for (let i = 0; i < 60 * s; i++) q(a, x, z, 1 / 60); v.push(a.corredeira.volume); } r.push(`${s} s ${Math.min(...v).toFixed(3)}–${Math.max(...v).toFixed(3)}`); }
  console.log(`(${x},${z}) melhor real ${melhor(x, z).toFixed(3)} | parada por ${r.join(' | ')}`);
}
for (const vel of [1.5, 5]) for (const [x0, z0, x1, z1] of [[139, -106, 139, -96], [144, -84, 150, -76]]) {
  const a = novo(), L = Math.hypot(x1 - x0, z1 - z0); let sobe = 0; const h: number[] = [], hm: number[] = [];
  for (let i = 0; i < 60 * 20; i++) q(a, x0, z0, 1 / 60);
  for (let t = 0; t < 40; t += 1 / 60) { let s = (t * vel) % (2 * L); if (s > L) s = 2 * L - s; const x = x0 + (x1 - x0) * s / L, z = z0 + (z1 - z0) * s / L; q(a, x, z, 1 / 60); if (Math.round(t * 60) % 60 === 0) { h.push(a.corredeira.volume); hm.push(melhor(x, z)); } }
  const db = (l: number[]) => { let n = 0; for (let i = 1; i < l.length; i++) if (Math.abs(20 * Math.log10((l[i] + 1e-3) / (l[i - 1] + 1e-3))) > 3) n++; return n; };
  console.log(`andando ${vel} m/s (${x0},${z0})↔(${x1},${z1}): saltos >3 dB/s: jogo ${db(h)}, melhor real ${db(hm)}; faixa jogo ${Math.min(...h).toFixed(2)}–${Math.max(...h).toFixed(2)}, real ${Math.min(...hm).toFixed(2)}–${Math.max(...hm).toFixed(2)}`); void sobe;
}
