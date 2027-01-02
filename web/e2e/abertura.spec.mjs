import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

/** O jogo aberto, com menu ou sem. */
const carregar = async (page) => {
  await page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off') || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).not.toHaveClass(/err/);
};

// Sem semente no link, o jogo abre sozinho num mundo sorteado, com o menu por cima. O link com semente, sem menu, fica no smoke.
test('menu: o mundo sorteado é o fundo, escolhe o animal, JOGAR entra nele sem recarregar, e das opções se volta', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.stack ?? error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console.error: ${message.text()}`);
  });
  await semDesenho(page);
  const campo = page.locator('#sementeCampo'), menu = page.locator('#menu'), aviso = page.locator('#sementeAviso');
  const jogar = page.getByRole('button', { name: 'JOGAR', exact: true });
  /** No mundo: a janela pode trocar no meio, e a posição nela salta sem ela andar. */
  const ela = () => page.evaluate(() => { const { corpo, semente, janela: { origem } } = window.__GALAPAGO__; return { semente, animal: corpo.animal, x: corpo.pos.x + origem[0] * 32, y: corpo.pos.y + origem[1] * 32, rota: corpo.emRota() }; });
  let semente, dormindo;

  await test.step('abre sozinho, com a semente do fundo na caixa e fora do link', async () => {
    await page.goto('/?outro=1', { waitUntil: 'domcontentloaded' });
    await carregar(page);
    await expect(menu).toBeVisible();
    await expect(page.locator('#config')).toBeHidden();
    await expect(campo).toHaveAttribute('inputmode', 'numeric');
    ({ semente } = dormindo = await ela());
    await expect(campo).toHaveValue(String(semente));
    expect(new URL(page.url()).search).toBe('?outro=1');
  });

  const giro = () => page.evaluate(() => window.__GALAPAGO__.rig.yaw);
  const arrastar = async () => {
    await page.mouse.move(150, 300);
    await page.mouse.down();
    await page.mouse.move(200, 300);
    await page.mouse.move(250, 300);
    await page.mouse.up();
  };
  let virado;

  await test.step('o nome está onde a tela de carga o pôs', async () => {
    const nomes = await page.evaluate(() => ['#loading h1', '#menuTitulo h1'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.height]; }));
    expect(nomes[0]).toEqual(nomes[1]);
  });

  await test.step('arrastar fora dos botões só gira a vista', async () => {
    const antes = await giro();
    await arrastar();
    await expect.poll(async () => Math.abs(Math.sin(await giro() - antes))).toBeCloseTo(Math.sin((35 * Math.PI) / 180), 3);
    virado = await giro();
    await page.mouse.wheel(0, 400);
    expect(await ela()).toEqual(dormindo);
  });

  await test.step('toque e tecla não chegam ao animal, que só dorme', async () => {
    await page.mouse.click(195, 250);
    await page.keyboard.down('w');
    await page.waitForTimeout(600);
    await page.keyboard.up('w');
    expect(await ela()).toEqual(dormindo);
  });

  await test.step('o animal escolhido aparece na hora', async () => {
    await expect(page.locator('#menuAnimais button')).toHaveText(['ANUAF', 'LOBO', 'COBRA', 'GARÇA', 'BISÃO']);
    await expect(page.locator('#menuAnimais [aria-pressed="true"]')).toHaveText('ANUAF');
    expect(dormindo.animal).toBe('bola');
    // Numa linha só, também no celular estreito, em pé e deitado, e com letra mais larga que a do sistema.
    const tela = page.viewportSize(), larga = await page.addStyleTag({ content: "#menu { --letra: 'DejaVu Sans'; }" });
    for (const [width, height] of [[320, 640], [640, 320]]) {
      await page.setViewportSize({ width, height });
      expect(await page.locator('#menuAnimais button').evaluateAll((bs) => new Set(bs.map((b) => b.offsetTop)).size), `${width} × ${height}`).toBe(1);
    }
    await larga.evaluate((e) => e.remove());
    await page.setViewportSize(tela);
    for (const [nome, animal] of [['COBRA', 'cobra'], ['GARÇA', 'garca'], ['BISÃO', 'bisao'], ['GARÇA', 'garca']]) {
      await page.getByRole('button', { name: nome, exact: true }).click();
      await expect(page.locator('#menuAnimais [aria-pressed="true"]')).toHaveText(nome);
      expect((await ela()).animal).toBe(animal);
    }
  });

  await test.step('semente fora da faixa avisa e fica no menu; sorteada, diz que JOGAR a carrega', async () => {
    for (const ruim of ['2147483648', '-5', '']) {
      await campo.fill(ruim);
      await jogar.click();
      await expect(aviso).toContainText(ruim === '' ? 'Digite' : 'recusada');
      await expect(menu).toBeVisible();
    }
    await page.getByRole('button', { name: 'Sortear outra semente', exact: true }).click();
    await expect(campo).toHaveValue(/^\d{1,10}$/);
    await expect(aviso).toContainText('carrega');
    await campo.fill(String(semente));
    await expect(aviso).toBeEmpty();
  });

  await test.step('as opções abrem por cima e fecham de volta no menu', async () => {
    await page.getByRole('button', { name: 'OPÇÕES', exact: true }).click();
    await expect(page.locator('#configPanel')).toBeVisible();
    await expect(page.locator('#voltarAoMenu')).toBeHidden();
    await arrastar();
    expect(await giro()).toBe(virado);
    await page.locator('#configFechar').click();
    await expect(jogar).toBeVisible();
  });

  await test.step('JOGAR: o mesmo mundo, na mesma página, com a semente no link e o escolhido acordado', async () => {
    await page.evaluate(() => { window.__mesma = true; });
    await jogar.click();
    await expect(menu).toBeHidden();
    await expect(page.locator('#config')).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('semente')).toBe(String(semente));
    expect(await page.evaluate(() => window.__mesma)).toBe(true);
    expect(await ela()).toMatchObject({ semente, animal: 'garca' });
    expect(await giro()).toBe(virado);
  });

  await test.step('recarregar volta direto ao jogo, com o mesmo animal', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await carregar(page);
    await expect(menu).toBeHidden();
    expect(await ela()).toMatchObject({ semente, animal: 'garca' });
  });

  await test.step('VOLTAR AO MENU traz o menu neste mundo, com o Anuaf; outra semente carrega o outro e já começa', async () => {
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    await page.locator('#voltarAoMenu').click();
    await expect(menu).toBeVisible({ timeout: 180_000 });
    await carregar(page);
    await expect(campo).toHaveValue(String(semente));
    await expect(page.locator('#menuAnimais [aria-pressed="true"]')).toHaveText('ANUAF');
    await page.getByRole('button', { name: 'COBRA', exact: true }).click();
    await campo.fill('7');
    await campo.press('Enter');
    await page.waitForURL((url) => url.searchParams.get('semente') === '7');
    await carregar(page);
    await expect(menu).toBeHidden();
    expect(await ela()).toMatchObject({ semente: 7, animal: 'cobra' });
    expect(new URL(page.url()).searchParams.get('outro')).toBe('1');
  });

  await test.step('TROCAR SEMENTE, no DESENVOLVEDOR, sorteia outro mundo no menu', async () => {
    await page.getByRole('button', { name: 'Opções', exact: true }).click();
    for (const g of ['DESENVOLVEDOR', 'MUNDO E SAVE']) await page.locator('#configPanel summary', { hasText: g }).click();
    await expect(page.locator('#sementeInfo')).toHaveText('SEMENTE 7');
    await page.getByRole('button', { name: 'TROCAR SEMENTE', exact: true }).click();
    await expect(menu).toBeVisible({ timeout: 180_000 });
    expect(new URL(page.url()).search).toBe('?outro=1');
    await expect(campo).not.toHaveValue('7');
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
    await page.goto('/?semente=7', { waitUntil: 'domcontentloaded' });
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
