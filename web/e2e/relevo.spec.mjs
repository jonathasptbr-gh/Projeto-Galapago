import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// RT8: com o RELEVO NOVO ligado o Worker monta outro chão. O TELEPORTE acha a
// ravina e a janela dela chega por ele, como na MONTANHA (`montanha.spec`).
test('RELEVO NOVO: o teleporte acha a ravina e a janela vem do Worker, sem erro', async ({ page }) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  page.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('GALAPAGO_PREFETCH_ERRO')) erros.push(`console.${m.type()}: ${t}`);
  });
  // O que vai a cada Worker e o que volta dele: na máquina cheia o jogo não espera a janela mais que 2 s e a monta sem ele.
  await page.addInitScript(() => {
    const pedidos = window.__pedidos = [];
    window.Worker = class extends Worker {
      constructor(...a) {
        super(...a);
        this.addEventListener('message', ({ data }) => {
          const p = pedidos.find((q) => q.worker === this && q.id === data?.id);
          if (p) p.voltou = !!(data.dados || data.chunks);
        });
      }
      postMessage(d, ...r) {
        if (d?.relevoNovo !== undefined) this.opcoes = [d.relevoNovo, d.margemNoChao];
        if (d?.origemX !== undefined && !d.aquecer) pedidos.push({ worker: this, id: d.id, origem: `${d.origemX},${d.origemZ}`, opcoes: this.opcoes });
        super.postMessage(d, ...r);
      }
    };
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
  // O Worker, com as duas opções, preparou a janela da ravina, tenha a troca esperado por ele ou não.
  const destino = await origem();
  await expect.poll(() => page.evaluate((o) => window.__pedidos.some((p) => p.origem === o && p.voltou && String(p.opcoes) === 'true,true'), destino), { message: 'o Worker prepara a janela da ravina', timeout: 180_000 }).toBe(true);
  expect(erros).toEqual([]);
});
