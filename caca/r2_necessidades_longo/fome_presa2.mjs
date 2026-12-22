// Fome zerada ao lado de um fruto que ela não alcança: 90 s de traços reais para longe dele. ESPERADO: enquanto "desistiu e evita o ponto", obedece. CONTROLE: a mesma coisa saciada.
import { abrir } from '../cetico_vida/ap.mjs';
const j = await abrir({ semente: 42, largura: 240, altura: 480, pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => { const g = window.__GALAPAGO__; g.tempo.segundos = 63 * 86400 + 9 * 3600; window.S = () => { const r = JSON.parse(g.registro()); return r.sobrevivencia ?? r.jogo.sobrevivencia; }; }); await j.passar(500);
for (const p of [[250, 25], [280, 40], [305.4, 56.7]]) { await j.ev(([x, z]) => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx; g.corpo.cancelarRota(); g.corpo.pos = { x: (x - g.origem.x) * px, y: (z - g.origem.y) * px }; }, p); await j.passar(4000, 50); }
const por = () => j.ev(() => { const g = window.__GALAPAGO__, px = g.mundo.celulaPx; g.corpo.cancelarRota(); g.corpo.pos = { x: (305.4 - g.origem.x) * px, y: (56.7 - g.origem.y) * px }; });
for (const caso of ['saciada', 'fome 0']) {
  await por(); await j.ev(() => document.getElementById('reporNecessidades').click());
  if (caso !== 'saciada') await j.ev(() => document.getElementById('zerarTrecho').click());
  await j.passar(caso === 'saciada' ? 1000 : 14000, 50);
  let n = 0, ob = 0, idas = 0, ev = [], dist = [];
  for (let k = 0; k < 30; k++) {
    const e = await j.ev((c) => { const g = window.__GALAPAGO__, s = window.S(), px = g.mundo.celulaPx, p = [g.origem.x + g.corpo.pos.x / px, g.origem.y + g.corpo.pos.y / px], a = s.instintoAlvo ?? { x: 303.64, z: 54.53 }, c3 = g.rig.camera, v = g.world.wolf.root.position, f = (x, z) => { const q = v.clone(); q.x = x; q.z = z; q.project(c3); return [(q.x + 1) * innerWidth / 2, (1 - q.y) * innerHeight / 2]; }, L = Math.hypot(p[0] - a.x, p[1] - a.z), A = f(...p), B = f(p[0] + (p[0] - a.x) / L * 3, p[1] + (p[1] - a.z) / L * 3); return { A, B, L, ida: !!s.ida, alvo: s.instintoAlvo, fr: s.instinto, vida: s.vida, fome: s.fome, morta: s.morta, comeu: s.comeu, p }; });
    if (e.morta) { ev.push('MORREU'); break; } if (e.ida) idas++; dist.push(+e.L.toFixed(1));
    if (k % 10 === 0) ev.push(JSON.stringify({ alvo: e.alvo, L: +e.L.toFixed(2), forca: e.fr, vida: e.vida, fome: e.fome, ida: e.ida, comeu: e.comeu }));
    if (e.L > 14.5) { ev.push('livre'); break; }
    const l = Math.hypot(e.B[0] - e.A[0], e.B[1] - e.A[1]), ux = (e.B[0] - e.A[0]) / l * 80, uy = (e.B[1] - e.A[1]) / l * 80;
    await j.toque('touchStart', [[e.A[0], e.A[1], 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[e.A[0] + ux * q / 6, e.A[1] + uy * q / 6, 1]]); await j.passar(17); } await j.toque('touchEnd', []); await j.passar(60);
    n++; if (await j.ev(() => window.__GALAPAGO__.corpo.emRota() && !window.S().ida)) ob++;
    await j.passar(2800, 50);
  }
  console.log(caso, '| traços para longe', n, 'obedecidos', ob, '| em ida sozinha', idas, '| distância do fruto', dist.join(' ')); for (const x of ev) console.log('   ', x);
}
console.log('erros', j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
