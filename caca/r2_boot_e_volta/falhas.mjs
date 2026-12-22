// uso: node falhas.mjs <arquivo|worker404|workermudo|workermorre> ; abre com essa falha e anda por trocas de janela
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path';
import { abrir as a } from '../jogo.mjs'; import { est, curto } from './apoio.mjs';
const caso = process.argv[2], raiz = new URL('../../web/dist/', import.meta.url).pathname, andar = process.argv[3] !== 'nao';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const s = http.createServer(async (q, r) => {
  let p = new URL(q.url, 'http://x').pathname.replace(/^\/Projeto-Galapago/, ''); if (p === '/') p = '/index.html';
  if (p === '/sw.js') { r.writeHead(404); return r.end(); }
  if (p.includes(caso) || (caso === 'worker404' && p.includes('prefetch_worker'))) { r.writeHead(404); return r.end(); }
  try { let b = await readFile(join(raiz, p)); r.setHeader('content-type', T[extname(p)] ?? 'application/octet-stream');
    if (p.includes('prefetch_worker') && caso.startsWith('worker')) b = Buffer.concat([b, Buffer.from(`;{let n=0;const h=self.onmessage;self.onmessage=(e)=>{if('origemX' in e.data&&++n>(${caso==='workerboot'?0:1})){${caso === 'workermudo' ? 'return' : "throw new Error('morri')"}}h(e)}}`)]);
    r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
const t0 = Date.now();
const j = await a({ base: `http://127.0.0.1:${s.address().port}/`, semente: 42 }).catch((e) => { console.log('NÃO ABRIU', String(e).slice(0, 200)); process.exit(1); });
console.log(caso, 'boot', Date.now() - t0, 'ms');
const cena = () => j.ev(() => { let n = 0, t = 0; const g = window.__GALAPAGO__; g.scene.traverse((o) => { if (o.isInstancedMesh && o.visible) { n++; t += o.count; } }); let vis = 0; g.cenaJanela.grupoChunks?.children.forEach((c) => { if (c.visible) vis++; }); return { malhas: n, inst: t, chunks: g.cenaJanela.grupoChunks?.children.length }; });
console.log(curto(await est(j)), await cena());
if (andar) {
  for (let v = 0; v < +(process.env.V ?? 5); v++) {
    await j.toque('touchStart', [[120, 240, 1]]); for (let k = 1; k <= 10; k++) { await j.toque('touchMove', [[120, 240 - k * 20, 1]]); await j.passar(33); } await j.toque('touchEnd', []);
    const w = Date.now(); await j.passar(6000, 33); await new Promise((r) => setTimeout(r, 300)); await j.passar(500, 33);
    console.log('trecho', v, 'parede', Date.now() - w, curto(await est(j)), JSON.stringify(await cena()));
  }
  await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); await j.passar(6000, 33);
  console.log('cratera', curto(await est(j)));
}
console.log('tela por cima:', await j.ev(() => { const e = document.getElementById('loading'); return [e.className, e.textContent, document.elementFromPoint(120, 240)?.id]; }));
console.log('erros', [...new Set(j.erros.map((e) => e.slice(0, 200)))]); await j.fechar(); process.exit(0);
