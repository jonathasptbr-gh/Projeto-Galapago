import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// S1: sem semente no link, a tela de abertura vem antes do jogo. Jogo real,
// sem mocks; o boot pelo link (?semente=42) e a ausência da tela ficam no smoke.
test('abertura: recusa fora da faixa, entra pela semente digitada, lembra e volta pelas opções', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  await semDesenho(page);
  const campo = page.locator('#sementeCampo');

  await test.step('sem semente no link, a tela abre com a padrão e teclado numérico', async () => {
    await page.goto('/?debug=1', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#abertura')).toBeVisible();
    await expect(campo).toHaveAttribute('inputmode', 'numeric');
    await expect(campo).toHaveValue('20261130');
    expect(await page.evaluate(() => window.__GALAPAGO__ ?? null)).toBeNull();
  });

  await test.step('fora da faixa: aviso, a tela fica e o boot não quebra', async () => {
    for (const ruim of ['2147483648', '-5', '']) {
      await campo.fill(ruim);
      await page.getByRole('button', { name: 'ENTRAR', exact: true }).click();
      await expect(page.locator('#sementeAviso')).toContainText(ruim === '' ? 'Digite' : 'recusada');
      await expect(page.locator('#abertura')).toBeVisible();
    }
    await expect(page.locator('#loading')).not.toHaveClass(/err/);
  });

  await test.step('aleatória preenche uma semente válida', async () => {
    await page.getByRole('button', { name: 'Semente aleatória', exact: true }).click();
    await expect(campo).toHaveValue(/^\d{1,10}$/);
    await expect(page.locator('#sementeAviso')).toBeEmpty();
  });

  await test.step('semente digitada entra no jogo, vai para a URL e aparece nas opções', async () => {
    await campo.fill('7');
    await campo.press('Enter');
    await expect(page.locator('#abertura')).toBeHidden();
    await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'));
    await expect(page.locator('#loading')).not.toHaveClass(/err/);
    expect(await page.evaluate(() => window.__GALAPAGO__.semente)).toBe(7);
    expect(new URL(page.url()).searchParams.get('semente')).toBe('7');
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    await expect(page.locator('#sementeInfo')).toHaveText('SEMENTE 7');
  });

  await test.step('trocar semente volta à tela com a última lembrada', async () => {
    // Painel em categorias recolhidas (padrão): TROCAR SEMENTE mora em MUNDO E SAVE.
    await page.locator('#configPanel summary', { hasText: 'MUNDO E SAVE' }).click();
    await page.getByRole('button', { name: 'TROCAR SEMENTE', exact: true }).click();
    await expect(page.locator('#abertura')).toBeVisible();
    await expect(campo).toHaveValue('7');
    const url = new URL(page.url());
    expect(url.searchParams.get('semente')).toBeNull();
    expect(url.searchParams.get('debug')).toBe('1');
  });

  expect(errors).toEqual([]);
});
