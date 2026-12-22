// Custo do quadro (CPU, sem desenho) antes do fogo, com N focos acesos e depois, só com a marca da queimada.
import { abrir } from '../jogo.mjs';
const N = +(process.argv[2] ?? 6);
const j = await abrir({ semente: 42 });
await j.ev(() => {
  const g = window.__GALAPAGO__;
  g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 12 }); g.clima.forcar('limpo');
  const real = () => new Event('x').timeStamp;
  window.medir = async (n, dt = 1000 / 60) => {
    const t = [];
    for (let k = 0; k < n; k++) { const a = real(); window.__caca.quadro(dt); t.push(real() - a); if (k % 8 === 0) await new Promise((r) => setTimeout(r, 0)); }
    const s = [...t].sort((a, b) => a - b), q = (p) => +s[Math.floor(p * (s.length - 1))].toFixed(2);
    return { media: +(t.reduce((a, b) => a + b, 0) / n).toFixed(2), p50: q(.5), p90: q(.9), p95: q(.95), p99: q(.99), max: q(1) };
  };
});
await j.passar(2000);
await j.ev(() => window.medir(200));
console.log('antes', await j.ev(() => window.medir(600)));
const nac = await j.ev((N) => {
  const g = window.__GALAPAGO__, f = g.fogo; let n = 0;
  const vs = g.vegetacao.arvores.map((v) => ({ x: Math.floor(v.x) - f.origem[0], y: Math.floor(v.z) - f.origem[1] })).filter((c) => f.dentro(c)).sort((a, b) => Math.hypot(a.x - 40, a.y - 40) - Math.hypot(b.x - 40, b.y - 40));
  for (let k = 0; k < vs.length && n < N; k += 4) if (f.acender(vs[k])) n++;
  let malhas = 0, objs = 0; g.scene.traverse((o) => { objs++; if (o.isInstancedMesh && o.name.startsWith('flora:')) malhas++; });
  return { focos: n, arvores: vs.length, malhas, objs };
}, N);
console.log(nac);
for (let k = 0; k < 4; k++) console.log('queimando', await j.ev(() => window.medir(600)), await j.ev(() => ({ q: window.__GALAPAGO__.fogo.queimando(), at: window.__GALAPAGO__.fogo.nAtivos })));
console.log('erros', j.erros); await j.fechar(); process.exit(0);
