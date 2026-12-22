// Mesmo lugar, mesma câmera, antes e depois da troca de janela: a cor média de blocos de 16 px muda? Controle: duas fotos sem troca, com o mesmo tempo entre elas.
import { base } from '../sombra_recorte/base.mjs';
import { writeFileSync } from 'node:fs';
const t0 = Date.now(), j = await base({ semente: +(process.argv[2] ?? 42), largura: 300, altura: 480 });
await j.ev(() => { const g = __GALAPAGO__; g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado'; relogio(false);
  window.anda = (dx) => { const c = g.mundo.celulaDe(g.corpo.pos); for (let k = 0; k < 16; k++) for (const s of [1, -1]) { const p = { x: c.x + dx, y: c.y + s * k }; if (g.mundo.andavel(p, 'superficie')) { g.corpo.pos = g.mundo.centro(p); g.corpo.vel && (g.corpo.vel.x = g.corpo.vel.y = 0); return p; } } };
  window.mundoPos = () => { const o = g.origem, c = g.corpo.pos; return [o.x + c.x / 32, o.y + c.y / 32]; };
  window.vaiMundo = ([x, z]) => { g.corpo.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; };
  window.url = (f) => { const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; const d = c.getContext('2d'), im = d.createImageData(f.w, f.h); for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const i = ((f.h - 1 - y) * f.w + x) * 4, o = (y * f.w + x) * 4; for (let k = 0; k < 3; k++) im.data[o + k] = 255 * Math.pow(f.b[i + k] / 255, 1 / 2.2); im.data[o + 3] = 255; } d.putImageData(im, 0, 0); return c.toDataURL(); };
  window.blocos = (a, b, L = 16) => { let pior = 0, em = '', n = 0, tot = 0; for (let y = 0; y + L <= a.h; y += L) for (let x = 0; x + L <= a.w; x += L) { let d = [0, 0, 0]; for (let v = 0; v < L; v++) for (let u = 0; u < L; u++) { const i = ((y + v) * a.w + x + u) * 4; for (let k = 0; k < 3; k++) d[k] += a.b[i + k] - b.b[i + k]; } const m = Math.max(...d.map(q => Math.abs(q) / L / L)); tot++; if (m > 6) n++; if (m > pior) { pior = +m.toFixed(1); em = x + ',' + (a.h - y - L); } } return { blocos: tot, mudaram: n, pior, em, tam: a.w + 'x' + a.h }; };
});
const esp = async (n) => { for (let i = 0; i < n; i++) { await j.passar(300, 30); await new Promise(r => setTimeout(r, 60)); } };
const l = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0), ...a);
await j.ev(() => anda(9)); await esp(8);
const P = await j.ev(() => mundoPos());
await j.ev(() => { window.F0 = foto(); }); l('foto 0', await j.ev(() => __GALAPAGO__.janela.origem.join()), P);
await esp(10); await j.ev((P) => vaiMundo(P), P); await esp(4);
await j.ev(() => { window.F1 = foto(); }); l('CONTROLE sem troca', JSON.stringify(await j.ev(() => blocos(F0, F1))));
let o = await j.ev(() => __GALAPAGO__.janela.origem.join()), n = o;
for (let d = 6; n === o && d < 30; d += 4) { await j.ev(([d, P]) => { vaiMundo(P); anda(d); }, [d, P]); await esp(5); n = await j.ev(() => __GALAPAGO__.janela.origem.join()); }
await j.ev((P) => vaiMundo(P), P); await esp(10); await j.ev((P) => vaiMundo(P), P); await esp(2);
await j.ev(() => { window.F2 = foto(); }); l('APOS TROCA', o, '->', n, await j.ev(() => __GALAPAGO__.janela.origem.join()), JSON.stringify(await j.ev(() => blocos(F1, F2))));
for (const k of ['F1', 'F2']) writeFileSync(new URL(`troca_${k}.png`, import.meta.url), Buffer.from((await j.ev((k) => url(window[k]), k)).split(',')[1], 'base64'));
console.log(j.erros); await j.fechar(); process.exit(0);
