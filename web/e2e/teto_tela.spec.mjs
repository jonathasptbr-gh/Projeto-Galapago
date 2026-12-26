import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

/** O TETO DA TELA mede as quatro fases, com o jogo parado atrás, devolve o jogo andando, e o Worker dele abre sem rede. */
const abrir = async (page) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await semDesenho(page);
  await page.addInitScript(() => localStorage.setItem('galapago-sobrevivencia', '0'));
  await page.goto('/?semente=42');
  await page.waitForFunction(() => document.querySelector('#loading.off:not(.segura)'), null, { timeout: 180_000 });
  // Quantos quadros o jogo desenhou.
  await page.evaluate(() => {
    const p = window.__GALAPAGO__.pipeline, render = p.render;
    window.__quadros = 0;
    p.render = function (...a) { window.__quadros++; return render.apply(this, a); };
  });
  return erros;
};
const tocar = async (page) => {
  await page.evaluate(() => { document.getElementById('configPanel').hidden = false; });
  await page.evaluate(() => document.getElementById('tetoDaTela').click());
  await expect(page.locator('#tetoTela')).toBeVisible();
};
const quadros = (page) => page.evaluate(() => window.__quadros);
const andou = async (page) => { const antes = await quadros(page); await expect.poll(() => quadros(page)).toBeGreaterThan(antes + 3); };

test('TETO DA TELA: mede página e Worker, com e sem o dedo, e devolve o jogo', async ({ page }) => {
  const erros = await abrir(page);
  await andou(page);
  await tocar(page);
  const texto = page.locator('#tetoTela');
  await expect(texto).toContainText('1 de 4');
  // O quadro que já estava pedido passa; depois, nenhum.
  await page.waitForTimeout(500);
  const parado = await quadros(page);
  await expect(texto).toContainText('3 de 4', { timeout: 60_000 });
  await expect(texto).toContainText('ENCOSTE O DEDO');
  await page.mouse.move(190, 500);
  await page.mouse.down();
  const resultado = page.locator('#mapaTestesTela');
  for (let i = 0; i < 400 && !(await resultado.count()); i++) {
    await page.mouse.move(150 + (i % 20) * 4, 500);
    await page.waitForTimeout(50);
    // Numa leitura só: entre duas, a medida acaba e o jogo volta a andar.
    const n = await page.evaluate(() => (document.getElementById('tetoTela') ? window.__quadros : null));
    if (n !== null) expect(n).toBe(parado);
  }
  await page.mouse.up();
  await expect(resultado).toContainText('QUADROS POR SEGUNDO');
  await expect(resultado).not.toContainText('sem medida');
  await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.__copiado = t; }; });
  await page.locator('#mapaTestesCopiar').click();
  const { teto_tela: r } = JSON.parse(await page.evaluate(() => window.__copiado));
  expect(r.medidas.map((m) => m.id)).toEqual(['pagina', 'worker', 'pagina_dedo', 'worker_dedo']);
  for (const m of r.medidas) { expect(m.s, m.id).toBeGreaterThanOrEqual(4); expect(m.fps, m.id).toBeGreaterThan(5); }
  expect(r.tela_hz).toBeGreaterThan(5);
  expect(r.versao).toMatch(/^0\.\d+\./);
  await page.locator('#mapaTestesFechar').click();
  await andou(page);

  // CANCELAR no meio: sem resultado, e o jogo volta com um laço só.
  await tocar(page);
  await page.waitForTimeout(300);
  await page.locator('#tetoCancelar').click();
  await expect(texto).toHaveCount(0);
  await expect(resultado).toHaveCount(0);
  await andou(page);
  const porQuadro = await page.evaluate(() => new Promise((ok) => {
    const antes = window.__quadros;
    let n = 20;
    const passo = () => (--n > 0 ? requestAnimationFrame(passo) : ok((window.__quadros - antes) / 20));
    requestAnimationFrame(passo);
  }));
  expect(porQuadro).toBeLessThan(1.2);
  expect(erros).toEqual([]);
});

test('TETO DA TELA: o Worker dele está na lista do service worker', () => {
  const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8');
  expect(sw).toMatch(/"assets\/teto_tela_worker-[\w-]+\.js":"[0-9a-f]{16}"/);
});
