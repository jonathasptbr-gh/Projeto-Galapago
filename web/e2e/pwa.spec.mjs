import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Fixture pequena, sem WebGL: testa o SW REAL, com dois manifests equivalentes
// aos produzidos pelo build. O smoke separado continua testando o jogo real.
test('PWA: dados pela rede, atualização A→B e reabertura offline sob subpasta', async ({ browser }) => {
  const modelo = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  let versao = 'A';
  let modeloVazio = false;
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://fixture').pathname;
    const arquivos = {
      '/pwa/index.html': ['text/html', `<!doctype html><title>${versao}</title><p id="versao">${versao}</p><script>navigator.serviceWorker.register('./sw.js').catch(()=>{});</script>`],
      '/pwa/data/flora.json': ['application/json', JSON.stringify({ versao })],
      '/pwa/models/Lobo.glb': ['application/octet-stream', modeloVazio ? '' : `modelo-${versao}`],
      '/pwa/assets/app.js': ['text/javascript', `const versao = '${versao}';`],
      '/pwa/sw.js': ['text/javascript', modelo.replace('__GALAPAGO_BUILD__', versao).replace('__GALAPAGO_PRECACHE__', JSON.stringify(['index.html', 'data/flora.json', 'models/Lobo.glb', 'assets/app.js']))],
    };
    const asset = arquivos[path === '/pwa/' ? '/pwa/index.html' : path];
    res.setHeader('Cache-Control', 'no-store');
    if (!asset) { res.writeHead(404).end('não encontrado'); return; }
    res.setHeader('Content-Type', asset[0]);
    res.end(asset[1]);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origem = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext();
  try {
    let page = await context.newPage();
    await page.goto(origem + '/pwa/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.evaluate(async () => { await caches.open('outro-projeto'); });
    expect(await page.evaluate(() => fetch('./data/flora.json').then(r => r.json()))).toEqual({ versao: 'A' });

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#versao')).toHaveText('A');
    expect(await page.evaluate(() => fetch('./models/Lobo.glb').then(r => r.text()))).toBe('modelo-A');
    expect(await page.evaluate(() => fetch('./assets/app.js').then(r => r.text()))).toContain("'A'");

    await context.setOffline(false);
    versao = 'B';
    // Prova que os dados de URL estável não ficam presos no cache da versão A.
    expect(await page.evaluate(() => fetch('./data/flora.json').then(r => r.json()))).toEqual({ versao: 'B' });
    expect(await page.evaluate(() => fetch('./models/Lobo.glb').then(r => r.text()))).toBe('modelo-B');
    // A rede devolve o modelo VAZIO com 200 (o Pages já fez isso): fica a cópia
    // guardada, e o vazio não entra no cache.
    modeloVazio = true;
    expect(await page.evaluate(() => fetch('./models/Lobo.glb').then(r => r.text()))).toBe('modelo-B');
    modeloVazio = false;
    await page.evaluate(async () => {
      const r = await navigator.serviceWorker.getRegistration();
      await r.update();
    });
    await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state)).toBe('installed');
    // Não atropela uma partida: a versão B aguarda a aba A fechar.
    expect(await page.evaluate(() => caches.keys())).toEqual(expect.arrayContaining(['galapago-web-A', 'galapago-web-B', 'outro-projeto']));
    await page.close();

    page = await context.newPage();
    await page.goto(origem + '/pwa/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain('galapago-web-A');
    expect(await page.evaluate(() => caches.keys())).toEqual(expect.arrayContaining(['galapago-web-B', 'outro-projeto']));
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#versao')).toHaveText('B');
    expect(await page.evaluate(() => fetch('./data/flora.json').then(r => r.json()))).toEqual({ versao: 'B' });
    expect(await page.evaluate(() => fetch('./models/Lobo.glb').then(r => r.text()))).toBe('modelo-B');
    expect(await page.evaluate(() => fetch('./assets/app.js').then(r => r.text()))).toContain("'B'");
  } finally {
    await context.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
