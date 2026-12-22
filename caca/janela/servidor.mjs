// Servidor estático de web/dist no próprio processo (o vite preview tem trava de um por projeto).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
export function servir() {
  return new Promise((ok) => {
    const s = createServer(async (q, r) => {
      const c = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
      try { const b = await readFile(join(raiz, c === '/' ? 'index.html' : c)); r.writeHead(200, { 'content-type': T[extname(c === '/' ? '.html' : c)] ?? (c === '/' ? 'text/html' : 'application/octet-stream') }); r.end(b); }
      catch { r.writeHead(404); r.end(); }
    });
    s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/`));
  });
}
