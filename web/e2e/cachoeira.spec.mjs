import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// R48: o TELEPORTE leva ao pé de uma cachoeira média, e as quedas à vista cabem em duas chamadas.
test('CACHOEIRA: o teleporte chega ao pé dela, a queda aparece e some da cena fora da vista', async ({ page }) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') erros.push(`console: ${m.text()}`); });
  await semDesenho(page);
  await page.setViewportSize({ width: 240, height: 420 });
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).not.toHaveClass(/err/);
  const quedas = () => page.evaluate(() => {
    const m = window.__GALAPAGO__.scene.children.filter((o) => o.name.startsWith('quedas-'));
    return { malhas: m.length, agua: m.find((o) => o.name === 'quedas-agua').visible, triangulos: m.find((o) => o.name === 'quedas-agua').geometry.drawRange.count / 3 };
  });
  expect(await quedas()).toMatchObject({ malhas: 2, agua: false });
  await page.evaluate(() => document.getElementById('ir_cachoeira').click());
  await expect(page.locator('#ir_cachoeira')).toHaveText('CACHOEIRA: TOQUE DE NOVO PARA OUTRO', { timeout: 180_000 });
  await expect.poll(async () => (await quedas()).agua, { message: 'a cachoeira está à vista', timeout: 60_000 }).toBe(true);
  expect((await quedas()).triangulos).toBeLessThan(9000);
  // B117: e o botão da corredeira a leva de lá para a beira de uma.
  const onde = () => page.evaluate(() => String(JSON.parse(window.__GALAPAGO__.registro()).janela.origem)), antes = await onde();
  await page.evaluate(() => document.getElementById('ir_corredeira').click());
  await expect(page.locator('#ir_corredeira')).toHaveText('CORREDEIRA: TOQUE DE NOVO PARA OUTRO', { timeout: 180_000 });
  await expect.poll(onde, { message: 'a janela troca para a da corredeira', timeout: 60_000 }).not.toBe(antes);
  expect(erros).toEqual([]);
});
