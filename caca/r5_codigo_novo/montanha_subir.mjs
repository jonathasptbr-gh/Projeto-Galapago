// MONTANHA: corrida até o cume no jogo de verdade; tempo de CPU por quadro, travadas, chão, água solta, chuva no alto.
import { abrir } from '../jogo.mjs';
const sem = +(process.argv[2] ?? 42), longe = process.argv[3] === 'casa', t0 = Date.now();
const j = await abrir({ semente: sem, pref: longe ? {} : { 'galapago-teste-montanha-m0': '1' } });
await j.passar(300);
if (!longe) { await j.ev(() => document.getElementById('testePeMontanha').click()); await new Promise((r) => setTimeout(r, 2500)); await j.passar(5000); await new Promise((r) => setTimeout(r, 3000)); }
const r = await j.ev(async ([longe]) => {
  const g = __GALAPAGO__, P = 32, mundoDe = () => ({ x: g.corpo.pos.x / P + g.origem.x, z: g.corpo.pos.y / P + g.origem.y });
  const a = mundoDe(), yaw = g.rig.yaw, dist = longe ? 150 : +document.getElementById('testePeMontanha').textContent.match(/A (\d+) M/)[1];
  const alvo = { x: a.x - Math.sin(yaw) * dist, z: a.z - Math.cos(yaw) * dist };
  const ts = [], tr = []; let preso = 0, max = 0, ant = mundoDe(); const lentos = []; const fim = Date.now() + 95000;
  for (let k = 0; Date.now() < fim; k++) {
    const p = mundoDe(), d = Math.hypot(alvo.x - p.x, alvo.z - p.z); if (d < 3) break;
    if (k % 30 === 0) { const pts = []; for (let q = 1; q <= 20; q++) { const f = Math.min(1, 10 / d) * q / 20; pts.push({ x: (p.x + (alvo.x - p.x) * f - g.origem.x) * P, y: (p.z + (alvo.z - p.z) * f - g.origem.y) * P }); } g.corpo.comandar({ acao: 'mover', alvo: pts[19], pontos: pts }, g.mundo, []); g.corpo.comandar({ acao: 'segurar' }, g.mundo, []); g.corpo.energia = 1; }
    const t = performance.timeOrigin, c0 = Date.now(); window.__caca.quadro(1000 / 60); const dt = Date.now() - c0; ts.push(dt); if (dt > 80) lentos.push([k, dt, p.x | 0, p.z | 0]);
    if (k % 60 === 59) { const q = mundoDe(); const v = Math.hypot(q.x - ant.x, q.z - ant.z); if (v < .3) preso++; ant = q; if (k % 300 === 299) tr.push([(k / 60) | 0, q.x | 0, q.z | 0, 'h', +g.mundo.alturaEm(g.corpo.pos).toFixed(1), 'falta', d | 0, 'v', +v.toFixed(1), g.renderer?.info?.render?.triangles].join(' ')); }
    await new Promise((r) => setTimeout(r, k % 4 ? 0 : 4));
  }
  ts.sort((x, y) => x - y); return { tr, preso, lentos: lentos.slice(0, 20), n: ts.length, p50: ts[ts.length >> 1], p95: ts[ts.length * .95 | 0], p99: ts[ts.length * .99 | 0], max: ts.at(-1), fim: mundoDe(), alvo };
}, [longe]);
console.log(JSON.stringify(r, null, 1).replace(/\n\s+(?=[-\d\]])/g, ' ')); console.log(j.erros.slice(0, 5));
await j.fechar(); process.exit(0);
