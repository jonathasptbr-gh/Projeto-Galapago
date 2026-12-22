import { abrir } from './abrir.mjs';
for (const sem of process.argv[2].split(',').map(Number)) { const j = await abrir({ semente: sem }); await j.passar(500);
 for (let v = 0; v < 2; v++) { const r = await j.ev(async (modo) => {
  const g = window.__GALAPAGO__, c = g.corpo, q = window.__caca.quadro; const b = document.getElementById('testePonte'); c.cancelarRota(); b.click(); await new Promise(r=>setTimeout(r,300)); for (let i=0;i<4;i++) q(16.67);
  const tr = []; let ya = null; const pul=[]; if (modo) c.comandar({acao:'segurar'}, g.mundo, []);
  for (let k = 0; k < 600 && (c.emRota()||k<30); k++) { q(1000 / 60); const p = [c.pos.x / 32 + g.origem.x, c.pos.y / 32 + g.origem.y], y = g.world.wolf.root.position.y; const dy = ya === null ? 0 : y - ya; ya = y; if (Math.abs(dy) > .06) pul.push([k, dy.toFixed(2), c.noAr() ? 'ar' : 'chao', 'z' + (c.z / 32).toFixed(2), 'prof' + g.profundidadeAgua(...p).toFixed(2), p.map((v) => v.toFixed(1)).join()].join(' ')); if (k % 40 === 0) await new Promise((r) => setTimeout(r, 0)); }
  return { b: b.textContent, pul };
 }, v); console.log(sem, v ? 'correndo':'trote', r.b); console.log(r.pul.join('\n')); } await j.fechar(); }
process.exit(0);
