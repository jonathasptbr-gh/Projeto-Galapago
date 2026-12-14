import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Fixture pequena, sem WebGL: testa o SW REAL (C-L4, cache por conteúdo) com
// manifests iguais aos do build. O smoke separado testa o jogo real.
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

function versao(nome, { flora, app }) {
  const arquivos = {
    ['assets/app-' + app + '.js']: ['text/javascript', `const versao = '${nome}';`],
    'data/flora.json': ['application/json', JSON.stringify({ flora })],
    'data/flora_t3.json': ['application/json', JSON.stringify({ t3: 'copa', pad: 'x'.repeat(4000) })],
    'models/Lobo.glb': ['application/octet-stream', 'modelo-lobo-' + 'y'.repeat(2000)],
  };
  const h = Object.fromEntries(Object.entries(arquivos).map(([k, [, corpo]]) => [k, hash(corpo)]));
  arquivos['index.html'] = ['text/html', `<!doctype html><title>${nome}</title><p id="versao">${nome}</p>` +
    `<script>window.H=${JSON.stringify(h)};window.dado=(c)=>fetch('./'+c+'?v='+H[c]);` +
    `navigator.serviceWorker.register('./sw.js').catch(()=>{});</script><script src="./assets/app-${app}.js"></script>`];
  h['index.html'] = hash(arquivos['index.html'][1]);
  return { nome, arquivos, h };
}

test('PWA: instala, atualiza só o que mudou, não mistura versões e abre offline sob subpasta', async ({ browser }) => {
  const modelo = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const A = versao('A', { flora: 1, app: 'aaa' });
  const B = versao('B', { flora: 2, app: 'bbb' });
  let atual = A;
  const pedidos = [];
  const sw = (v) => modelo.replace('__GALAPAGO_BUILD__', v.nome)
    .replace('__GALAPAGO_PRECACHE__', JSON.stringify(v.h))
    .replace('__GALAPAGO_SOB_DEMANDA__', JSON.stringify(['data/flora_t3.json']));
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://fixture');
    let p = url.pathname.replace(/^\/pwa\//, '');
    if (p === '') p = 'index.html';
    res.setHeader('Cache-Control', 'no-store');
    if (p === 'sw.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(sw(atual)); return; }
    if (p === 'prep.html') {
      // A versão anterior do SW guardava cada arquivo sem `?v`, num cache por build.
      res.setHeader('Content-Type', 'text/html');
      res.end(`<script>caches.open('galapago-web-velho').then(c=>c.put(new URL('./models/Lobo.glb',location).href,new Response(${JSON.stringify(A.arquivos['models/Lobo.glb'][1])}))).then(()=>{document.title='pronto'})</script>`);
      return;
    }
    // Um bundle que não é desta versão não existe no servidor (como no Pages).
    const asset = atual.arquivos[p];
    if (!asset) { res.writeHead(404).end('não encontrado'); return; }
    pedidos.push({ p, bytes: Buffer.byteLength(asset[1]) });
    res.setHeader('Content-Type', asset[0]);
    res.end(asset[1]);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origem = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext();
  const caminhos = () => pedidos.splice(0).map((x) => x.p).sort();
  try {
    let page = await context.newPage();
    await page.goto(origem + '/pwa/prep.html');
    await expect(page).toHaveTitle('pronto');
    await page.evaluate(async () => { await caches.open('outro-projeto'); });
    await page.goto(origem + '/pwa/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    // Instalação: os obrigatórios uma vez; o lobo veio do cache antigo (mesmo
    // hash) e a copa T3 (sob demanda) não foi baixada.
    expect(caminhos()).toEqual(['assets/app-aaa.js', 'assets/app-aaa.js', 'data/flora.json', 'index.html', 'index.html']);
    expect(await page.evaluate(() => dado('data/flora.json').then((r) => r.json()))).toEqual({ flora: 1 });
    expect(caminhos()).toEqual([]);
    // Sob demanda: a primeira vez vem da rede e fica guardada.
    expect((await page.evaluate(() => dado('data/flora_t3.json').then((r) => r.json()))).t3).toBe('copa');
    expect(await page.evaluate(() => dado('data/flora_t3.json').then((r) => r.json().then(() => 'ok')))).toBe('ok');
    expect(caminhos()).toEqual(['data/flora_t3.json']);

    await page.evaluate(() => localStorage.setItem('galapago-teste-save', 'A'));
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#versao')).toHaveText('A');
    expect(await page.evaluate(() => fetch('./models/Lobo.glb').then((r) => r.text()))).toContain('modelo-lobo');
    expect(await page.evaluate(() => fetch('./assets/app-aaa.js').then((r) => r.text()))).toContain("'A'");
    await context.setOffline(false);

    // Deploy B: mudam o código e a flora; o lobo e a copa T3 não.
    atual = B;
    pedidos.length = 0;
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe('installed');
    // Só o que mudou desce: index, o bundle novo e a flora. O lobo e a T3 ficam.
    expect(caminhos()).toEqual(['assets/app-bbb.js', 'data/flora.json', 'index.html']);
    // A aba A continua recebendo os dados DA VERSÃO A (nada de misturar).
    expect(await page.evaluate(() => dado('data/flora.json').then((r) => r.json()))).toEqual({ flora: 1 });
    expect(caminhos()).toEqual([]);
    await page.close();

    page = await context.newPage();
    await page.goto(origem + '/pwa/');
    await expect(page.locator('#versao')).toHaveText('B');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain('galapago-web-velho');
    expect(await page.evaluate(() => caches.keys())).toEqual(expect.arrayContaining(['galapago-web-arquivos', 'outro-projeto']));
    // A versão A saiu do cache; a T3 (mesmo hash) ficou.
    const chaves = await page.evaluate(async () => (await (await caches.open('galapago-web-arquivos')).keys()).map((r) => new URL(r.url).pathname + new URL(r.url).search));
    expect(chaves.some((c) => c.includes('app-aaa'))).toBe(false);
    expect(chaves).toEqual(expect.arrayContaining([`/pwa/data/flora_t3.json?v=${B.h['data/flora_t3.json']}`, `/pwa/data/flora.json?v=${B.h['data/flora.json']}`]));
    pedidos.length = 0;
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#versao')).toHaveText('B');
    expect(await page.evaluate(() => dado('data/flora.json').then((r) => r.json()))).toEqual({ flora: 2 });
    expect((await page.evaluate(() => dado('data/flora_t3.json').then((r) => r.json()))).t3).toBe('copa');
    expect(await page.evaluate(() => fetch('./assets/app-bbb.js').then((r) => r.text()))).toContain("'B'");
    // O save (localStorage) é da página, não do SW: atravessa a troca de versão.
    expect(await page.evaluate(() => localStorage.getItem('galapago-teste-save'))).toBe('A');
    await context.setOffline(false);
  } finally {
    await context.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
