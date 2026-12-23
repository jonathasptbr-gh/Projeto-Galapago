import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// R43: a tela deitada. As telas cabem fora do recorte da câmera do celular (`Emulation.setSafeAreaInsetsOverride`), e
// girar no meio do traço não perde o caminho, o zoom nem o contexto. Jogo real, sem desenhar os triângulos.
// A vista de celular deitado pede tela de toque.
test.use({ hasTouch: true });
let cdp;
const errors = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  await semDesenho(page);
  cdp = await page.context().newCDPSession(page);
});
test.afterEach(() => expect(errors).toEqual([]));

const girar = async (page, w, h, recorte) => {
  await page.setViewportSize({ width: w, height: h });
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0, left: 0, right: 0, ...recorte } });
};
const abrir = async (page) => {
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'));
};
/** O que passa da área segura, entre os elementos à vista. */
const fora = (page, seletores, recorte) => page.evaluate(({ seletores, recorte: r }) => seletores.flatMap((s) => {
  const e = document.querySelector(s);
  if (!e || !e.getClientRects().length) return [`${s} não está à vista`];
  const c = e.getBoundingClientRect();
  const cabe = c.left >= (r.left ?? 0) - 0.5 && c.top >= (r.top ?? 0) - 0.5
    && c.right <= innerWidth - (r.right ?? 0) + 0.5 && c.bottom <= innerHeight - (r.bottom ?? 0) + 0.5;
  return cabe ? [] : [`${s} ${[c.left, c.top, c.right, c.bottom].map(Math.round)}`];
}), { seletores, recorte });

const DEITADAS = [[640, 320, {}], [780, 360, { left: 36 }], [844, 340, { right: 44 }], [915, 412, { left: 40, right: 40, bottom: 12 }]];

test('deitada, cada tela cabe na área segura, e o que rola alcança o fim', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('galapago-sobrevivencia', '1'));
  await girar(page, 780, 360, { left: 36 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#aberturaForm')).toBeVisible();
  for (const [w, h, r] of DEITADAS) {
    await girar(page, w, h, r);
    expect(await fora(page, ['#aberturaForm'], r), `abertura ${w}x${h}`).toEqual([]);
  }
  await abrir(page);
  for (const [w, h, r] of DEITADAS) {
    await girar(page, w, h, r);
    const onde = `${w}x${h}`;
    // (a barra desliza até o lugar novo)
    await expect.poll(() => fora(page, ['#molduraVida', '#config'], r), { message: `jogo ${onde}` }).toEqual([]);
    await page.evaluate(() => {
      document.getElementById('relatorioAgora').click();
    });
    await expect(page.locator('#relatorioOpcoes button').first()).toBeVisible();
    expect(await fora(page, ['#relatorio'], r), `relatório ${onde}`).toEqual([]);
    await page.locator('#relatorioOpcoes button').last().click();
    await expect(page.locator('#relatorio')).toBeHidden();
    await page.locator('#config').click();
    await page.evaluate(() => {
      for (const d of document.querySelectorAll('#configLista details')) d.open = true;
    });
    expect(await fora(page, ['#configPanel', '#configFechar', '#relogio', '#fpsPotencial'], r), `⚙ ${onde}`).toEqual([]);
    await page.locator('#configLista .grupo').last().locator('button').last().scrollIntoViewIfNeeded();
    expect(await fora(page, ['#configLista .grupo:last-child .subgrupo:last-child button:last-child'], r), `fim do ⚙ ${onde}`).toEqual([]);
    await page.locator('#configFechar').click();
  }
});

