// Servidor estático mínimo do web/dist neste processo (o vite preview demora com a máquina cheia).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
const raiz = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png' };
export async function servir() {
  const s = createServer(async (q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p === '/') p = '/index.html';
    if (p.includes('..')) { r.writeHead(400).end(); return; }
    try { const b = await readFile(raiz + p.slice(1)); r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream' }).end(b); }
    catch { r.writeHead(404).end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${s.address().port}/`;
}
