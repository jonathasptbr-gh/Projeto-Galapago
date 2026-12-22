// Servidor estático do web/dist dentro do próprio processo (o `vite preview` só aceita um por projeto).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, extname, normalize } from 'node:path';
import { abrir as abrirJogo } from '../jogo.mjs';
const raiz = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
export async function abrir(o = {}) {
  const s = createServer(async (q, r) => {
    const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
    try { let b = await readFile(join(raiz, p.endsWith('/') ? p + 'index.html' : p)); if (o.injetar && p.endsWith('/')) b = b.toString().replace('<head>', () => `<head><script>${o.injetar}</script>`); r.writeHead(200, { 'content-type': T[extname(p)] ?? (p.endsWith('/') ? 'text/html' : 'application/octet-stream') }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return abrirJogo({ ...o, base: `http://127.0.0.1:${s.address().port}/` });
}
