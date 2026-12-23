import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// LC4: a REVISÃO sai de ⚙, passa pelas cenas, troca ANTES e DEPOIS no mesmo ponto (ao vivo ou recarregando) e volta
// ao jogo com o save intacto. Jogo real, sem desenhar os triângulos. Lê `dados/revisao.json`: pacote que entra ou sai não mexe aqui.
const { pacotes } = JSON.parse(readFileSync(new URL('../../dados/revisao.json', import.meta.url), 'utf8'));
const CENAS = pacotes.reduce((n, p) => n + p.cenas.length, 0);
const errors = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await semDesenho(page);
  await page.setViewportSize({ width: 360, height: 780 });
});
test.afterEach(() => expect(errors).toEqual([]));

const pronta = async (page) => {
  await page.waitForFunction(() => window.__GALAPAGO__?.revisao?.()?.pronta, null, { timeout: 240_000 });
  return page.evaluate(() => {
    const g = window.__GALAPAGO__, p = g.corpo.pos;
    return { ...g.revisao(), x: g.origem.x + p.x / 32, z: g.origem.y + p.y / 32, yaw: g.rig.yaw, altura: g.rig.height, hora: g.tempo.estado().hora };
  });
};
/** Um toque de verdade: o botão tem de estar à vista, ligado e sem nada por cima. */
const tocar = (page, id) => page.locator(`#${id}`).click();
/** Espera a cena de outro código (passando pela recarga, se houver). */
const outraCena = async (page, codigo) => {
  await page.waitForFunction((x) => (window.__GALAPAGO__?.revisao?.()?.codigo ?? x) !== x, codigo, { timeout: 240_000 });
  return pronta(page);
};
const mesmoPonto = (a, b) => {
  expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.6);
  expect([b.codigo, b.altura, b.hora]).toEqual([a.codigo, a.altura, a.hora]);
  expect(b.yaw).toBeCloseTo(a.yaw, 6);
};

test('sai de ⚙, troca cada pacote no mesmo ponto e volta ao save intacto', async ({ page }) => {
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'));
  await tocar(page, 'config');
  await page.locator('#grupoMedicao > summary').click();
  if (!CENAS) {
    await expect(page.locator('#revisao')).toHaveText('REVISÃO: NADA À ESPERA');
    await expect(page.locator('#revisao')).toBeDisabled();
    return;
  }
  await expect(page.locator('#revisao')).toHaveText(`REVISÃO: ${CENAS} CENAS À ESPERA`);
  await tocar(page, 'revisao');
  await page.waitForURL(/revisao=1/);
  const guardado = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
  let a = await pronta(page);
  const ls = await guardado();
  expect(a.codigo).toBe('A1');

  for (let k = 0; k < pacotes.length; k++) {
    await test.step(`${pacotes[k].nome}: ANTES no mesmo ponto`, async () => {
      expect([a.codigo[0], a.depois, a.falhou]).toEqual([String.fromCharCode(65 + k), true, false]);
      await expect(page.locator('#revisaoDepois')).toHaveClass(/on/);
      await page.evaluate(() => { window.__mesma = true; });
      await tocar(page, 'revisaoAntes');
      await page.waitForFunction(() => window.__GALAPAGO__?.revisao?.()?.depois === false, null, { timeout: 240_000 });
      const b = await pronta(page);
      mesmoPonto(a, b);
      await expect(page.locator('#revisaoAntes')).toHaveClass(/on/);
      // Só recarrega a opção que precisa.
      expect(await page.evaluate(() => window.__mesma === true)).toBe(!a.recarrega);
    });
    if (k + 1 < pacotes.length) {
      await tocar(page, 'revisaoPacote');
      a = await outraCena(page, a.codigo);
    }
  }

  await test.step('⚙ abre por cima da barra', async () => {
    await page.setViewportSize({ width: 360, height: 640 });
    await tocar(page, 'config');
    await page.locator('#grupoMedicao > summary').click();
    await tocar(page, 'configFechar');
  });
  expect(await guardado()).toBe(ls);
  await tocar(page, 'revisaoFechar');
  await page.waitForURL((u) => !u.searchParams.has('ensaio'));
  await page.waitForFunction(() => window.__GALAPAGO__);
  expect(await page.evaluate(() => [window.__GALAPAGO__.revisao(), window.__GALAPAGO__.semente])).toEqual([null, 42]);
  await expect(page.locator('#revisaoBarra')).toHaveCount(0);
});

test('todas as cenas são achadas, com o que pedem, e a barra cabe em pé e deitada', async ({ page }) => {
  test.skip(!CENAS, 'nada à espera');
  await page.goto('/?ensaio=1&revisao=1', { waitUntil: 'domcontentloaded' });
  const codigos = [], cenas = pacotes.flatMap((p) => p.cenas);
  let c = await pronta(page);
  const poca = () => page.evaluate(() => {
    const g = window.__GALAPAGO__, p = g.corpo.pos;
    let m = 0;
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) m = Math.max(m, g.profundidadeAgua(g.origem.x + p.x / 32 + dx, g.origem.y + p.y / 32 + dz));
    return m;
  });
  for (let i = 0; i < CENAS; i++) {
    expect([c.codigo, c.depois, c.falhou]).toEqual([c.codigo, true, false]);
    codigos.push(c.codigo);
    for (const [w, h] of [[360, 640], [640, 320], [844, 390]]) {
      await page.setViewportSize({ width: w, height: h });
      const r = await page.evaluate(() => {
        const barra = document.getElementById('revisaoBarra'), b = barra.getBoundingClientRect();
        return { dentro: b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, alto: b.height / innerHeight,
          dedo: [...barra.querySelectorAll('button')].map((x) => x.getBoundingClientRect()).every((x) => x.width >= 44 && x.height >= 44) };
      });
      expect(r, `${c.codigo} ${w}x${h}`).toMatchObject({ dentro: true, dedo: true });
      // O meio da tela, onde ela está, fica livre.
      expect(r.alto, `${c.codigo} ${w}x${h}`).toBeLessThan(0.36);
    }
    if (cenas[i].poca) {
      // A recarga nasce com a grade seca: a poça da cena enche de novo.
      expect(await poca()).toBeGreaterThan(0.01);
      await page.reload({ waitUntil: 'domcontentloaded' });
      expect((await pronta(page)).codigo).toBe(c.codigo);
      expect(await poca()).toBeGreaterThan(0.01);
    }
    if (CENAS === 1) break;
    await tocar(page, 'revisaoProxima');
    c = await outraCena(page, c.codigo);
  }
  expect(new Set(codigos).size).toBe(CENAS);
});
