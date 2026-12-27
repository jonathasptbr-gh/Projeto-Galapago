// O dedo EXATAMENTE em cima de uma fruta boa que se vê (≤ 2,2 m do chão), ela a ~2 m: o que fica marcado? E tocando no chão embaixo da fruta de 1,4–2,2 m: marca o que a boca (1,4) não alcança?
import { abrir, instalar, save, tocar } from './ap.mjs';
import { readFileSync } from 'node:fs';
const T0 = Date.now(), sem = Number(process.argv[2] ?? 42), dia = Number(process.argv[3] ?? 63), LIM = Number(process.argv[4] ?? 80) * 1000;
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { fome: .85 }, { idadeDias: 15 }, null, dia * 86400 + 9 * 3600) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; window.sm = 7; }); await j.passar(1000, 50);
// a lista de frutos bons, como em marca.mjs
await j.page.evaluate(readFileSync(new URL('./marca.mjs', import.meta.url), 'utf8').match(/await j\.ev\(\(\) => \{ const g = window\.__GALAPAGO__, px = g\.mundo\.celulaPx, P = window\.FR[\s\S]*?\}\); \}\);/)[0].replace(/^await j\.ev\(\(\) => \{/, '(() => {').replace(/\}\);$/, '})()'));
const F = ['0–0.5', '0.5–1', '1–1.4', '1.4–2.2'], R = Object.fromEntries(F.map((f) => [f, { toques: 0, certa: 0, outra: 0, nada: 0 }])), chao = { toques: 0, marcouInalcancavel: 0 };
let vez = 0;
while (Date.now() - T0 < LIM) {
  const b = vez % 4, noChao = b === 3 && vez % 8 === 7; vez++;
  const al = await j.ev((b) => { const g = window.__GALAPAGO__, m = g.mundo, px = m.celulaPx, rnd = () => (window.sm = (window.sm * 16807) % 2147483647) / 2147483647, L = [[0, .5], [.5, 1], [1, 1.4], [1.45, 2.15]][b];
    for (let k = 0; k < 6000; k++) { const f = window.FR[Math.floor(rnd() * window.FR.length)]; if (!(f[3] > L[0] && f[3] <= L[1])) continue; const a = rnd() * 6.283, X = f[0] + 2 * Math.cos(a) - g.origem.x, Z = f[2] + 2 * Math.sin(a) - g.origem.y; if (X < 18 || Z < 18 || X > 62 || Z > 62 || !m.andavel({ x: Math.floor(X), y: Math.floor(Z) }, 'superficie') || g.profundidadeAgua(X + g.origem.x, Z + g.origem.y) > .02) continue; g.corpo.cancelarRota(); g.corpo.marcar(''); g.corpo.pos = { x: X * px, y: Z * px }; g.corpo._autoEspera = 99; return f; } return null; }, b);
  if (!al) continue; await j.passar(1500, 50);
  const p = await j.ev(([x, y, z]) => { const g = window.__GALAPAGO__, v = g.world.wolf.root.position.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2]; }, noChao ? [al[0], al[1] - al[3], al[2]] : al);
  if (p[0] < 5 || p[0] > 295 || p[1] < 90 || p[1] > 590) continue;
  await j.ev(() => window.__GALAPAGO__.corpo.marcar('')); await tocar(j, p); const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId); await j.ev(() => window.__GALAPAGO__.corpo.marcar(''));
  const q = m.startsWith('comida') ? m.slice(7).split(',').map(Number) : null;
  if (noChao) { chao.toques++; if (q) { const hs = await j.ev(([x, z]) => window.FR.filter((f) => Math.hypot(f[0] - x, f[2] - z) < .03).map((f) => f[3]), q); if (hs.length && Math.min(...hs) > 1.4) chao.marcouInalcancavel++; } continue; }
  const r = R[F[b]]; r.toques++; if (!q) r.nada++; else if (Math.hypot(q[0] - al[0], q[1] - al[2]) < .3) r.certa++; else r.outra++;
}
console.log(`semente ${sem} dia ${dia}: dedo em cima da fruta, por altura dela (m do chão):`); for (const f of F) console.log('  ', f, JSON.stringify(R[f])); console.log('   dedo no chão embaixo da fruta de 1,4–2,2 m:', JSON.stringify(chao), '(ESPERADO 0: não come o que marcou)');
await j.fechar(); process.exit(0);
