// Troncos caídos: quem é ponte agora (ponteDeCaidas) x a marca do colisor, no seco e na cheia.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const base = await servir();
const sem = +(process.argv[2] ?? 42);
const j = await abrir({ base, semente: sem });
const est = () => j.ev(() => {
  const g = window.__GALAPAGO__, a = g.agua, o = g.origem;
  const cru = (x, z) => { const i = Math.floor(z - o.y) * a.largura + Math.floor(x - o.x); return x < o.x || z < o.y || x >= o.x + a.largura || z >= o.y + a.altura ? 0 : a.agua[i]; };
  return g.cenaJanela.caidas().map((f) => { const p = [.3, .5, .7].map((t) => cru(f.x0 + (f.x1 - f.x0) * t, f.z0 + (f.z1 - f.z0) * t)); return { x: +f.x0.toFixed(1), z: +f.z0.toFixed(1), x1: +f.x1.toFixed(1), z1: +f.z1.toFixed(1), y0: +f.y0.toFixed(2), r: +f.raio.toFixed(2), prof: p.map((v) => +v.toFixed(3)), molhado: p.some((v) => v > 0.05) }; });
});
const a = await est();
await j.ev(() => window.__GALAPAGO__.simularChuva(0.95, 240));
const b = await est();
console.log('semente', sem, 'troncos', a.length, 'rios', await j.ev(() => [window.__GALAPAGO__.agua.rios.size, window.__GALAPAGO__.agua.cheia]));
a.forEach((t, i) => { if (t.molhado !== b[i].molhado) console.log('MUDA', JSON.stringify(t), '->', b[i].prof); });
console.log('molhados seco', a.filter((t) => t.molhado).length, 'cheia', b.filter((t) => t.molhado).length);
await j.fechar(); process.exit(0);
