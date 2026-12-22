// servidor estático leve do web/dist (o vite preview não sobe a tempo com a máquina cheia)
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const raiz = new URL('../../web/dist/', import.meta.url).pathname;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ktx2': 'application/octet-stream' };
export const servir = () => new Promise((ok) => {
  const s = http.createServer(async (q, r) => {
    let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^\/Projeto-Galapago/, ''); if (p === '/' || p === '') p = '/index.html';
    try { const b = await readFile(join(raiz, p)); r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
  });
  s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/`));
});
