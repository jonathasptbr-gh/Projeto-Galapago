import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// MA3: com a MONTANHA ligada o Worker monta outro chão. Um ciclo de importação
// já o impediu de abrir, e o jogo parava no carregamento sem que nenhum teste de
// tela notasse. Aqui o TELEPORTE leva à montanha e a janela chega por ele.
test('MONTANHA: o teleporte chega e a janela vem do Worker, sem erro', async ({ page }) => {
  const erros = [], janelas = [];
  let plano = false;
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('GALAPAGO_PREFETCH_ERRO')) erros.push(`console.${m.type()}: ${t}`);
    if (t.startsWith('GALAPAGO_MONTANHA')) plano = true;
    if (/^GALAPAGO_JANELA\b/.test(t)) Promise.all(m.args().map((a) => a.jsonValue())).then(([, d]) => janelas.push(d)).catch(() => {});
  });
  await semDesenho(page);
  await page.setViewportSize({ width: 240, height: 420 });
  await page.goto('/?semente=42&debug=1&montanha=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).not.toHaveClass(/err/);
  await expect(page.locator('#testeMontanha')).toHaveText('MONTANHA: ON');

  const lugar = () => page.evaluate(() => {
    const r = JSON.parse(window.__GALAPAGO__.registro()), [x, z] = r.janela.origem;
    return { x: x + r.corpo.pos[0] / 32, z: z + r.corpo.pos[1] / 32, origem: [x, z] };
  });
  // MA4: o plano da montanha chega de um Worker próprio, antes de alguém ir lá.
  await expect.poll(() => plano, { message: 'o plano da montanha chega do Worker', timeout: 60_000 }).toBe(true);
  const antes = await lugar();
  await page.evaluate(() => document.getElementById('testePeMontanha').click());
  await expect(page.locator('#testePeMontanha')).toContainText('O CHÃO LEVA', { timeout: 60_000 });
  await expect.poll(async () => {
    const d = await lugar();
    return Math.hypot(d.x - antes.x, d.z - antes.z) > 100 && String(d.origem) !== String(antes.origem);
  }, { message: 'a janela troca para a montanha', timeout: 180_000 }).toBe(true);
  // A troca usou a janela preparada pelo Worker, não o caminho síncrono (que não tem `prefetchMs`).
  await expect.poll(() => janelas.some((d) => d?.prefetch === true && d.prefetchMs?.worker > 0), { message: 'a janela da montanha vem do Worker', timeout: 180_000 }).toBe(true);
  expect(erros).toEqual([]);
});
