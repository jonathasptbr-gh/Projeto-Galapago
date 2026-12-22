// Serve web/dist num servidor próprio (o vite preview tem trava de um por projeto) e abre o jogo da bancada.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { abrir as abrirJogo } from '../jogo.mjs';
const raiz = new URL('../../web/dist/', import.meta.url).pathname;
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
export async function abrir(o = {}) {
  const s = createServer(async (q, r) => {
    let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(raiz, p)); r.writeHead(200, { 'content-type': tipos[extname(p)] ?? 'application/octet-stream' }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return abrirJogo({ ...o, base: `http://127.0.0.1:${s.address().port}/` });
}
