import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Fixture pequena, sem WebGL: testa o SW REAL (C-L4, cache por conteúdo) com
// manifests iguais aos do build. O smoke separado testa o jogo real.
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);

/** `t3`: o nome do arquivo da copa T3 naquela versão (o DS5 o trocou). */
function versao(nome, { flora, app, t3 = 'data/flora_t3.json' }) {
  const arquivos = {
    ['assets/app-' + app + '.js']: ['text/javascript', `const versao = '${nome}';`],
    'data/flora.json': ['application/json', JSON.stringify({ flora })],
    [t3]: ['application/json', JSON.stringify({ t3: 'copa', pad: 'x'.repeat(4000) })],
    'models/Lobo.glb': ['application/octet-stream', 'modelo-lobo-' + 'y'.repeat(2000)],
  };
  const h = Object.fromEntries(Object.entries(arquivos).map(([k, [, corpo]]) => [k, hash(corpo)]));
  arquivos['index.html'] = ['text/html', `<!doctype html><title>${nome}</title><p id="versao">${nome}</p>` +
    `<script>window.H=${JSON.stringify(h)};window.dado=(c)=>fetch('./'+c+'?v='+H[c]);` +
    `navigator.serviceWorker.register('./sw.js').catch(()=>{});</script><script src="./assets/app-${app}.js"></script>`];
  h['index.html'] = hash(arquivos['index.html'][1]);
  return { nome, arquivos, h, t3 };
}

test('PWA: instala, atualiza só o que mudou, não mistura versões e abre offline sob subpasta', async ({ browser }) => {
  const modelo = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  const A = versao('A', { flora: 1, app: 'aaa' });
  const B = versao('B', { flora: 2, app: 'bbb' });
  const C = versao('C', { flora: 2, app: 'ccc', t3: 'data/flora_t3.bin' });
  let atual = A;
  /** Como o servidor trata a página do jogo ('' = normal). */
  let pagina = '';
  const pedidos = [];
  const sw = (v) => modelo.replace('__GALAPAGO_BUILD__', v.nome)
    .replace('__GALAPAGO_PRECACHE__', JSON.stringify(v.h))
    .replace('__GALAPAGO_SOB_DEMANDA__', JSON.stringify([v.t3]));
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://fixture');
    let p = url.pathname.replace(/^\/pwa\//, '');
    if (p === '') p = 'index.html';
    res.setHeader('Cache-Control', 'no-store');
    if (pagina && url.pathname === '/pwa/') {
      if (pagina === 'lenta') res.setHeader('Content-Type', 'text/html');
      if (pagina === '404') res.writeHead(404, { 'Content-Type': 'text/html' }).end('fora do ar');
      if (pagina === 'lenta') setTimeout(() => res.end('<!doctype html><title>publicada</title>'), 6000);
      if (pagina === 'corpo parado') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.write('<!doctype html>'); }
      return;
    }
    if (p === 'sw.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(sw(atual)); return; }
    if (p === 'prep.html') {
      // Um cache de uma versão antiga do SW (um por build, sem `?v`): sai no activate.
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
    // Instalação: os obrigatórios uma vez; a copa T3 (sob demanda) não foi baixada.
    expect(caminhos()).toEqual(['assets/app-aaa.js', 'assets/app-aaa.js', 'data/flora.json', 'index.html', 'index.html', 'models/Lobo.glb']);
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

    // Deploy C: a copa T3 trocou de nome. O aparelho que a usava recebe a nova com a
    // versão, e abre sem rede com ela; a antiga sai do cache.
    atual = C;
    pedidos.length = 0;
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe('installed');
    expect(caminhos()).toEqual(['assets/app-ccc.js', 'data/flora_t3.bin', 'index.html']);
    await page.close();
    page = await context.newPage();
    await page.goto(origem + '/pwa/');
    await expect(page.locator('#versao')).toHaveText('C');
    const t3Guardada = () => page.evaluate(async () => (await (await caches.open('galapago-web-arquivos')).keys()).map((r) => new URL(r.url).pathname).filter((p) => p.includes('t3')));
    await expect.poll(t3Guardada).toEqual(['/pwa/data/flora_t3.bin']);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#versao')).toHaveText('C');
    expect((await page.evaluate(() => dado('data/flora_t3.bin').then((r) => r.json()))).t3).toBe('copa');
    await context.setOffline(false);

    // Servidor com erro e sinal que não entrega: abre a cópia guardada, em poucos segundos.
    for (const modo of ['404', 'muda', 'corpo parado']) {
      pagina = modo;
      const t0 = Date.now();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('#versao')).toHaveText('C');
      expect(Date.now() - t0, modo).toBeLessThan(15_000);
    }
    // ATUALIZAR com sinal lento espera a página publicada, em vez da cópia.
    pagina = 'lenta';
    await page.goto(origem + '/pwa/?nova=1');
    await expect(page).toHaveTitle('publicada');
    // TENTAR DE NOVO da tela de carga: a cópia guardada, sem passar pela rede.
    pagina = '';
    pedidos.length = 0;
    await page.goto(origem + '/pwa/?semente=1&guardada=1');
    await expect(page.locator('#versao')).toHaveText('C');
    expect(caminhos()).toEqual([]);
  } finally {
    await context.close();
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('PWA: o que a primeira visita baixou antes do worker (copa, sons) fica guardado para abrir sem rede', async ({ context, page }) => {
  await context.addInitScript(() => { const P = WebGL2RenderingContext.prototype; for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[f] = () => {}; });
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__, null, { timeout: 120_000 });
  const guardados = () => page.evaluate(async () => (await (await caches.open('galapago-web-arquivos')).keys()).map((r) => new URL(r.url).pathname));
  const copas = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((p) => p.includes('t3')));
  expect(copas.length).toBeGreaterThan(0);
  await expect.poll(guardados).toEqual(expect.arrayContaining(copas));
  await expect.poll(async () => (await guardados()).filter((p) => p.endsWith('.ogg')).length).toBeGreaterThan(5);
});
