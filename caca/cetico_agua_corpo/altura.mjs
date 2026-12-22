// ÁGUA por gesto real: traço para dentro da água, dedo segura (sprint), solta no meio. args: semente hab(0/1) modo(solta|estamina)
import { abrir } from '../agua_corpo/abrir.mjs';
const sem = Number(process.argv[2]), hab = process.argv[3] === '1', modo = process.argv[4] ?? 'solta';
const j = await abrir({ semente: sem, largura: 400, altura: 860, pref: { 'galapago-camera-auto': '0', ...(hab ? { 'galapago-hab-agua': '1' } : {}) } }); await j.passar(300);
if (sem !== 42) { await j.ev(() => document.getElementById('testeNadaLago').click()); await j.passar(200); await j.ev(() => window.__GALAPAGO__.corpo.cancelarRota()); }
const T0 = Date.now(); let feitos = 0;
for (let v = 0; v < 12 && feitos < 4 && Date.now() - T0 < 100000; v++) {
  const ok = await j.ev(async (v) => { const g = window.__GALAPAGO__, c = g.corpo, o = g.origem, L = g.janela.largura; let s = 31 + v * 977; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let k = 0; k < 20000; k++) { const x = o.x + 12 + rnd() * (L - 24), z = o.y + 12 + rnd() * (L - 24), a = rnd() * 6.283; const pr = (d) => g.profundidadeAgua(x + Math.cos(a) * d, z + Math.sin(a) * d); if (pr(0) > 0 || pr(4) < .25 || pr(5) < .28 || pr(6) < .28 || pr(7) < .28) continue;
      c.cancelarRota(); c.pos = { x: (x - o.x) * 32, y: (z - o.y) * 32 }; c.olhar = { x: Math.cos(a), y: Math.sin(a) }; g.rig.yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); for (let i = 0; i < 6; i++) window.__caca.quadro(50); window.__y = null; window.__log = []; return true; } return false; }, v);
  if (!ok) continue; feitos++;
  const q = (n) => j.ev(async (n) => { const g = window.__GALAPAGO__, c = g.corpo; for (let i = 0; i < n; i++) { const ar = c.noAr(); window.__caca.quadro(1000 / 60); const y = g.world.wolf.root.position.y; if (window.__y !== null && !ar && !c.noAr()) window.__log.push([+(y - window.__y).toFixed(3), +g.profundidadeAgua(c.pos.x / 32 + g.origem.x, c.pos.y / 32 + g.origem.y).toFixed(2), c.correndo(), +c.energia.toFixed(2)]); window.__y = y; } return { d: g.profundidadeAgua(c.pos.x / 32 + g.origem.x, c.pos.y / 32 + g.origem.y), corre: c.correndo(), rota: c.emRota() }; }, n);
  await j.toque('touchStart', [[200, 700, 1]]); await q(1);
  for (let i = 1; i <= 20; i++) { await j.toque('touchMove', [[200, 700 - i * 22, 1]]); await q(1); }
  await j.toque('touchEnd', []); await q(2);
  await j.toque('touchStart', [[200, 500, 2]]); let e, corr = false; const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 300; i++) { e = await q(2); corr ||= e.corre; if (!e.rota) break; if (modo === 'solta' && e.corre && e.d > .28) break; if (modo !== 'solta' && corr && !e.corre) break; if (!corr) await dorme(5); }
  await j.toque('touchEnd', []); await q(40);
  const log = await j.ev(() => window.__log); const p = log.reduce((a, b) => (Math.abs(b[0]) > Math.abs(a[0]) ? b : a), [0]);
  console.log('sem', sem, 'ÁGUA', hab, modo, 'correu', corr, 'maior dy num quadro [dy, prof, sprint, energia]', JSON.stringify(p));
}
console.log(j.erros); await j.fechar(); process.exit(0);
