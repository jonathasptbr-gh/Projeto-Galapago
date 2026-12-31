import { expect, test } from '@playwright/test';
import { semDesenho } from './sem_desenho.mjs';

// E6a — o traço curto com toques reais do Chromium num celular: perto do toque, o dedo é um joystick; além do raio, vale o
// traço inteiro, desde o toque, o mesmo do traço rápido. A regra, em números: tests/traco_curto.test.ts.
test.describe.configure({ mode: 'parallel' });
test.use({ viewport: { width: 384, height: 832 }, hasTouch: true, isMobile: true });

/** px/s: o passo normal e o trote (dados/acoes.json). */
const PASSO = 28, TROTE = 110;

for (const lento of [1, 4]) test(`o dedo perto a leva como um joystick e o rápido faz o caminho, com o processador a 1/${lento}`, async ({ page }) => {
  const erros = [];
  page.on('pageerror', (e) => erros.push(`pageerror: ${e.stack ?? e.message}`));
  await semDesenho(page);
  await page.addInitScript(() => localStorage.setItem('galapago-camera-auto', '0'));
  await page.goto('/?semente=42', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__GALAPAGO__ || document.querySelector('#loading.err'), null, { timeout: 180_000 });
  await expect(page.locator('#loading')).toHaveClass(/off/);
  // Parada desde que abriu, e com o tempo do corpo somado: a conta de velocidade não depende do ritmo do quadro.
  await page.evaluate(() => {
    const g = window.__GALAPAGO__, c = g.corpo, passo = c.passo.bind(c), dirigir = c.dirigir.bind(c);
    window.__e6a = { t: 0, andou: 0, dirigiu: 0, maior: 0 };
    c.passo = (dt, m, alvos) => {
      const { x, y } = c.pos;
      passo(dt, m, alvos);
      const d = Math.hypot(c.pos.x - x, c.pos.y - y);
      Object.assign(window.__e6a, { t: window.__e6a.t + dt, andou: window.__e6a.andou + d, maior: Math.max(window.__e6a.maior, d / dt) });
    };
    c.dirigir = (...a) => { window.__e6a.dirigiu++; return dirigir(...a); };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: lento });
  const toque = (type, p, timestamp) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1], id: 1 }] : [], timestamp });
  const ler = () => page.evaluate(() => {
    const { corpo: c, janela: { origem } } = window.__GALAPAGO__, t = c.traco, f = t.at(-1);
    return { ...window.__e6a, emRota: c.emRota(), anda: c.emDeslocamento(), x: c.pos.x + origem[0] * 32, y: c.pos.y + origem[1] * 32,
      comeco: t.length ? Math.hypot(t[0].x - c.pos.x, t[0].y - c.pos.y) : null, comprido: f ? Math.hypot(f.x - t[0].x, f.y - t[0].y) : 0 };
  });
  const zerar = () => page.evaluate(() => { Object.assign(window.__e6a, { t: 0, andou: 0, dirigiu: 0, maior: 0 }); });
  /** Espera o corpo viver `s` segundos. */
  const viver = async (s) => {
    const { t } = await ler();
    await page.waitForFunction((ate) => window.__e6a.t >= ate, t + s, { timeout: 120_000 });
  };

  await test.step('perto do toque, ela anda mais devagar que o passo; perto do raio, mais depressa, até o trote; dedo parado, segue; ao soltar, para', async () => {
    await toque('touchStart', [192, 560]);
    for (let k = 1; k <= 5; k++) await toque('touchMove', [192 + k * 5, 560]);
    await expect.poll(async () => (await ler()).anda).toBe(true);
    await viver(0.6);
    await zerar();
    await viver(1);
    const perto = await ler();
    for (let k = 1; k <= 8; k++) await toque('touchMove', [217 + k * 11, 560]);
    await viver(0.6);
    await zerar();
    await viver(1);
    const longe = await ler();
    const vPerto = perto.andou / perto.t, vLonge = longe.andou / longe.t;
    expect(vPerto).toBeGreaterThan(PASSO * 0.15);
    expect(vPerto).toBeLessThan(PASSO);
    expect(vLonge).toBeGreaterThan(PASSO * 1.3);
    expect(longe.maior).toBeLessThanOrEqual(TROTE * 1.01);
    expect(longe.emRota).toBe(false);
    await toque('touchEnd');
    await expect.poll(async () => (await ler()).anda).toBe(false);
    const parou = await ler();
    await viver(1.5);
    const depois = await ler();
    expect([depois.x, depois.y]).toEqual([parou.x, parou.y]);
  });

  let devagar = 0;
  await test.step('do joystick ao caminho: escondido até o limite, sai dela com o traço inteiro, e o dedo de volta não o desfaz', async () => {
    await toque('touchStart', [100, 560]);
    for (let k = 1; k <= 8; k++) await toque('touchMove', [100 + k * 13, 560]);
    await expect.poll(async () => (await ler()).anda).toBe(true);
    await viver(0.5);
    expect(await ler()).toMatchObject({ emRota: false, comprido: 0 });
    for (let k = 1; k <= 8; k++) await toque('touchMove', [204 + k * 7, 560]);
    await expect.poll(async () => { devagar = (await ler()).comprido; return (await ler()).emRota && devagar; }).toBeGreaterThan(0);
    // O quadro que lê o último ponto pode ainda vir.
    await viver(0.1);
    devagar = (await ler()).comprido;
    for (let k = 1; k <= 7; k++) await toque('touchMove', [260 - k * 18, 560]);
    await viver(0.3);
    await zerar();
    await viver(0.5);
    const volta = await ler();
    expect(volta.dirigiu).toBe(0);
    await toque('touchEnd');
    await page.evaluate(() => window.__GALAPAGO__.corpo.cancelarRota());
    await viver(0.5);
  });

  await test.step('rápido, é caminho desde o toque, sem um passo de joystick', async () => {
    await expect.poll(async () => (await ler()).anda).toBe(false);
    await zerar();
    // Tudo de uma vez, com a hora de cada evento: um dedo que anda 180 px em 60 ms, com o quadro em dia ou não. Eles chegam com
    // 0,3 s de idade, como num quadro muito atrasado: a espera do joystick conta pela hora do toque, não pelo relógio do quadro.
    const t0 = Date.now() / 1000 - 0.36, idas = [toque('touchStart', [100, 560], t0)];
    for (let k = 1; k <= 6; k++) idas.push(toque('touchMove', [100 + k * 30, 560], t0 + k * 0.01));
    await Promise.all(idas);
    await expect.poll(async () => (await ler()).emRota).toBe(true);
    const r = await ler();
    expect(r.dirigiu).toBe(0);
    // Os 160 px do arrasto devagar viraram caminho como estes 180: inteiros.
    expect(devagar / 160 / (r.comprido / 180)).toBeCloseTo(1, 1);
    await toque('touchEnd');
    await expect.poll(async () => (await ler()).maior, { message: 'o caminho trota' }).toBeGreaterThan(PASSO * 1.5);
  });
  expect(erros).toEqual([]);
});
