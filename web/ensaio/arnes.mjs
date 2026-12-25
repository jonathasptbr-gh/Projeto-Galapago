/** Ensaio do reflexo da água: abre o jogo compilado sem desenhar, visita uma estação e entrega a página parada. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createRequire } from 'node:module';
import { desenhar, semDesenho } from '../e2e/sem_desenho.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const dist = new URL('../dist/', import.meta.url).pathname;
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const { estacoes } = JSON.parse(readFileSync(new URL('../../dados/mapa_testes.json', import.meta.url), 'utf8'));
/** A margem logo depois da chuva: a mesma água no chão, sem pingo. */
const depois = { ...estacoes.find((e) => e.id === 'margem'), id: 'depois', cena: { clima: 'limpo', mes: 1, hora: 15, cheia: true, poca: true } };
export const estacao = (id) => id === 'depois' ? depois : estacoes.find((e) => e.id === id);

export async function abrir(lugar, { largura = 360, altura = 780, dpr = 2, antes = null } = {}) {
  const srv = createServer(async (q, r) => {
    try {
      const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
      const b = await readFile(join(dist, p === '/' ? 'index.html' : p));
      r.writeHead(200, { 'content-type': tipos[p === '/' ? '.html' : extname(p)] ?? 'application/octet-stream' });
      r.end(b);
    } catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const nav = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await nav.newContext({ viewport: { width: largura, height: altura }, deviceScaleFactor: dpr, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /THREE\.|shader/i.test(m.text())) console.error('CONSOLE', m.text().slice(0, 1500)); });
  if (antes) await page.addInitScript(antes);
  await semDesenho(page);
  await page.goto(`http://127.0.0.1:${srv.address().port}/?ensaio=1&debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 200_000 });
  await page.evaluate((l) => window.__GALAPAGO__.mapaTestes().visitar(l), lugar);
  return { page, desenhar: (l) => desenhar(page, l), fechar: async () => { await nav.close(); srv.close(); } };
}
