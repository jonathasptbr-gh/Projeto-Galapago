import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// O que segura a publicação, junto do boot desenhado do smoke e da PWA (`RAPIDOS` em tools/e2e_partes.mjs):
// a versão certa, o dedo que faz a criatura andar e a janela do mundo que troca pelo Worker. Os outros e2e
// rodam depois, no mesmo commit. Nada aqui espera pelo relógio: só pelo estado do jogo.
const dist = JSON.parse(readFileSync(new URL('../dist/version.json', import.meta.url), 'utf8'));

test('RÁPIDO: a versão é a do build, o toque faz andar e a janela troca, sem erro', async ({ page }) => {
  const erros = [], janelas = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('crash', () => erros.push('a página encerrou'));
  page.on('requestfailed', (r) => erros.push(`requestfailed: ${r.url()} — ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) erros.push(`HTTP ${r.status()}: ${r.url()}`); });
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('GALAPAGO_PREFETCH_ERRO')) erros.push(`console.${m.type()}: ${t}`);
    if (/^GALAPAGO_JANELA\b/.test(t)) Promise.all(m.args().map((a) => a.jsonValue())).then(([, d]) => janelas.push(d)).catch((e) => erros.push(e.message));
  });
  await semDesenho(page);
  await page.addInitScript(() => localStorage.setItem('galapago-sobrevivencia', '0'));

  // O CI carimba o commit no build: o que se testa é o que vai ao ar.
  const servida = await (await page.request.get('/version.json')).json();
  expect(servida).toEqual(dist);
  if (process.env.GITHUB_SHA) expect(servida.sha).toBe(process.env.GITHUB_SHA);

  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  await expect(page.locator('#version')).toHaveText(`v${servida.versao}`);

  await page.evaluate(() => {
    const c = window.__GALAPAGO__.corpo;
    // Nesta ordem: `cancelarRota` devolve a espera da autonomia, e ela vaguearia sozinha.
    c.cancelarRota();
    c._autoEspera = 1e9;
    c.autonomia = 'parado';
  });
  const lugar = () => page.evaluate(() => {
    const g = window.__GALAPAGO__, [x, z] = g.janela.origem;
    return { x: x + g.corpo.pos.x / 32, z: z + g.corpo.pos.y / 32 };
  });
  const saida = await lugar();
  const cdp = await page.context().newCDPSession(page);
  const toque = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y]) => ({ x, y, id: 1 })) });
  await toque('touchStart', [130, 430]);
  for (let k = 1; k <= 6; k++) await toque('touchMove', [130 + k * 25, 430 + k * 7]);
  await toque('touchEnd');
  await expect.poll(async () => { const p = await lugar(); return Math.hypot(p.x - saida.x, p.z - saida.z); },
    { message: 'o traço do dedo faz a criatura andar', timeout: 180_000 }).toBeGreaterThan(1);

  // Depois da faixa que dispara a troca, em chão andável: a janela nova vem pronta do Worker.
  const antes = await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    g.corpo.cancelarRota();
    return g.janela.origem;
  });
  await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.streaming().pref?.fase), { timeout: 180_000 }).toBe('pronto');
  await page.evaluate(() => {
    const g = window.__GALAPAGO__;
    for (let x = 53; x < 60; x++) for (let y = 30; y < 50; y++) {
      if (!g.mundo.andavel({ x, y }, 'superficie')) continue;
      g.corpo.pos = g.mundo.centro({ x, y });
      return;
    }
    throw new Error('sem chão andável depois da borda');
  });
  await expect.poll(() => page.evaluate(() => window.__GALAPAGO__.janela.origem), { message: 'a janela troca', timeout: 180_000 }).not.toEqual(antes);
  await expect.poll(() => janelas.length, { timeout: 180_000 }).toBeGreaterThan(0);
  expect(janelas.every((j) => j.prefetch === true), 'a janela vem do Worker, não do socorro síncrono').toBe(true);
  expect(erros).toEqual([]);
});
