// Servidor estático do web/dist dentro do próprio script (morre com ele): o vite preview só aceita um por projeto.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.glb': 'model/gltf-binary' };
export const servir = () => new Promise((ok) => {
  const s = createServer(async (q, r) => {
    let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(raiz, p)); r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
  });
  s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/`));
});
