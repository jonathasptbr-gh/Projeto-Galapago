// dist estático com regras por pedido: regra(caminho, req) -> undefined | '404' | 'corta' (cai no meio) | 'mudo' (nunca responde)
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path';
const raiz = new URL('../../web/dist/', import.meta.url).pathname;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
export const servir = (regra = () => undefined, troca = async (p, b) => b) => new Promise((ok) => {
  const s = http.createServer(async (q, r) => {
    let p = new URL(q.url, 'http://x').pathname; if (p === '/') p = '/index.html';
    const o = regra(p, q);
    if (o === '404') { r.writeHead(404); return r.end(); }
    if (o === 'mudo') return;
    try {
      const b = await troca(p, await readFile(join(raiz, p)));
      if (o === 'corta') { r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream', 'content-length': b.length }); r.write(b.subarray(0, b.length >> 1)); return setTimeout(() => q.socket.destroy(), 300); }
      r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(b);
    } catch { r.writeHead(404); r.end(); }
  });
  s.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, s }));
});