test('girar com o dedo desenhando: o caminho segue sem salto, o zoom volta e nada recarrega', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('galapago-camera-auto', '0');
    localStorage.setItem('galapago-sobrevivencia', '0');
  });
  await girar(page, 360, 780, {});
  await abrir(page);
  await page.evaluate(() => {
    const g = window.__GALAPAGO__, c = g.corpo;
    window.__mesma = true;
    c._autoEspera = 1e9;
    c.autonomia = 'parado';
    // Quase parada: o traço é que se mede.
    const passo = c.passo.bind(c);
    c.passo = (dt, m, alvos) => passo(dt / 50, m, alvos);
    g.rig.setHeight(12);
  });
  const toque = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const ler = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => {
    const g = window.__GALAPAGO__, t = g.corpo.traco;
    const f = t[t.length - 1];
    // Em metros do mundo: o giro pode trocar a janela.
    ok({ fim: f ? { x: g.origem.x + f.x / 32, y: g.origem.y + f.y / 32 } : null, altura: g.rig.height, naTela: g.rig.alturaNaTela, inclina: g.rig.pitch, desfoque: g.pipeline.uniforms.uTilt.value, perdido: g.pipeline.renderer.getContext().isContextLost(), mesma: window.__mesma === true });
  }))));
  const andou = (a, b) => Math.hypot(b.fim.x - a.fim.x, b.fim.y - a.fim.y);
  await toque('touchStart', 120, 560);
  for (let k = 1; k <= 6; k++) await toque('touchMove', 120 + k * 12, 560 - k * 10);
  await expect.poll(async () => (await ler()).fim !== null).toBe(true);
  const emPe = await ler();
  await page.setViewportSize({ width: 780, height: 360 });
  await expect.poll(async () => (await ler()).naTela).toBeLessThan(6);
  // O mesmo dedo, no lugar novo dele na tela girada: não anda nada.
  await toque('touchMove', 560, 192);
  const girou = await ler();
  expect(andou(emPe, girou)).toBeLessThan(0.3);
  // O lobo do mesmo tamanho (px por unidade) e na mesma inclinação.
  expect(360 / girou.naTela).toBeCloseTo(780 / emPe.naTela, 6);
  expect(girou.inclina).toBe(emPe.inclina);
  expect(emPe.desfoque).toBeGreaterThan(0);
  expect(girou.desfoque).toBe(emPe.desfoque);
  for (let k = 1; k <= 4; k++) await toque('touchMove', 560 + k * 10, 192);
  await expect.poll(async () => andou(girou, await ler()), { message: 'o traço continua com o dedo' }).toBeGreaterThan(0.8);
  await toque('touchEnd');
  expect((await ler()).fim).not.toBeNull();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(async () => (await ler()).altura).toBeCloseTo(12, 6);
  expect(await ler()).toMatchObject({ perdido: false, mesma: true, naTela: 12 });
});

for (const aceita of [true, false]) test(`TELA no app instalado, num aparelho que ${aceita ? 'trava' : 'não trava'} a tela`, async ({ page }) => {
  // O navegador de teste não é um app instalado nem trava a tela: só essas duas respostas são de mentira.
  await page.addInitScript((aceita) => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(display-mode: standalone)' ? { matches: true } : real(q));
    window.__travas = [];
    ScreenOrientation.prototype.lock = (o) => {
      window.__travas.push([o, document.fullscreenElement !== null]);
      return aceita ? Promise.resolve() : Promise.reject(new DOMException('não trava', 'NotSupportedError'));
    };
  }, aceita);
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off'));
  const tela = page.locator('#telaGira');
  const cheia = () => page.evaluate(() => document.fullscreenElement !== null);
  const guardada = () => page.evaluate(() => localStorage.getItem('galapago-tela-em-pe'));
  const travas = () => page.evaluate(() => window.__travas);
  await page.locator('#config').click();
  await page.locator('#grupoControle > summary').click();
  await expect(tela).toHaveText('TELA: GIRA COM O CELULAR');
  expect(await cheia()).toBe(false);
  await tela.click();
  await expect.poll(travas).toEqual([['portrait', true]]);
  if (!aceita) {
    await expect(tela).toBeDisabled();
    await expect.poll(cheia).toBe(false);
    expect(await guardada()).toBeNull();
    await page.locator('#configFechar').click();
    expect(await travas()).toHaveLength(1);
    return;
  }
  await expect(tela).toHaveText('TELA: EM PÉ');
  expect(await guardada()).toBe('1');
  // Saiu da tela cheia: o próximo toque trava de novo.
  await page.evaluate(() => document.exitFullscreen());
  await expect.poll(cheia).toBe(false);
  await page.locator('#grupoControle > summary').click();
  await expect.poll(travas).toHaveLength(2);
  await page.locator('#grupoControle > summary').click();
  await tela.click();
  await expect.poll(async () => (await travas()).at(-1)).toEqual(['any', true]);
  expect(await guardada()).toBeNull();
});
