import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// RT8: com o RELEVO NOVO ligado o Worker monta outro chão. O TELEPORTE acha a
// ravina e a janela dela chega por ele, como na MONTANHA (`montanha.spec`).
test('RELEVO NOVO: o teleporte acha a ravina e a janela vem do Worker, sem erro', async ({ page }) => {
  const erros = [], janelas = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('GALAPAGO_PREFETCH_ERRO')) erros.push(`console.${m.type()}: ${t}`);
    if (/^GALAPAGO_JANELA\b/.test(t)) Promise.all(m.args().map((a) => a.jsonValue())).then(([, d]) => janelas.push(d)).catch(() => {});
  });
  await semDesenho(page);
  await page.setViewportSize({ width: 240, height: 420 });
  await page.goto('/?semente=42&debug=1&relevoNovo=1&margemNoChao=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).not.toHaveClass(/err/);
  await expect(page.locator('#testeRelevoNovo')).toHaveText('RELEVO NOVO: ON');
  await expect(page.locator('#testeMargemNoChao')).toHaveText('MARGEM SEGUE O CHÃO: ON');

  const origem = () => page.evaluate(() => String(JSON.parse(window.__GALAPAGO__.registro()).janela.origem));
  const antes = await origem();
  await page.evaluate(() => document.getElementById('testeRavina').click());
  await expect(page.locator('#testeRavina')).toContainText('M DE ALTURA', { timeout: 60_000 });
  await expect.poll(origem, { message: 'a janela troca para a da ravina', timeout: 180_000 }).not.toBe(antes);
  // A troca usou a janela preparada pelo Worker, não o caminho síncrono (que não tem `prefetchMs`).
  await expect.poll(() => janelas.some((d) => d?.prefetch === true && d.prefetchMs?.worker > 0), { message: 'a janela da ravina vem do Worker', timeout: 180_000 }).toBe(true);
  expect(erros).toEqual([]);
});
