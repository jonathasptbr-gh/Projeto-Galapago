// Servidor estático próprio do web/dist (o vite preview trava em um só processo por projeto).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrir as abrir0 } from '../jogo.mjs';
const dist = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json' };
let base;
async function servir() {
  if (base) return base;
  const s = createServer(async (q, r) => {
    try {
      let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p === '/' ) p = '/index.html';
      const b = await readFile(join(dist, p)); r.writeHead(200, { 'content-type': T[extname(p)] ?? 'application/octet-stream' }); r.end(b);
    } catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); s.unref();
  return (base = `http://127.0.0.1:${s.address().port}/`);
}
export async function abrir(o = {}) {
  const j = await abrir0({ ...o, base: await servir() });
  // jogo com tempo real entre os quadros, para o Worker responder
  j.jogar = async (ms, dt = 1000 / 60) => { for (let t = 0; t < ms; t += 100) { await j.passar(100, dt); await new Promise((r) => setTimeout(r, 15)); } };
  j.assentar = async () => { for (let k = 0; k < 150; k++) { await j.passar(50); await new Promise((r) => setTimeout(r, 40)); if (await j.ev(() => window.__GALAPAGO__.cenaJanela.refeitosPendentes === 0)) return k; } return -1; };
  // põe a criatura num ponto de MUNDO olhando para (dx, dz)
  j.por = (x, z, dx = 1, dz = 0) => j.ev(([x, z, dx, dz]) => { const g = window.__GALAPAGO__, c = g.corpo; c.pos = { x: (x - g.origem.x) * 32, y: (z - g.origem.y) * 32 }; const l = Math.hypot(dx, dz); c.olhar = { x: dx / l, y: dz / l }; }, [x, z, dx, dz]);
  return j;
}
