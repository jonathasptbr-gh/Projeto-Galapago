// AGD5: outros troncos (semente 7), traço por DEDO ao longo; mesma sequência com cheia x seco.
import { comecar } from '../cetico_janela/apoio.mjs';
const cheia = process.argv[2] === 'cheia', idx = +(process.argv[3] ?? 0);
const j = await comecar({ semente: 7, pref: { 'galapago-camera-auto': '0' } }); await j.andar(20);
const prep = await j.ev(async ([cheia, idx]) => { const g = window.__GALAPAGO__, k = window.__k;
  const cru = (x, z) => { const a = g.agua, o = g.origem; return a.agua[Math.floor(z - o.y) * a.largura + Math.floor(x - o.x)]; };
  const F = g.cenaJanela.caidas().map((f) => ({ x0: f.x0, z0: f.z0, x1: f.x1, z1: f.z1, topo: (f.y0 + f.y1) / 2 + f.raio, r: f.raio })), pr = (f) => [.3, .5, .7].map((t) => cru(f.x0 + (f.x1 - f.x0) * t, f.z0 + (f.z1 - f.z0) * t));
  const seco = F.map(pr); g.simularChuva(.95, 240); const mol = F.map(pr);
  const C = F.filter((f, i) => !seco[i].some((v) => v > .05) && mol[i].some((v) => v > .05) && Math.hypot(f.x1 - f.x0, f.z1 - f.z0) > 2.5); const f = C[idx]; if (!f) return { n: C.length };
  const c = [(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2]; if (!cheia) g.simularChuva(0, 420);
  k.por(c[0] + 36, c[1] + 3); await k.andar(200, 16); const o2 = k.st().o.join(); k.por(c[0] + 2, c[1] + 2); await k.andar(200, 14); const o3 = k.st().o.join();
  const antes = [.3, .5, .7].map((t) => cru(f.x0 + (f.x1 - f.x0) * t, f.z0 + (f.z1 - f.z0) * t)); if (cheia) g.simularChuva(0, 420);
  const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), d = [(f.x1 - f.x0) / L, (f.z1 - f.z0) / L]; k.por(f.x0 - d[0] * 2, f.z0 - d[1] * 2); g.corpo.olhar = { x: d[0], y: d[1] }; k.virar(f.x1, f.z1); await k.andar(60, 4); k.por(f.x0 - d[0] * 2, f.z0 - d[1] * 2); await k.andar(20, 2); k.virar(f.x1, f.z1); await k.andar(2, 1); k.ev.length = 0;
  const T = []; for (let s = -2; s <= L + 1.5; s += .4) T.push(k.tela(f.x0 + d[0] * s, f.z0 + d[1] * s).map(Math.round)); window.__f = { f, L, d };
  return { n: C.length, f, L, o2, o3, antes, agora: [.3, .5, .7].map((t) => cru(f.x0 + (f.x1 - f.x0) * t, f.z0 + (f.z1 - f.z0) * t)), T }; }, [cheia, idx]);
console.log(cheia ? 'CHEIA na troca' : 'SECO na troca', JSON.stringify(prep)); if (!prep.f) { await j.fechar(); process.exit(0); }
await j.toque('touchStart', [[...prep.T[0], 1]]); for (const p of prep.T.slice(1)) { await j.toque('touchMove', [[...p, 1]]); await j.andar(1, 1); } await j.soltar();
console.log(JSON.stringify(await j.ev(async () => { const g = window.__GALAPAGO__, k = window.__k, { f, L, d } = window.__f; let dentro = 0, sobre = 0; const tr = [];
  for (let q = 0; q < 400; q++) { await k.andar(1, 1); const e = k.eu(), px = e.x - f.x0, pz = e.z - f.z0, s = px * d[0] + pz * d[1], lado = Math.abs(px * d[1] - pz * d[0]), y = g.world.wolf.root.position.y; if (s > .3 && s < L - .3 && lado < f.r) { sobre++; if (!g.corpo.noAr() && y < f.topo - .1) dentro++; } if (q % 20 === 0) tr.push([+s.toFixed(1), +lado.toFixed(2), +y.toFixed(2)]); }
  return { 'quadros sobre o eixo': sobre, 'desses no CHÃO dentro da madeira': dentro, tr, ev: k.ev.map((e) => e.join(' ')) }; })));
await j.fechar(); process.exit(0);
