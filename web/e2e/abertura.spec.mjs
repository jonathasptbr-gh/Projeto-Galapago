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

// DS21: a janela da abertura fica guardada no aparelho; quem volta ao mesmo lugar não espera o Worker.
test('abertura: a volta ao mesmo mundo lê a janela guardada, com a mesma cena', async ({ page }) => {
  const errors = [], boots = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  await semDesenho(page);
  await page.addInitScript(() => {
    window.__boot = {};
    const log = console.log;
    console.log = (...a) => { if (a[0] === 'GALAPAGO_BOOT') Object.assign(window.__boot, a[1]); log(...a); };
  });
  for (let visita = 0; visita < 2; visita++) {
    await page.goto('/?semente=7&debug=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => 'bootMs' in window.__boot || document.querySelector('#loading.err'), null, { timeout: 180_000 });
    await expect(page.locator('#loading')).not.toHaveClass(/err/);
    boots.push(await page.evaluate(() => {
      // Tudo o que os 25 chunks mandam à GPU: atributos, índices e instâncias.
      let h = 2166136261, malhas = 0;
      const somar = (v) => {
        if (!v) return;
        const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
        for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619);
      };
      window.__GALAPAGO__.cenaJanela.grupoChunks.traverse((o) => {
        if (!o.isMesh) return;
        malhas++;
        for (const nome of Object.keys(o.geometry.attributes).sort()) somar(o.geometry.attributes[nome].array ?? o.geometry.attributes[nome].data?.array);
        somar(o.geometry.index?.array);
        somar(o.instanceMatrix?.array);
      });
      return { hash: h, malhas, workerMs: window.__boot.workerMs };
    }));
  }
  expect(boots[0].workerMs).toBeGreaterThan(0);
  expect(boots[1].workerMs).toBe(0);
  expect(boots[1].malhas).toBe(boots[0].malhas);
  expect(boots[1].malhas).toBeGreaterThan(50);
  expect(boots[1].hash).toBe(boots[0].hash);
  expect(errors).toEqual([]);
});
