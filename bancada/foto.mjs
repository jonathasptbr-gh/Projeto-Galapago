// node foto.mjs <nome> <saida.png> <itens> <cam> [l a]  (várias por linha de stdin: saida|itens|cam|l|a)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname } from 'node:path';
const { chromium } = createRequire('/home/user/Projeto-Galapago/web/package.json')('@playwright/test');
const dir = new URL(`./dist_${process.argv[2]}/`, import.meta.url).pathname;
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream' };
const srv = createServer((q, s) => { const p = dir + (decodeURIComponent(q.url.split('?')[0]).slice(1) || 'index.html'); if (!existsSync(p)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': tipos[extname(p)] ?? 'application/octet-stream' }); s.end(readFileSync(p)); }).listen(0);
const porta = srv.address().port;
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader'] });
const linhas = readFileSync(0, 'utf8').split('\n').filter(Boolean);
await Promise.all(linhas.map(async (li) => {
  const [saida, itens, cam, l = '1200', a = '700'] = li.split('|');
  const p = await b.newPage({ viewport: { width: +l, height: +a } });
  p.on('pageerror', (e) => { console.log('ERRO', e.stack.slice(0, 500)); p.close(); }); 
  await p.goto(`http://127.0.0.1:${porta}/?${new URLSearchParams({ itens, cam, l, a })}`);
  try { await p.waitForFunction(() => window.pronto, null, { timeout: 45000 }); } catch { console.log('sem pronto', saida); }
  console.log(saida, await p.evaluate(() => window.tri)); await p.screenshot({ path: saida }); await p.close();
}));
await b.close(); srv.close();
